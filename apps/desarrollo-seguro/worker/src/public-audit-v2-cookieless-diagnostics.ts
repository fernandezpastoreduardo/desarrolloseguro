/**
 * Diagnósticos internos de la medición sin cookies (C2a y C2b). Solo códigos cerrados: nunca valores, URLs, nombres de
 * parámetro ni huellas. Por defecto se escriben como una línea JSON en stderr, como el resto de diagnósticos del ejecutor.
 */
export type CookielessDiagnosticStage =
  | "request_fingerprint"
  | "stored_values"
  | "repeat_reload"
  | "repeat_clean_context"
  | "after_reject_reload";

export type CookielessDiagnosticCause =
  | "fingerprint_failed"
  | "stored_values_read_failed"
  | "reload_failed"
  | "clean_context_failed"
  | "load_incomplete"
  | "budget_exceeded"
  | "probe_aborted"
  | "purpose_undetermined";

export type PublicAuditV2CookielessDiagnostic = {
  type: "public_audit_v2_cookieless_identifier";
  stage: CookielessDiagnosticStage;
  causeCode: CookielessDiagnosticCause;
};

export type PublicAuditV2CookielessDiagnosticWriter = (diagnostic: PublicAuditV2CookielessDiagnostic) => void;

/** Emisor ya ligado a la escritura configurada: recibe solo etapa y causa cerradas. */
export type CookielessDiagnosticEmitter = (stage: CookielessDiagnosticStage, causeCode: CookielessDiagnosticCause) => void;

export function createCookielessDiagnosticEmitter(writer?: PublicAuditV2CookielessDiagnosticWriter): CookielessDiagnosticEmitter {
  const write = writer ?? writeStderrDiagnostic;
  return (stage, causeCode) => write({ type: "public_audit_v2_cookieless_identifier", stage, causeCode });
}

const writeStderrDiagnostic: PublicAuditV2CookielessDiagnosticWriter = (diagnostic) => {
  process.stderr.write(`${JSON.stringify(diagnostic)}\n`);
};
