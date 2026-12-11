export type PublicAuditCaptureContainerConfigurationV2 = {
  runId: string;
  analysisId: string;
  containerName: string;
  internalNetwork: string;
  image: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const IMAGE_DIGEST = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}@sha256:[a-f0-9]{64}$/iu;
const ENTRYPOINT = "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js";

/** Builds the isolated V2 Chromium command; callers supply only trusted runtime configuration. */
export function publicAuditCaptureContainerArgumentsV2(configuration: PublicAuditCaptureContainerConfigurationV2): string[] {
  if (!UUID.test(configuration.runId) || !UUID.test(configuration.analysisId) ||
      configuration.containerName !== `development-security-public-capture-v2-${configuration.runId}` ||
      configuration.internalNetwork !== `development-security-public-v2-${configuration.runId}` ||
      !IMAGE_DIGEST.test(configuration.image)) {
    throw new Error("public_capture_v2_container_config_invalid");
  }

  return [
    "run", "--interactive", "--name", configuration.containerName,
    "--label", `io.desarrolloseguro.runId=${configuration.runId}`,
    "--label", `io.desarrolloseguro.analysisId=${configuration.analysisId}`,
    "--label", "io.desarrolloseguro.role=public-audit-capture-browser-v2",
    "--network", configuration.internalNetwork,
    "--read-only", "--user", "1001:1001", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--pids-limit", "128",
    "--memory", "1024m", "--memory-swap", "1024m", "--cpus", "1",
    "--shm-size", "128m", "--log-driver", "none",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001",
    "--env", "HOME=/tmp", "--env", "XDG_CACHE_HOME=/tmp/.cache",
    "--env", "DS_PUBLIC_AUDIT_PROXY_URL=http://public-capture-proxy:3128",
    "--entrypoint", "node", configuration.image, ENTRYPOINT,
  ];
}
