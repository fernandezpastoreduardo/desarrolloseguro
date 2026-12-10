import { runPublicAuditCaptureSessionEntrypointV1 } from "./public-audit-capture-session-entrypoint-v1.js";

const abortController = new AbortController();
const abort = (): void => abortController.abort();
process.once("SIGINT", abort);
process.once("SIGTERM", abort);

try {
  await runPublicAuditCaptureSessionEntrypointV1({
    input: process.stdin,
    stdout: process.stdout,
    stderr: process.stderr,
    proxyUrl: process.env.DS_PUBLIC_AUDIT_PROXY_URL,
    signal: abortController.signal,
  });
} catch {
  process.exitCode = 1;
} finally {
  process.removeListener("SIGINT", abort);
  process.removeListener("SIGTERM", abort);
}
