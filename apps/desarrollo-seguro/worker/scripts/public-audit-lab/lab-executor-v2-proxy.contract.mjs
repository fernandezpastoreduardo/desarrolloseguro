import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import {
  authorizeLabExecutorV2ProxyConnect,
  createLabExecutorV2ProxyPlan,
  createLabExecutorV2ProxyPlanFromEnvironment,
  createLabExecutorV2ProxyServer,
  probeLabExecutorV2ProxyTunnel,
  startLabExecutorV2Proxy,
} from "./lab-executor-v2-proxy.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const HOSTNAME = `scan-${RUN_ID}.example.net`;
const PROXY_HOST = "10.240.1.2";

function client() {
  return {
    writes: [], endValue: null, destroyed: false, pipes: [], listeners: {},
    write(value) { this.writes.push(value); },
    end(value) { this.endValue = value; },
    destroy() { this.destroyed = true; },
    pipe(target) { this.pipes.push(target); return target; },
    once(event, callback) { this.listeners[event] = callback; return this; },
    emit(event, ...args) { this.listeners[event]?.(...args); },
  };
}

function fakeRuntime() {
  const handlers = {};
  const fakeServer = { on(event, handler) { handlers[event] = handler; return this; } };
  const connects = [];
  const upstream = client();
  const plan = createLabExecutorV2ProxyPlan({ runId: RUN_ID, hostname: HOSTNAME, browserAddress: PROXY_HOST });
  return {
    handlers, connects, upstream, plan,
    createServer: (handler) => { handlers.request = handler; return fakeServer; },
    connect: (port, hostname) => { connects.push({ port, hostname }); return upstream; },
  };
}

test("proxy plan binds the allocated browser IP and fixes one fixture upstream", () => {
  const plan = createLabExecutorV2ProxyPlan({ runId: RUN_ID, hostname: HOSTNAME, browserAddress: PROXY_HOST });
  assert.deepEqual(plan, {
    runId: RUN_ID,
    allowedHostname: HOSTNAME,
    requestedPort: 443,
    listenHost: PROXY_HOST,
    listenPort: 3128,
    destinationAlias: "public-audit-v2-fixture",
    destinationPort: 8443,
    logs: "disabled",
  });
  for (const change of [
    { runId: "../escape" },
    { hostname: "other.example.net" },
    { browserAddress: "127.0.0.1" },
    { browserAddress: "0.0.0.0" },
    { browserAddress: "192.168.1.2" },
  ]) {
    assert.throws(() => createLabExecutorV2ProxyPlan({ runId: RUN_ID, hostname: HOSTNAME, browserAddress: PROXY_HOST, ...change }), {
      message: "lab_executor_v2_proxy_configuration_invalid",
    });
  }
});

test("proxy entrypoint projects only fixed environment values and ignores credentials", () => {
  const plan = createLabExecutorV2ProxyPlanFromEnvironment({
    DS_LAB_RUN_ID: RUN_ID,
    DS_LAB_HOSTNAME: HOSTNAME,
    DS_LAB_PROXY_HOST: PROXY_HOST,
    OPENAI_API_KEY: "secret-must-not-be-projected",
  });
  assert.equal(plan.listenHost, PROXY_HOST);
  assert.equal(Object.hasOwn(plan, "OPENAI_API_KEY"), false);
  assert.deepEqual(Object.keys(plan).sort(), [
    "allowedHostname", "destinationAlias", "destinationPort", "listenHost", "listenPort", "logs", "requestedPort", "runId",
  ].sort());
});

test("CONNECT authorization accepts only exact run hostname and TLS port with no prefetched bytes", () => {
  const plan = createLabExecutorV2ProxyPlan({ runId: RUN_ID, hostname: HOSTNAME, browserAddress: PROXY_HOST });
  assert.deepEqual(authorizeLabExecutorV2ProxyConnect(plan, { method: "CONNECT", authority: `${HOSTNAME}:443`, headByteLength: 0 }), {
    allowed: true, destinationAlias: "public-audit-v2-fixture", destinationPort: 8443,
  });
  for (const request of [
    { method: "GET", authority: `${HOSTNAME}:443`, headByteLength: 0 },
    { method: "CONNECT", authority: `${HOSTNAME}:444`, headByteLength: 0 },
    { method: "CONNECT", authority: `other.${HOSTNAME}:443`, headByteLength: 0 },
    { method: "CONNECT", authority: `${HOSTNAME.toUpperCase()}:443`, headByteLength: 0 },
    { method: "CONNECT", authority: `${HOSTNAME}:443`, headByteLength: 1 },
    { method: "CONNECT", authority: "127.0.0.1:443", headByteLength: 0 },
    { method: "CONNECT", authority: `${HOSTNAME}:443@attacker.example`, headByteLength: 0 },
  ]) assert.equal(authorizeLabExecutorV2ProxyConnect(plan, request).allowed, false);
});

test("ordinary HTTP methods and rejected CONNECT never open an upstream socket", async () => {
  const runtime = fakeRuntime();
  await createLabExecutorV2ProxyServer(runtime.plan, { createServer: runtime.createServer, connect: runtime.connect });

  const ordinaryResponse = {
    statusCode: null,
    headers: null,
    body: "",
    writeHead(statusCode, headers) { this.statusCode = statusCode; this.headers = headers; },
    end(body = "") { this.body = body; },
  };
  runtime.handlers.request({ method: "GET", url: `https://${HOSTNAME}/` }, ordinaryResponse);
  assert.equal(ordinaryResponse.statusCode, 405);
  assert.equal(ordinaryResponse.headers.connection, "close");
  assert.equal(ordinaryResponse.body, "");
  const deniedClient = client();
  runtime.handlers.connect({ method: "CONNECT", url: "attacker.example:443" }, deniedClient, Buffer.alloc(0));

  assert.equal(deniedClient.endValue, "HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  assert.deepEqual(runtime.connects, []);
});

test("allowed CONNECT dials only the fixed fixture alias and forwards the tunnel", async () => {
  const runtime = fakeRuntime();
  await createLabExecutorV2ProxyServer(runtime.plan, { createServer: runtime.createServer, connect: runtime.connect });
  const browser = client();
  runtime.handlers.connect({ method: "CONNECT", url: `${HOSTNAME}:443` }, browser, Buffer.alloc(0));
  assert.deepEqual(runtime.connects, [{ port: 8443, hostname: "public-audit-v2-fixture" }]);

  runtime.upstream.emit("connect");
  assert.deepEqual(browser.writes, ["HTTP/1.1 200 Connection Established\r\n\r\n"]);
  assert.deepEqual(browser.pipes, [runtime.upstream]);
  assert.deepEqual(runtime.upstream.pipes, [browser]);
  runtime.upstream.emit("error", new Error("private upstream error"));
  assert.equal(browser.destroyed, true);
  assert.deepEqual(browser.writes, ["HTTP/1.1 200 Connection Established\r\n\r\n"]);
});

test("denied CONNECT with prefetched bytes closes without dialing or exposing request data", async () => {
  const runtime = fakeRuntime();
  await createLabExecutorV2ProxyServer(runtime.plan, { createServer: runtime.createServer, connect: runtime.connect });
  const browser = client();
  runtime.handlers.connect({ method: "CONNECT", url: `${HOSTNAME}:443` }, browser, Buffer.from("private payload"));
  assert.equal(browser.endValue, "HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  assert.deepEqual(runtime.connects, []);
});

test("synchronous upstream connection failure destroys the client without reflecting raw errors", async () => {
  const runtime = fakeRuntime();
  await createLabExecutorV2ProxyServer(runtime.plan, {
    createServer: runtime.createServer,
    connect: () => { throw new Error("secret DNS detail"); },
  });
  const browser = client();
  runtime.handlers.connect({ method: "CONNECT", url: `${HOSTNAME}:443` }, browser, Buffer.alloc(0));
  assert.equal(browser.destroyed, true);
  assert.deepEqual(browser.writes, []);
  assert.equal(browser.endValue, null);
});

test("proxy startup binds the allocated address before emitting the run-scoped ready marker", async () => {
  const plan = createLabExecutorV2ProxyPlan({ runId: RUN_ID, hostname: HOSTNAME, browserAddress: PROXY_HOST });
  const server = {};
  let listenArgs;
  let diagnostic = "";
  const started = await startLabExecutorV2Proxy(plan, {
    serverFactory: async (actualPlan) => { assert.equal(actualPlan, plan); return server; },
    listen: async (actualServer, port, host) => { listenArgs = [actualServer, port, host]; },
    probe: async (actualPlan) => { assert.equal(actualPlan, plan); return { valid: true, code: "proxy_tunnel_ready" }; },
    write: (value) => { diagnostic += value; },
  });
  assert.equal(started, server);
  assert.deepEqual(listenArgs, [server, 3128, PROXY_HOST]);
  assert.equal(diagnostic, `DS_LAB_V2_PROXY_READY ${RUN_ID}\n`);
});

test("proxy startup emits no ready marker when listen fails", async () => {
  const plan = createLabExecutorV2ProxyPlan({ runId: RUN_ID, hostname: HOSTNAME, browserAddress: PROXY_HOST });
  let output = "";
  await assert.rejects(startLabExecutorV2Proxy(plan, {
    serverFactory: async () => ({}),
    listen: async () => { throw new Error("private bind diagnostic"); },
    write: (value) => { output += value; },
  }));
  assert.equal(output, "");
});

test("startup readiness probe sends one exact CONNECT through the proxy and closes after 200", async () => {
  const plan = createLabExecutorV2ProxyPlan({ runId: RUN_ID, hostname: HOSTNAME, browserAddress: PROXY_HOST });
  const socket = probeSocket();
  const calls = [];
  const resultPromise = probeLabExecutorV2ProxyTunnel(plan, {
    connect: (port, host) => { calls.push([port, host]); return socket; },
  });
  socket.emit("connect");
  assert.deepEqual(calls, [[3128, PROXY_HOST]]);
  assert.deepEqual(socket.writes, [`CONNECT ${HOSTNAME}:443 HTTP/1.1\r\nHost: ${HOSTNAME}:443\r\nProxy-Connection: close\r\n\r\n`]);
  socket.emit("data", Buffer.from("HTTP/1.1 200 Connection Established\r\n\r\n"));
  assert.deepEqual(await resultPromise, { valid: true, code: "proxy_tunnel_ready" });
  assert.equal(socket.destroyed, true);
});

test("startup readiness probe rejects non-200, malformed, oversized, and raw-error responses safely", async (t) => {
  const plan = createLabExecutorV2ProxyPlan({ runId: RUN_ID, hostname: HOSTNAME, browserAddress: PROXY_HOST });
  for (const [name, response] of [
    ["denied", "HTTP/1.1 403 Forbidden\r\n\r\n"],
    ["malformed", "private server banner\r\n\r\n"],
    ["extra bytes", "HTTP/1.1 200 Connection Established\r\n\r\nsecret payload"],
  ]) {
    await t.test(name, async () => {
      const socket = probeSocket();
      const resultPromise = probeLabExecutorV2ProxyTunnel(plan, { connect: () => socket });
      socket.emit("connect");
      socket.emit("data", Buffer.from(response));
      await assert.rejects(resultPromise, { message: "lab_executor_v2_proxy_probe_failed" });
      assert.equal(socket.destroyed, true);
    });
  }
  await t.test("raw socket error", async () => {
    const socket = probeSocket();
    const resultPromise = probeLabExecutorV2ProxyTunnel(plan, { connect: () => socket });
    socket.emit("error", new Error("secret DNS detail"));
    await assert.rejects(resultPromise, { message: "lab_executor_v2_proxy_probe_failed" });
    assert.equal(socket.destroyed, true);
  });
});

test("startup readiness probe is deadline bounded and never emits a marker on probe failure", async () => {
  const plan = createLabExecutorV2ProxyPlan({ runId: RUN_ID, hostname: HOSTNAME, browserAddress: PROXY_HOST });
  const socket = probeSocket();
  const resultPromise = probeLabExecutorV2ProxyTunnel(plan, { connect: () => socket, timeoutMs: 1 });
  await assert.rejects(resultPromise, { message: "lab_executor_v2_proxy_probe_failed" });
  assert.equal(socket.destroyed, true);

  let output = "";
  const server = { close(callback) { callback(); } };
  await assert.rejects(startLabExecutorV2Proxy(plan, {
    serverFactory: async () => server,
    listen: async () => {},
    probe: async () => { throw new Error("secret probe detail"); },
    write: (value) => { output += value; },
  }));
  assert.equal(output, "");
});

function probeSocket() {
  const handlers = {};
  return {
    handlers, writes: [], destroyed: false,
    write(value) { this.writes.push(value); },
    destroy() { this.destroyed = true; },
    once(event, callback) { handlers[event] = callback; return this; },
    on(event, callback) { handlers[event] = callback; return this; },
    emit(event, ...args) { handlers[event]?.(...args); },
  };
}
