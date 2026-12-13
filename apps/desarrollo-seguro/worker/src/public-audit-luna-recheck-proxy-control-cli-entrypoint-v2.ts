import {
  PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CLI_ERRORS_V2,
  runPublicAuditLunaRecheckProxyControlCliV2,
} from "./public-audit-luna-recheck-proxy-control-cli-v2.js";

try {
  await runPublicAuditLunaRecheckProxyControlCliV2(process.stdin, process.stdout);
} catch (error) {
  const message = error instanceof Error ? error.message : "";
  const safeCode = PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CLI_ERRORS_V2.includes(
    message as (typeof PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CLI_ERRORS_V2)[number],
  ) ? message : "public_audit_luna_recheck_proxy_cli_failed";
  process.stderr.write(`${safeCode}\n`);
  process.exitCode = 1;
}
