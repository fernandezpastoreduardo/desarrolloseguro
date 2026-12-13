const MINIMUM_API_VERSION = Object.freeze({ major: 1, minor: 51, value: "1.51" });
const API_VERSION_PATTERN = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/u;

/** Throws unless the Docker Engine server API supports the V2 LAB network preflight. */
export function assertLabExecutorV2EngineApiSupported(serverApiVersion, dockerApiVersionOverride) {
  const server = parseAndAssertSupported(serverApiVersion);
  const effectiveVersion = dockerApiVersionOverride === undefined
    ? serverApiVersion
    : dockerApiVersionOverride;
  const effective = parseAndAssertSupported(effectiveVersion);
  if (compareVersions(effective, server) > 0) throw new Error("executor_v2_engine_api_unsupported");
  return {
    accepted: true,
    apiVersion: serverApiVersion,
    effectiveApiVersion: effectiveVersion,
    minimumApiVersion: MINIMUM_API_VERSION.value,
  };
}

function parseAndAssertSupported(apiVersion) {
  const parsed = parseApiVersion(apiVersion);
  if (parsed.major < MINIMUM_API_VERSION.major ||
      parsed.major === MINIMUM_API_VERSION.major && parsed.minor < MINIMUM_API_VERSION.minor) {
    throw new Error("executor_v2_engine_api_unsupported");
  }
  return parsed;
}

function compareVersions(left, right) {
  if (left.major !== right.major) return left.major - right.major;
  return left.minor - right.minor;
}

function parseApiVersion(apiVersion) {
  if (typeof apiVersion !== "string") throw new Error("executor_v2_engine_api_invalid");
  const match = API_VERSION_PATTERN.exec(apiVersion);
  if (!match) throw new Error("executor_v2_engine_api_invalid");
  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor)) throw new Error("executor_v2_engine_api_invalid");
  return { major, minor };
}
