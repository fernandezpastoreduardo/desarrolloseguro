import { parseInternalAuditDiagnostic, type InternalAuditDiagnostic } from "@desarrolloseguro/core";

export type InternalAuditDiagnosticEvent = {
  type: "internal_audit_diagnostic";
  requestId: string;
  diagnostic: InternalAuditDiagnostic;
};

export type InternalAuditDiagnosticSink = (line: string) => void;

/** Writes only categorical diagnostics and a private request correlation id. */
export function createJsonLineInternalAuditDiagnostic(
  write: InternalAuditDiagnosticSink = (line) => process.stderr.write(line),
): (event: InternalAuditDiagnosticEvent) => void {
  return (event) => {
    const diagnostic = parseInternalAuditDiagnostic(event.diagnostic);
    if (!isRequestId(event.requestId) || !diagnostic) return;
    try {
      write(`${JSON.stringify({
        type: "internal_audit_diagnostic",
        requestId: event.requestId,
        diagnostic,
      })}\n`);
    } catch {
      // Diagnostics must not change scan completion or cleanup behavior.
    }
  };
}

function isRequestId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f-]{36}$/iu.test(value);
}
