import { isAbsolute, normalize } from "node:path";

const CONTEXT_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9.+_-]{0,127}$/u;
const NPIPE_PREFIX = "npipe:////./pipe/";

/** Accepts only canonical local Docker transport endpoints. */
export function assertLabExecutorV2LocalDockerEndpoint(endpoint) {
  if (typeof endpoint !== "string" || /[\0\r\n?#]/u.test(endpoint)) failEndpoint();
  if (endpoint.startsWith("unix://")) {
    const socketPath = endpoint.slice("unix://".length);
    if (!isAbsolute(socketPath) || socketPath.startsWith("//") || normalize(socketPath) !== socketPath || socketPath === "/") failEndpoint();
    return { endpoint, transport: "unix" };
  }
  if (endpoint.startsWith(NPIPE_PREFIX) && /^[A-Za-z0-9._-]+$/u.test(endpoint.slice(NPIPE_PREFIX.length))) {
    return { endpoint, transport: "npipe" };
  }
  failEndpoint();
}

export function assertLabExecutorV2DockerContextName(contextName) {
  if (typeof contextName !== "string" || !CONTEXT_NAME_PATTERN.test(contextName)) {
    throw new Error("executor_v2_docker_context_invalid");
  }
  return contextName;
}

/** Parses the JSON string emitted by docker context inspect's endpoint format. */
export function parseLabExecutorV2ContextEndpoint(stdout) {
  let endpoint;
  try {
    endpoint = JSON.parse(typeof stdout === "string" ? stdout.trim() : "");
  } catch {
    failEndpoint();
  }
  assertLabExecutorV2LocalDockerEndpoint(endpoint);
  return endpoint;
}

function failEndpoint() {
  throw new Error("executor_v2_docker_endpoint_not_local");
}
