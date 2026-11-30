const LEGACY_EXECUTOR_COMMAND_TIMEOUT_MS = 38_000;
const DOMAIN_V3_EXECUTOR_COMMAND_TIMEOUT_MS = 158_000;

export function getExecutorCommandTimeoutMs(profileVersion: string): number {
  return profileVersion === "domain-v3"
    ? DOMAIN_V3_EXECUTOR_COMMAND_TIMEOUT_MS
    : LEGACY_EXECUTOR_COMMAND_TIMEOUT_MS;
}
