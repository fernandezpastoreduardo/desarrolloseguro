export const EGRESS_SOCKET_DIRECTORY = "/run/development-security-egress";

export function executorArguments(
  executorImage: string,
  volumeName: string,
  executorName: string,
): string[] {
  return [
    "run", "--interactive",
    "--name", executorName,
    ...restrictedContainerArguments("none"),
    "--mount", `type=volume,source=${volumeName},target=${EGRESS_SOCKET_DIRECTORY},readonly`,
    executorImage,
  ];
}

export function brokerArguments(
  brokerImage: string,
  network: string,
  brokerName: string,
  volumeName: string,
): string[] {
  return [
    "run", "--interactive",
    "--name", brokerName,
    ...restrictedContainerArguments(network),
    "--mount", `type=volume,source=${volumeName},target=${EGRESS_SOCKET_DIRECTORY}`,
    brokerImage,
  ];
}

export function restrictedContainerArguments(network: string): string[] {
  return [
    "--network", network,
    "--read-only",
    "--user", "1000:1000",
    "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges",
    "--pids-limit", "64",
    "--memory", "256m",
    "--cpus", "0.5",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000",
  ];
}

export function restrictedPrivacyBrowserArguments(network: string): string[] {
  return [
    "--network", network,
    "--read-only",
    "--user", "1001:1001",
    "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges",
    "--pids-limit", "128",
    "--memory", "1024m",
    "--cpus", "1",
    "--shm-size", "128m",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m,uid=1001,gid=1001",
  ];
}

export function privacyBrowserArguments(
  containerName: string,
  network: string,
  image: string,
): string[] {
  return [
    "run", "--interactive",
    "--name", containerName,
    ...restrictedPrivacyBrowserArguments(network),
    image,
  ];
}

export function dockerCommandArguments(
  dockerSocketPath = "/var/run/docker.sock",
  args: string[] = [],
): string[] {
  return ["--host", `unix://${dockerSocketPath}`, ...args];
}
