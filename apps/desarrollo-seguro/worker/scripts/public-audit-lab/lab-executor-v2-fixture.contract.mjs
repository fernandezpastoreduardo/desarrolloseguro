import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import {
  createLabExecutorV2FixturePlan,
  createLabExecutorV2FixturePlanFromEnvironment,
  createLabExecutorV2FixtureRequestHandler,
  createLabExecutorV2FixtureServer,
  startLabExecutorV2Fixture,
} from "./lab-executor-v2-fixture.mjs";

const RUN_ID = "7f2e9120-4b6f-4f92-9b25-2b0a1cb4a8f1";
const HOSTNAME = `scan-${RUN_ID}.example.net`;
const CERTIFICATE_PATH = "/run/public-audit-lab/leaf.pem";
const PRIVATE_KEY_PATH = "/run/public-audit-lab/leaf.key";

function response() {
  return {
    statusCode: null,
    headers: null,
    body: "",
    writeHead(statusCode, headers) { this.statusCode = statusCode; this.headers = headers; },
    end(body = "") { this.body = body; },
  };
}

function makeRequest(handler, { method = "GET", path = "/executor-v2/consent", host = HOSTNAME } = {}) {
  const result = response();
  handler({ method, url: path, headers: { host } }, result);
  return result;
}

test("fixture plan pins run host, TLS paths and internal listener", () => {
  assert.deepEqual(createLabExecutorV2FixturePlan({ runId: RUN_ID, hostname: HOSTNAME, certificatePath: CERTIFICATE_PATH, privateKeyPath: PRIVATE_KEY_PATH }), {
    runId: RUN_ID,
    hostname: HOSTNAME,
    listenHost: "0.0.0.0",
    port: 8443,
    certificatePath: CERTIFICATE_PATH,
    privateKeyPath: PRIVATE_KEY_PATH,
    minTlsVersion: "TLSv1.2",
  });
  for (const change of [
    { runId: "../escape" },
    { hostname: "other.example.net" },
    { certificatePath: "/etc/passwd" },
    { privateKeyPath: "/tmp/key.pem" },
  ]) {
    assert.throws(() => createLabExecutorV2FixturePlan({ runId: RUN_ID, hostname: HOSTNAME, certificatePath: CERTIFICATE_PATH, privateKeyPath: PRIVATE_KEY_PATH, ...change }), {
      message: "lab_executor_v2_fixture_configuration_invalid",
    });
  }
});

test("fixture entrypoint projects only fixed environment values and never carries unrelated credentials", () => {
  const plan = createLabExecutorV2FixturePlanFromEnvironment({
    DS_LAB_RUN_ID: RUN_ID,
    DS_LAB_HOSTNAME: HOSTNAME,
    DS_LAB_CERTIFICATE_PATH: CERTIFICATE_PATH,
    DS_LAB_PRIVATE_KEY_PATH: PRIVATE_KEY_PATH,
    PATH: "/usr/bin",
    OPENAI_API_KEY: "secret-must-not-be-projected",
  });
  assert.equal(plan.runId, RUN_ID);
  assert.equal(Object.hasOwn(plan, "OPENAI_API_KEY"), false);
  assert.deepEqual(Object.keys(plan).sort(), ["certificatePath", "hostname", "listenHost", "minTlsVersion", "port", "privateKeyPath", "runId"].sort());
});

test("consent route returns an accessible reject-only GET form without scripts, external URLs, or cookies", () => {
  const handler = createLabExecutorV2FixtureRequestHandler({ hostname: HOSTNAME });
  const page = makeRequest(handler);
  assert.equal(page.statusCode, 200);
  assert.equal(page.headers["content-type"], "text/html; charset=utf-8");
  assert.equal(page.headers["set-cookie"], undefined);
  assert.match(page.body, /<main[^>]*role="dialog"/u);
  assert.match(page.body, /<h1[^>]*>Cookie preferences<\/h1>/u);
  assert.match(page.body, /<form[^>]*method="get"[^>]*action="\/executor-v2\/consent\/reject"/u);
  assert.match(page.body, /<button[^>]*type="submit"[^>]*>Reject all<\/button>/u);
  assert.doesNotMatch(page.body, /<script\b|<input\b|https?:\/\/|<iframe\b/iu);
  const head = makeRequest(handler, { method: "HEAD" });
  assert.equal(head.statusCode, 200);
  assert.equal(head.body, "");
  assert.equal(head.headers["set-cookie"], undefined);
});

test("reject route only accepts same-host GET without query and emits the exact confirmation cookie", () => {
  const handler = createLabExecutorV2FixtureRequestHandler({ hostname: HOSTNAME });
  const rejected = makeRequest(handler, { path: "/executor-v2/consent/reject" });
  assert.equal(rejected.statusCode, 200);
  assert.match(rejected.body, /Consent rejected/u);
  assert.equal(rejected.headers["set-cookie"], "lab-consent=reject; Path=/executor-v2; Secure; HttpOnly; SameSite=Lax");
  const head = makeRequest(handler, { method: "HEAD", path: "/executor-v2/consent/reject" });
  assert.equal(head.statusCode, 200);
  assert.equal(head.headers["set-cookie"], undefined);
  for (const request of [
    { method: "GET", path: "/executor-v2/consent?unexpected=1" },
    { method: "GET", path: "/executor-v2/consent/reject?unexpected=1" },
    { method: "POST", path: "/executor-v2/consent/reject" },
    { method: "PUT", path: "/executor-v2/consent" },
  ]) {
    const denied = makeRequest(handler, request);
    assert.equal(denied.statusCode, 405);
    assert.equal(denied.headers["set-cookie"], undefined);
  }
});

test("fixture defaults deny unknown routes and mismatched Host without reflecting request data", () => {
  const handler = createLabExecutorV2FixtureRequestHandler({ hostname: HOSTNAME });
  const unknown = makeRequest(handler, { path: "/private?token=secret" });
  assert.equal(unknown.statusCode, 404);
  assert.equal(unknown.body, "not_found");
  assert.doesNotMatch(unknown.body, /secret|private/u);
  const wrongHost = makeRequest(handler, { host: "attacker.example" });
  assert.equal(wrongHost.statusCode, 421);
  assert.equal(wrongHost.body, "unexpected_fixture_host");
  assert.doesNotMatch(wrongHost.body, /attacker|secret/u);
});

test("HTTPS server uses TLS 1.2+, supplied mounted cert, and exact-SNI callback", async () => {
  const plan = createLabExecutorV2FixturePlan({ runId: RUN_ID, hostname: HOSTNAME, certificatePath: CERTIFICATE_PATH, privateKeyPath: PRIVATE_KEY_PATH });
  let serverOptions;
  let requestHandler;
  const listeners = {};
  const fakeServer = { on(event, handler) { listeners[event] = handler; return this; } };
  const server = await createLabExecutorV2FixtureServer(plan, {
    readFile: async (path) => Buffer.from(path.endsWith("leaf.pem") ? "leaf certificate" : "leaf private key"),
    createSecureContext: (options) => ({ options }),
    createServer: (options, handler) => { serverOptions = options; requestHandler = handler; return fakeServer; },
  });
  assert.equal(server, fakeServer);
  assert.equal(serverOptions.minVersion, "TLSv1.2");
  assert.equal(serverOptions.key.toString(), "leaf private key");
  assert.equal(serverOptions.cert.toString(), "leaf certificate");
  let accepted;
  serverOptions.SNICallback(HOSTNAME, (error, context) => { accepted = { error, context }; });
  assert.equal(accepted.error, null);
  assert.deepEqual(accepted.context.options, { key: serverOptions.key, cert: serverOptions.cert });
  let rejected;
  serverOptions.SNICallback("other.example.net", (error, context) => { rejected = { error, context }; });
  assert.equal(rejected.error.message, "lab_executor_v2_fixture_sni_mismatch");
  assert.equal(rejected.context, undefined);
  assert.equal(typeof requestHandler, "function");
  const matchingSocket = { servername: HOSTNAME, destroyed: false, destroy() { this.destroyed = true; } };
  listeners.secureConnection(matchingSocket);
  assert.equal(matchingSocket.destroyed, false);
  const noSniSocket = { servername: undefined, destroyed: false, destroy() { this.destroyed = true; } };
  listeners.secureConnection(noSniSocket);
  assert.equal(noSniSocket.destroyed, true);
});

test("fixture startup binds the planned address before emitting the run-scoped ready marker", async () => {
  const plan = createLabExecutorV2FixturePlan({ runId: RUN_ID, hostname: HOSTNAME, certificatePath: CERTIFICATE_PATH, privateKeyPath: PRIVATE_KEY_PATH });
  const server = {};
  let listenArgs;
  let diagnostic = "";
  const started = await startLabExecutorV2Fixture(plan, {
    serverFactory: async (actualPlan) => { assert.equal(actualPlan, plan); return server; },
    listen: async (actualServer, port, host) => { listenArgs = [actualServer, port, host]; },
    write: (value) => { diagnostic += value; },
  });
  assert.equal(started, server);
  assert.deepEqual(listenArgs, [server, 8443, "0.0.0.0"]);
  assert.equal(diagnostic, `DS_LAB_V2_FIXTURE_READY ${RUN_ID}\n`);
});

test("fixture startup emits no ready marker when listen fails", async () => {
  const plan = createLabExecutorV2FixturePlan({ runId: RUN_ID, hostname: HOSTNAME, certificatePath: CERTIFICATE_PATH, privateKeyPath: PRIVATE_KEY_PATH });
  let output = "";
  await assert.rejects(startLabExecutorV2Fixture(plan, {
    serverFactory: async () => ({}),
    listen: async () => { throw new Error("private bind diagnostic"); },
    write: (value) => { output += value; },
  }));
  assert.equal(output, "");
});
