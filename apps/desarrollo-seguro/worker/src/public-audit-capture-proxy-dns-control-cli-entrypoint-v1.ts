import {
  PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_ERRORS_V1,
  runPublicAuditCaptureProxyDnsControlCliV1,
} from "./public-audit-capture-proxy-dns-control-cli-v1.js";

try {
  await runPublicAuditCaptureProxyDnsControlCliV1(process.stdin, process.stdout);
} catch (error) {
  const message = error instanceof Error ? error.message : "";
  const safeCode = PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_ERRORS_V1.includes(
    message as (typeof PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_ERRORS_V1)[number],
  ) ? message : "public_audit_capture_proxy_dns_control_cli_failed";
  process.stderr.write(`${safeCode}\n`);
  process.exitCode = 1;
}
