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

/**
 * Argumentos del navegador de privacidad V1. Con la captura de rastreadores apagada (por defecto) son
 * exactamente los de siempre; encendida, reenvía `DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED=true` al ejecutor.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-capture-wiring.md
 */
export function privacyBrowserArguments(
  containerName: string,
  network: string,
  image: string,
  trackerCaptureEnabled = false,
): string[] {
  return [
    "run", "--interactive",
    "--name", containerName,
    ...restrictedPrivacyBrowserArguments(network),
    ...(trackerCaptureEnabled ? ["--env", "DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED=true"] : []),
    image,
  ];
}

export function dockerCommandArguments(
  dockerSocketPath = "/var/run/docker.sock",
  args: string[] = [],
): string[] {
  return ["--host", `unix://${dockerSocketPath}`, ...args];
}

/** Ruta del entrypoint V2 dentro de la imagen del navegador (misma convención que su ENTRYPOINT de V1). */
export const PUBLIC_AUDIT_V2_BROWSER_ENTRYPOINT = "apps/desarrollo-seguro/worker/dist/public-audit-v2-browser-executor-entrypoint.js";

/** Argumentos del proxy de egreso como los lanza el coordinador en V1 (red de broker, límites propios del proxy). */
export function privacyEgressProxyArguments(
  containerName: string,
  brokerNetwork: string,
  image: string,
  maxReceivedBytes: number,
): string[] {
  return [
    "run", "--detach",
    "--name", containerName,
    "--network", brokerNetwork,
    "--read-only",
    "--user", "1000:1000",
    "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges",
    "--pids-limit", "64",
    "--memory", "128m",
    "--cpus", "0.25",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000",
    "--env", `DS_PRIVACY_MAX_RECEIVED_BYTES=${maxReceivedBytes}`,
    image,
  ];
}

/**
 * Comando del navegador V2: mismos argumentos de seguridad, red interna y límites que `privacyBrowserArguments`,
 * más el proxy fijado por el coordinador y el entrypoint V2 como comando (sustituye al ENTRYPOINT de V1).
 */
export function publicAuditV2BrowserArguments(
  containerName: string,
  network: string,
  image: string,
  proxyUrl: string,
  consentLocatorV2Enabled = false,
  consentNoticeEnabled = false,
  consentSecondLayerEnabled = false,
): string[] {
  return [
    "run", "--interactive",
    "--name", containerName,
    ...restrictedPrivacyBrowserArguments(network),
    "--env", `DS_PRIVACY_PROXY_URL=${proxyUrl}`,
    ...(consentLocatorV2Enabled ? ["--env", "DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED=true"] : []),
    ...(consentNoticeEnabled ? ["--env", "DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED=true"] : []),
    ...(consentSecondLayerEnabled ? ["--env", "DS_PUBLIC_AUDIT_V2_CONSENT_SECOND_LAYER_ENABLED=true"] : []),
    "--entrypoint", "node",
    image,
    PUBLIC_AUDIT_V2_BROWSER_ENTRYPOINT,
  ];
}
