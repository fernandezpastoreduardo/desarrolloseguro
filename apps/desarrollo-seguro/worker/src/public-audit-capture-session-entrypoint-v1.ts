import type { PublicAuditCaptureRequestV1 } from "./public-audit-capture-executor-v1.js";
import {
  openPublicAuditCaptureSessionBrowserV1,
} from "./public-audit-capture-session-browser-v1.js";
import { createPublicAuditCaptureSessionLineReaderV1 } from "./public-audit-capture-session-line-reader-v1.js";
import {
  runPublicAuditCaptureSessionProtocolV1,
  type PublicAuditCaptureSessionDriverV1,
  type PublicAuditCaptureSessionRunnerResultV1,
} from "./public-audit-capture-session-runner-v1.js";
import type { PublicAuditCaptureLauncherV1 } from "./public-audit-capture-runner-v1.js";

type SessionWriterV1 = {
  write(value: string, callback: (error?: Error | null) => void): boolean;
};

const SAFE_ERRORS = new Set([
  "request_aborted",
  "public_audit_capture_request_too_large",
  "public_audit_capture_command_too_large",
  "public_audit_capture_session_protocol_invalid",
  "public_audit_capture_session_command_invalid",
  "public_audit_capture_session_event_invalid",
  "public_audit_capture_session_proxy_invalid",
  "public_audit_capture_session_open_failed",
  "public_audit_capture_session_browser_launch_failed",
  "public_audit_capture_session_browser_context_failed",
  "public_audit_capture_session_browser_page_failed",
  "public_audit_capture_session_cdp_attach_failed",
  "public_audit_capture_session_network_observer_start_failed",
  "public_audit_capture_session_state_invalid",
  "public_audit_capture_session_cleanup_failed",
  "public_audit_capture_session_input_too_large",
  "public_audit_capture_session_frame_count_exceeded",
  "public_audit_capture_session_framing_invalid",
  "public_audit_capture_session_child_closed",
  "public_audit_capture_session_input_failed",
  "public_audit_consent_ui_wire_invalid",
]);

/** Wires bounded stdin/stdout to the session protocol and emits only allowlisted diagnostics. */
export async function runPublicAuditCaptureSessionEntrypointV1(options: {
  input: AsyncIterable<Uint8Array>;
  stdout: SessionWriterV1;
  stderr: SessionWriterV1;
  proxyUrl: string | undefined;
  signal: AbortSignal;
  launch?: PublicAuditCaptureLauncherV1;
  openDriver?: (
    request: PublicAuditCaptureRequestV1,
    signal: AbortSignal,
  ) => Promise<PublicAuditCaptureSessionDriverV1>;
}): Promise<PublicAuditCaptureSessionRunnerResultV1> {
  const reader = createPublicAuditCaptureSessionLineReaderV1(options.input);
  try {
    const startLine = await reader.receiveLine();
    return await runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: reader.receiveLine,
      sendLine: (line) => writeLine(options.stdout, line),
      openDriver: options.openDriver ?? ((request, signal) => openPublicAuditCaptureSessionBrowserV1({
        request,
        proxyUrl: options.proxyUrl,
        signal,
        ...(options.launch ? { launch: options.launch } : {}),
      })),
      signal: options.signal,
    });
  } catch (error) {
    const code = safeErrorCode(error);
    try { await writeLine(options.stderr, code); } catch { /* stderr failure cannot publish browser evidence */ }
    throw new Error(code, { cause: error });
  }
}

function safeErrorCode(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  return SAFE_ERRORS.has(code) ? code : "public_audit_capture_session_failed";
}

function writeLine(writer: SessionWriterV1, line: string): Promise<void> {
  return new Promise((resolve, reject) => {
    writer.write(`${line}\n`, (error) => error ? reject(new Error("public_audit_capture_session_output_failed")) : resolve());
  });
}
