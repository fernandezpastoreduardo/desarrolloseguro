export type PublicAuditCaptureContainerConfigurationV1 = {
  runId: string;
  containerName: string;
  internalNetwork: string;
  image: string;
};

const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const IMAGE_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}(?:@sha256:[a-f0-9]{64})?$/iu;

/** Builds arguments only for the public capture executor; it does not start a container. */
export function publicAuditCaptureContainerArgumentsV1(
  configuration: PublicAuditCaptureContainerConfigurationV1,
): string[] {
  if (!RUN_ID.test(configuration.runId) ||
      configuration.containerName !== `development-security-public-capture-${configuration.runId}` ||
      configuration.internalNetwork !== `development-security-public-${configuration.runId}` ||
      !IMAGE_REFERENCE.test(configuration.image)) {
    throw new Error("public_capture_container_config_invalid");
  }

  return [
    "run", "--interactive",
    "--name", configuration.containerName,
    "--label", `io.desarrolloseguro.runId=${configuration.runId}`,
    "--network", configuration.internalNetwork,
    "--read-only",
    "--user", "1001:1001",
    "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges",
    "--pids-limit", "128",
    "--memory", "1024m",
    "--memory-swap", "1024m",
    "--cpus", "1",
    "--shm-size", "128m",
    "--log-driver", "none",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001",
    "--env", "HOME=/tmp",
    "--env", "XDG_CACHE_HOME=/tmp/.cache",
    "--env", "DS_PUBLIC_AUDIT_PROXY_URL=http://public-capture-proxy:3128",
    "--entrypoint", "node",
    configuration.image,
    "apps/desarrollo-seguro/worker/dist/public-audit-capture-executor-entrypoint.js",
  ];
}
