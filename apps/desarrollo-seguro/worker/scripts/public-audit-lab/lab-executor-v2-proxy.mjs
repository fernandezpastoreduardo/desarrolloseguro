import { Buffer } from "node:buffer";
import { createServer as createHttpServerDefault } from "node:http";
import { isIPv4 } from "node:net";
import { connect as connectDefault } from "node:net";
import process from "node:process";
import { isDeepStrictEqual } from "node:util";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const FIXTURE_ALIAS = "public-audit-v2-fixture";
const FIXTURE_PORT = 8443;
const PROXY_PORT = 3128;
const ALLOWED_PORT = 443;
const RESPONSE_DENIED = "HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n";

/** Returns the fixed one-host, one-upstream proxy policy for a V2 LAB run. */
export function createLabExecutorV2ProxyPlan({ runId, hostname, browserAddress } = {}) {
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId) || typeof hostname !== "string" || hostname !== `scan-${runId}.example.net` ||
      !isLabExecutorV2ProxyAddress(browserAddress)) fail();
  return Object.freeze({
    runId,
    allowedHostname: hostname,
    requestedPort: ALLOWED_PORT,
    listenHost: browserAddress,
    listenPort: PROXY_PORT,
    destinationAlias: FIXTURE_ALIAS,
    destinationPort: FIXTURE_PORT,
    logs: "disabled",
  });
}

/** Projects only fixed proxy configuration variables; unrelated environment values are ignored. */
export function createLabExecutorV2ProxyPlanFromEnvironment(environment) {
  if (!environment || typeof environment !== "object" || Array.isArray(environment)) fail();
  return createLabExecutorV2ProxyPlan({
    runId: environment.DS_LAB_RUN_ID,
    hostname: environment.DS_LAB_HOSTNAME,
    browserAddress: environment.DS_LAB_PROXY_HOST,
  });
}

/** Authorizes only the canonical CONNECT authority and an empty initial payload. */
export function authorizeLabExecutorV2ProxyConnect(plan, request) {
  if (!isCanonicalPlan(plan) || !request || request.method !== "CONNECT" || request.authority !== `${plan.allowedHostname}:${ALLOWED_PORT}` ||
      request.headByteLength !== 0) return Object.freeze({ allowed: false, code: "proxy_destination_denied" });
  return Object.freeze({ allowed: true, destinationAlias: FIXTURE_ALIAS, destinationPort: FIXTURE_PORT });
}

/** Creates the CONNECT-only proxy; the request authority is never used as an upstream address. */
export async function createLabExecutorV2ProxyServer(plan, {
  createServer = createHttpServerDefault,
  connect = connectDefault,
} = {}) {
  assertPlan(plan);
  if (typeof createServer !== "function" || typeof connect !== "function") fail();
  const server = createServer((_request, response) => {
    response.writeHead(405, { connection: "close", "content-length": "0" });
    response.end();
  });
  server.on("connect", (request, browser, head) => {
    const decision = authorizeLabExecutorV2ProxyConnect(plan, {
      method: request.method,
      authority: request.url,
      headByteLength: Buffer.isBuffer(head) ? head.length : -1,
    });
    if (!decision.allowed) {
      browser.end(RESPONSE_DENIED);
      return;
    }
    let fixture;
    try { fixture = connect(decision.destinationPort, decision.destinationAlias); }
    catch { browser.destroy(); return; }
    fixture.once("connect", () => {
      browser.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      fixture.pipe(browser);
      browser.pipe(fixture);
    });
    fixture.once("error", () => browser.destroy());
    browser.once("error", () => fixture.destroy());
    browser.once("close", () => fixture.destroy());
  });
  return server;
}

/** Starts the proxy and emits only a fixed readiness diagnostic. */
export async function startLabExecutorV2Proxy(plan, {
  serverFactory = createLabExecutorV2ProxyServer,
  listen = listenServer,
  write = (value) => process.stdout.write(value),
} = {}) {
  assertPlan(plan);
  if (typeof serverFactory !== "function" || typeof listen !== "function" || typeof write !== "function") fail();
  const server = await serverFactory(plan);
  await listen(server, plan.listenPort, plan.listenHost);
  write('{"stage":"proxy","code":"proxy_ready","accepted":true}\n');
  return server;
}

export function isLabExecutorV2ProxyAddress(address) {
  if (!isIPv4(address)) return false;
  const [first, second] = address.split(".").map(Number);
  return first === 10 && second >= 240;
}

function isCanonicalPlan(plan) {
  if (!plan || typeof plan.runId !== "string" || !RUN_ID_PATTERN.test(plan.runId)) return false;
  try {
    return isDeepStrictEqual(plan, createLabExecutorV2ProxyPlan({
      runId: plan.runId,
      hostname: plan.allowedHostname,
      browserAddress: plan.listenHost,
    }));
  } catch { return false; }
}

function assertPlan(plan) {
  if (!isCanonicalPlan(plan)) fail();
}

function listenServer(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
}

function fail() { throw new Error("lab_executor_v2_proxy_configuration_invalid"); }
