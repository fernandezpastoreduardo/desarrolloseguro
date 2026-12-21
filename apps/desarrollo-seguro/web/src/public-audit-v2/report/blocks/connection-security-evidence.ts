import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";

type MeasurementEvidence = PublicAuditPublishedReportV2["deterministicMeasurements"]["evidence"][number];
export type ControlEvidence = Extract<MeasurementEvidence, { kind: "dns" | "tls" | "http" | "headers" }>;

/** Las filas de estado del navegador (cookie, almacenamiento, terceros) tienen su propio bloque, no este. */
export function isControlEvidence(evidence: MeasurementEvidence): evidence is ControlEvidence {
  return evidence.kind === "dns" || evidence.kind === "tls" || evidence.kind === "http" || evidence.kind === "headers";
}

const CERTIFICATE = { valid: "válido", invalid: "inválido", expired: "caducado", self_signed: "autofirmado", unknown: "desconocido" } as const;
const HOSTNAME_MATCH = { match: "coincide", mismatch: "no coincide", unknown: "desconocido" } as const;
const TRANSITION = {
  initial: "solicitud inicial del documento",
  http_redirect: "respuesta de redirección HTTP",
  redirect_destination: "destino de la redirección",
  document_navigation: "nueva navegación del documento",
} as const;
const BRANCH = { reject: "rama de rechazo", accept_withdraw: "rama de aceptación y retirada" } as const;
const CHECKPOINT = { initial: "carga inicial", after_action: "después de la acción", after_reload: "después de recargar" } as const;

const presence = (value: boolean): string => (value ? "presente" : "ausente");

/** Descripción técnica de una evidencia determinista: aquí sí van los códigos (A, AAAA, HTTP, nombres de cabecera). */
export function describeControlEvidence(evidence: ControlEvidence): string {
  const host = `Host observado: ${evidence.hostname}`;
  switch (evidence.kind) {
    case "dns":
      return `${host}; estado DNS: ${evidence.status === "resolved" ? "resuelto" : "sin resolución"}; registros A: ${evidence.aRecordCount ?? "sin dato"}, AAAA: ${evidence.aaaaRecordCount ?? "sin dato"}.`;
    case "tls":
      return `${host}; certificado: ${CERTIFICATE[evidence.certificate]}; nombre: ${HOSTNAME_MATCH[evidence.hostnameMatch]}${evidence.protocol ? `; protocolo ${evidence.protocol}` : ""}.`;
    case "http":
      return `${host}; HTTP ${evidence.statusCode ?? "sin respuesta"}; ${TRANSITION[evidence.transition]}.`;
    case "headers":
      return `${host}; HTTP ${evidence.statusCode}; Strict-Transport-Security ${presence(evidence.hsts)}, X-Content-Type-Options nosniff ${presence(evidence.nosniff)}, protección de marcos ${presence(evidence.frameProtection)}, Referrer-Policy ${presence(evidence.referrerPolicy)}, Content-Security-Policy ${presence(evidence.csp)}.`;
  }
}

export function describeEvidenceProvenance(evidence: ControlEvidence): { branch: string; checkpoint: string; observedAt: string } {
  return { branch: BRANCH[evidence.branch], checkpoint: CHECKPOINT[evidence.checkpoint], observedAt: evidence.observedAt };
}
