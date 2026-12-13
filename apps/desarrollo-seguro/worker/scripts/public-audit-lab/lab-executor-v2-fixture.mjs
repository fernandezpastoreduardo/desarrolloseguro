import { Buffer } from "node:buffer";
import { readFile as readFileDefault } from "node:fs/promises";
import { createServer as createHttpsServerDefault } from "node:https";
import process from "node:process";
import { createSecureContext as createSecureContextDefault } from "node:tls";
import { isDeepStrictEqual } from "node:util";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const CERTIFICATE_PATH = "/run/public-audit-lab/leaf.pem";
const PRIVATE_KEY_PATH = "/run/public-audit-lab/leaf.key";
const CONSENT_PATH = "/executor-v2/consent";
const REJECT_PATH = "/executor-v2/consent/reject";
const REJECT_COOKIE = "lab-consent=reject; Path=/executor-v2; Secure; HttpOnly; SameSite=Lax";
const CONSENT_PAGE = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Cookie preferences</title></head><body><main role=\"dialog\" aria-labelledby=\"consent-title\"><h1 id=\"consent-title\">Cookie preferences</h1><p>Choose whether optional cookies may be used.</p><form method=\"get\" action=\"/executor-v2/consent/reject\"><button type=\"submit\">Reject all</button></form></main></body></html>";
const REJECTED_PAGE = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>Consent rejected</title></head><body><main><h1>Consent rejected</h1><p>Optional cookies remain disabled for this synthetic session.</p></main></body></html>";

/** Returns the fixed, run-scoped fixture configuration. */
export function createLabExecutorV2FixturePlan({ runId, hostname, certificatePath, privateKeyPath } = {}) {
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId) || typeof hostname !== "string" || hostname !== `scan-${runId}.example.net` ||
      certificatePath !== CERTIFICATE_PATH || privateKeyPath !== PRIVATE_KEY_PATH) fail();
  return Object.freeze({ runId, hostname, listenHost: "0.0.0.0", port: 8443, certificatePath, privateKeyPath, minTlsVersion: "TLSv1.2" });
}

/** Projects only fixed fixture configuration variables; unrelated environment values are ignored. */
export function createLabExecutorV2FixturePlanFromEnvironment(environment) {
  if (!isRecord(environment)) fail();
  return createLabExecutorV2FixturePlan({
    runId: environment.DS_LAB_RUN_ID,
    hostname: environment.DS_LAB_HOSTNAME,
    certificatePath: environment.DS_LAB_CERTIFICATE_PATH,
    privateKeyPath: environment.DS_LAB_PRIVATE_KEY_PATH,
  });
}

/** Creates the strict TLS fixture using only the two read-only certificate mounts. */
export async function createLabExecutorV2FixtureServer(plan, {
  readFile = readFileDefault,
  createSecureContext = createSecureContextDefault,
  createServer = createHttpsServerDefault,
} = {}) {
  assertPlan(plan);
  if (typeof readFile !== "function" || typeof createSecureContext !== "function" || typeof createServer !== "function") fail();
  const [key, cert] = await Promise.all([readFile(plan.privateKeyPath), readFile(plan.certificatePath)]);
  const secureContext = createSecureContext({ key, cert });
  const server = createServer({
    key,
    cert,
    minVersion: plan.minTlsVersion,
    SNICallback(servername, callback) {
      if (servername !== plan.hostname) {
        callback(new Error("lab_executor_v2_fixture_sni_mismatch"));
        return;
      }
      callback(null, secureContext);
    },
  }, createLabExecutorV2FixtureRequestHandler({ hostname: plan.hostname }));
  server.on("secureConnection", (socket) => {
    if (socket.servername !== plan.hostname) socket.destroy();
  });
  return server;
}

/** Serves only the synthetic reject consent page and its same-host GET action. */
export function createLabExecutorV2FixtureRequestHandler({ hostname } = {}) {
  if (typeof hostname !== "string" || !/^scan-[0-9a-f-]+\.example\.net$/u.test(hostname)) fail();
  return (request, response) => {
    if (request.headers?.host !== hostname) {
      sendText(response, 421, "unexpected_fixture_host", request.method);
      return;
    }
    const method = request.method;
    const target = request.url;
    if ((method === "GET" || method === "HEAD") && target === CONSENT_PATH) {
      sendHtml(response, 200, CONSENT_PAGE, {}, method);
      return;
    }
    if ((method === "GET" || method === "HEAD") && target === REJECT_PATH) {
      sendHtml(response, 200, REJECTED_PAGE, method === "GET" ? { "set-cookie": REJECT_COOKIE } : {}, method);
      return;
    }
    if (typeof target === "string" && [CONSENT_PATH, REJECT_PATH].some((path) => target.startsWith(`${path}?`))) {
      sendText(response, 405, "method_not_allowed", method);
      return;
    }
    if (!isSafeMethod(method)) {
      sendText(response, 405, "method_not_allowed", method);
      return;
    }
    sendText(response, 404, "not_found", method);
  };
}

/** Starts the fixture and emits only a fixed readiness diagnostic. */
export async function startLabExecutorV2Fixture(plan, {
  serverFactory = createLabExecutorV2FixtureServer,
  listen = listenServer,
  write = (value) => process.stdout.write(value),
} = {}) {
  assertPlan(plan);
  if (typeof serverFactory !== "function" || typeof listen !== "function" || typeof write !== "function") fail();
  const server = await serverFactory(plan);
  await listen(server, plan.port, plan.listenHost);
  write('{"stage":"fixture","code":"fixture_ready","accepted":true}\n');
  return server;
}

function sendHtml(response, status, body, extraHeaders, method) {
  response.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
    "x-content-type-options": "nosniff",
    ...extraHeaders,
  });
  response.end(method === "HEAD" ? undefined : body);
}

function sendText(response, status, body, method) {
  response.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
    "x-content-type-options": "nosniff",
  });
  response.end(method === "HEAD" ? undefined : body);
}

function isSafeMethod(method) { return method === "GET" || method === "HEAD"; }
function isRecord(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }

function assertPlan(plan) {
  if (!plan || !isDeepStrictEqual(plan, createLabExecutorV2FixturePlan({
    runId: plan.runId,
    hostname: plan.hostname,
    certificatePath: plan.certificatePath,
    privateKeyPath: plan.privateKeyPath,
  }))) fail();
}

function listenServer(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
}

function fail() { throw new Error("lab_executor_v2_fixture_configuration_invalid"); }
