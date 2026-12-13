import { Buffer } from "node:buffer";
import { execFile as execFileCallback, spawn as spawnProcess } from "node:child_process";
import process from "node:process";
import { assertLabExecutorV2DockerContextName, assertLabExecutorV2LocalDockerEndpoint, parseLabExecutorV2ContextEndpoint } from "./lab-executor-v2-docker-endpoint.mjs";
import { assertLabExecutorV2EngineApiSupported } from "./lab-executor-v2-engine-api-support.mjs";

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_COMMAND_TIMEOUT_MS = 15_000;
const MAX_BUILD_TIMEOUT_MS = 5 * 60 * 1000;
const MAX_OUTPUT_BYTES = 256 * 1024;
const ENVIRONMENT_KEYS = Object.freeze(["PATH", "HOME", "DOCKER_CONFIG", "DOCKER_CONTEXT", "DOCKER_HOST", "DOCKER_API_VERSION"]);
const execFileDefault = execFileCallback;
const spawnDefault = spawnProcess;
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const VALIDATED_LOCAL_DOCKER_CLIENTS = new WeakSet();

/** Returns whether this process created the client after local endpoint/API validation. */
export function isValidatedLabExecutorV2LocalDockerClient(value) {
  return isRecord(value) && VALIDATED_LOCAL_DOCKER_CLIENTS.has(value);
}

/** Creates a bounded Docker CLI runner pinned to one validated local endpoint. */
export async function createLabExecutorV2LocalDockerClient({
  dockerEnvironment = process.env,
  execFile = execFileDefault,
  spawn = spawnDefault,
  maxBufferBytes = MAX_OUTPUT_BYTES,
  signal: initializationSignal,
} = {}) {
  const environment = snapshotEnvironment(dockerEnvironment);
  if (typeof execFile !== "function" || typeof spawn !== "function") fail("local_docker_client_executor_invalid");
  if (!Number.isSafeInteger(maxBufferBytes) || maxBufferBytes < 1 || maxBufferBytes > MAX_OUTPUT_BYTES) {
    fail("local_docker_client_output_limit_invalid");
  }
  validateApiOverride(environment.DOCKER_API_VERSION);

  const signal = validateSignal(initializationSignal);
  assertNotAborted(signal);
  const endpoint = await resolveEndpoint(environment, execFile, maxBufferBytes, signal);
  const engineEnvironment = Object.freeze({ ...projectEnvironment(environment, false), DOCKER_HOST: endpoint, LC_ALL: "C" });
  await preflightApi(engineEnvironment, environment.DOCKER_API_VERSION, execFile, maxBufferBytes, signal);
  assertNotAborted(signal);

  const dockerClient = Object.freeze({
    run: async (args, options = {}) => {
      const checkedArgs = validateArgs(args);
      const timeoutMs = validateTimeout(checkedArgs, options?.timeoutMs);
      const signal = validateSignal(options?.signal);
      const processOptions = commandOptions(engineEnvironment, maxBufferBytes, timeoutMs, signal);
      return callExecFile(execFile, checkedArgs, processOptions);
    },
    spawnAttached: (containerId) => spawnAttached(containerId, true),
    /** Keeps stdin writable for the one binary V2 executor protocol session. */
    spawnAttachedOpenStdin: (containerId) => spawnAttached(containerId, false),
  });
  VALIDATED_LOCAL_DOCKER_CLIENTS.add(dockerClient);
  return dockerClient;

  function spawnAttached(containerId, closeStdin) {
    if (typeof containerId !== "string" || !DOCKER_ID_PATTERN.test(containerId)) fail("local_docker_client_argv_invalid");
    let child;
    try {
      child = spawn("docker", ["start", "--attach", "--interactive", containerId], {
        env: { ...engineEnvironment },
        shell: false,
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
      if (closeStdin && isWritableStream(child?.stdin)) child.stdin.end();
      if (!isRecord(child) || !isWritableStream(child.stdin) || !isReadableStream(child.stdout) || !isReadableStream(child.stderr) ||
          typeof child.on !== "function" || typeof child.once !== "function" || typeof child.kill !== "function" ||
          (!closeStdin && child.stdin.writableEnded !== false)) {
        fail("local_docker_client_stream_invalid");
      }
      return child;
    } catch (error) {
      const code = error?.message === "local_docker_client_stream_invalid" ? error.message : "local_docker_client_spawn_failed";
      const safeError = new Error(code);
      if (isRecord(child)) Object.defineProperty(safeError, "unusableChild", { value: child });
      throw safeError;
    }
  }
}

function snapshotEnvironment(environment) {
  if (!isRecord(environment)) fail("local_docker_client_environment_invalid");
  const copy = {};
  for (const [key, value] of Object.entries(environment)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(key)) fail("local_docker_client_environment_invalid");
    if (value === undefined) continue;
    if (typeof value !== "string" || /[\0\r\n]/u.test(value)) fail("local_docker_client_environment_invalid");
    if (ENVIRONMENT_KEYS.includes(key)) copy[key] = value;
  }
  return Object.freeze(copy);
}

function validateApiOverride(value) {
  if (value === undefined) return;
  try { assertLabExecutorV2EngineApiSupported(value); }
  catch (error) {
    const code = error?.message === "executor_v2_engine_api_invalid" ? error.message : "executor_v2_engine_api_unsupported";
    throw new Error(code, { cause: error });
  }
}

async function resolveEndpoint(environment, execFile, maxBufferBytes, signal) {
  const contextOverride = environment.DOCKER_CONTEXT;
  const hostOverride = environment.DOCKER_HOST;
  if (contextOverride !== undefined) {
    const contextName = validateContextName(contextOverride);
    return inspectContextEndpoint(contextName, environment, execFile, maxBufferBytes, signal);
  }
  if (hostOverride !== undefined) return validateEndpoint(hostOverride);

  let contextName;
  try {
    const result = await callExecFile(execFile, ["context", "show"], commandOptions(projectEnvironment(environment, true), maxBufferBytes, DEFAULT_TIMEOUT_MS, signal));
    assertNotAborted(signal);
    contextName = result.stdout.trim();
  } catch {
    if (signal?.aborted) fail("local_docker_client_aborted");
    fail("local_docker_client_context_invalid");
  }
  contextName = validateContextName(contextName);
  return inspectContextEndpoint(contextName, environment, execFile, maxBufferBytes, signal);
}

function validateContextName(value) {
  try { return assertLabExecutorV2DockerContextName(value); }
  catch { fail("local_docker_client_context_invalid"); }
}

async function inspectContextEndpoint(contextName, environment, execFile, maxBufferBytes, signal) {
  const contextEnvironment = projectEnvironment(environment, true);
  delete contextEnvironment.DOCKER_HOST;
  try {
    const result = await callExecFile(execFile, ["context", "inspect", contextName, "--format", "{{json .Endpoints.docker.Host}}"],
      commandOptions(contextEnvironment, maxBufferBytes, DEFAULT_TIMEOUT_MS, signal));
    assertNotAborted(signal);
    return validateEndpoint(parseLabExecutorV2ContextEndpoint(result.stdout));
  } catch (error) {
    if (signal?.aborted) fail("local_docker_client_aborted");
    if (error?.message === "executor_v2_docker_endpoint_not_local") throw error;
    fail("local_docker_client_context_inspection_failed");
  }
}

function validateEndpoint(endpoint) {
  try { return assertLabExecutorV2LocalDockerEndpoint(endpoint).endpoint; }
  catch (error) {
    const code = error?.message === "executor_v2_docker_endpoint_not_local" ? error.message : "local_docker_client_endpoint_invalid";
    throw new Error(code, { cause: error });
  }
}

async function preflightApi(environment, apiOverride, execFile, maxBufferBytes, signal) {
  let result;
  try {
    result = await callExecFile(execFile, ["version", "--format={{json .Server}}"], commandOptions(environment, maxBufferBytes, DEFAULT_TIMEOUT_MS, signal));
    assertNotAborted(signal);
  } catch {
    if (signal?.aborted) fail("local_docker_client_aborted");
    fail("local_docker_client_api_preflight_failed");
  }
  let server;
  try { server = JSON.parse(result.stdout); }
  catch { fail("local_docker_client_api_invalid"); }
  if (!isRecord(server)) fail("local_docker_client_api_invalid");
  try { assertLabExecutorV2EngineApiSupported(server.ApiVersion, apiOverride); }
  catch (error) {
    const code = error?.message === "executor_v2_engine_api_invalid" ? error.message : "executor_v2_engine_api_unsupported";
    throw new Error(code, { cause: error });
  }
}

function validateArgs(args) {
  if (!Array.isArray(args) || args.length < 1 || args.length > 128 ||
      args.some((argument) => typeof argument !== "string" || /\0/u.test(argument)) ||
      args.reduce((total, argument) => total + Buffer.byteLength(argument, "utf8"), 0) > 16 * 1024) {
    fail("local_docker_client_argv_invalid");
  }
  return args;
}

function validateTimeout(args, requested) {
  const timeoutMs = requested === undefined ? DEFAULT_TIMEOUT_MS : requested;
  const maximum = args[0] === "build" ? MAX_BUILD_TIMEOUT_MS : MAX_COMMAND_TIMEOUT_MS;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > maximum) fail("local_docker_client_timeout_invalid");
  return timeoutMs;
}

function validateSignal(signal) {
  if (signal === undefined) return undefined;
  if (!signal || typeof signal.aborted !== "boolean" || typeof signal.addEventListener !== "function" ||
      typeof signal.removeEventListener !== "function") fail("local_docker_client_signal_invalid");
  return signal;
}

function commandOptions(environment, maxBufferBytes, timeout, signal) {
  return {
    env: { ...environment, LC_ALL: "C" },
    shell: false,
    windowsHide: true,
    encoding: "utf8",
    maxBuffer: maxBufferBytes,
    timeout,
    ...(signal ? { signal } : {}),
  };
}

function projectEnvironment(environment, includeContext) {
  const copy = {};
  for (const key of ["PATH", "HOME", "DOCKER_CONFIG", "DOCKER_API_VERSION"]) {
    if (environment[key] !== undefined) copy[key] = environment[key];
  }
  if (includeContext && environment.DOCKER_CONTEXT !== undefined) copy.DOCKER_CONTEXT = environment.DOCKER_CONTEXT;
  return copy;
}

function callExecFile(execFile, args, options) {
  return new Promise((resolve, reject) => {
    try {
      execFile("docker", args, options, (error, stdout, stderr) => {
        if (error) {
          const stdoutText = toUtf8(error.stdout ?? stdout);
          const stderrText = toUtf8(error.stderr ?? stderr);
          if (combinedOutputBytes(stdoutText, stderrText) > options.maxBuffer) {
            reject(new Error("local_docker_client_output_limit_exceeded"));
            return;
          }
          const safeError = new Error("local_docker_client_command_failed");
          Object.defineProperties(safeError, {
            dockerExitCode: { value: error.code },
            dockerStdout: { value: stdoutText },
            dockerStderr: { value: stderrText },
          });
          reject(safeError);
          return;
        }
        const stdoutText = toUtf8(stdout);
        const stderrText = toUtf8(stderr);
        if (combinedOutputBytes(stdoutText, stderrText) > options.maxBuffer) {
          reject(new Error("local_docker_client_output_limit_exceeded"));
          return;
        }
        resolve({ stdout: stdoutText, stderr: stderrText });
      });
    } catch (error) {
      const safeError = new Error("local_docker_client_command_failed");
      Object.defineProperties(safeError, {
        dockerExitCode: { value: error?.code },
        dockerStdout: { value: toUtf8(error?.stdout) },
        dockerStderr: { value: toUtf8(error?.stderr) },
      });
      reject(safeError);
    }
  });
}

function combinedOutputBytes(stdout, stderr) {
  return Buffer.byteLength(stdout, "utf8") + Buffer.byteLength(stderr, "utf8");
}

function toUtf8(value) {
  if (typeof value === "string") return value;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return Buffer.from(value).toString("utf8");
  return "";
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isReadableStream(value) {
  return value !== null && typeof value === "object" && typeof value.on === "function" && typeof value.once === "function";
}

function isWritableStream(value) {
  return isReadableStream(value) && typeof value.end === "function";
}

function fail(code) {
  throw new Error(code);
}

function assertNotAborted(signal) {
  if (signal?.aborted) fail("local_docker_client_aborted");
}
