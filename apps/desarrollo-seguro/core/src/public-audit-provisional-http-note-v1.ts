/**
 * Nota provisional por HTTP sin cifrar en informe incompleto (T1, dictamen n.º 23 A). Especificación:
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-provisional-note-http.md.
 *
 * Función pura: solo decide si el aviso aplica y fija su literal aprobado. No recalcula la nota ni cambia el tope.
 */

import { isPublicAuditSingleScoreRubricVersion } from "./public-audit-single-score-v1.js";

/** Tope de nota que el aviso explica. Coincide con el tope de `https_redirect_missing` (dictamen #21 D). */
export const PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_CAP_V1 = 50;

/** Literal aprobado (dictamen n.º 23 A). No se reescribe ni se parafrasea. */
export const PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1 =
  "Nota provisional no disponible. La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo acreditado. La observación quedó incompleta y no permite calcular una nota numérica completa.";

export type ProvisionalHttpNoteFindingInput = {
  readonly findingCode: string;
  readonly status: string;
  readonly severity: string;
};

export type ProvisionalHttpNoteInput = {
  readonly essentialObservationStatus: "complete" | "incomplete" | "failed";
  readonly findings: readonly ProvisionalHttpNoteFindingInput[];
  /** `statusCode` de las filas `transport_http_homepage` publicadas. Vacío: no hay respuesta HTTP reproducible. */
  readonly httpHomepageStatusCodes: readonly number[];
};

/** Forma mínima de un informe publicado que necesita el aviso (el DTO completo la cumple sin conversión). */
export type ProvisionalHttpNoteReportInput = {
  readonly rubricVersion?: string;
  readonly coverage: { readonly essentialObservationStatus: "complete" | "incomplete" | "failed" };
  readonly findings: readonly ProvisionalHttpNoteFindingInput[];
  readonly evidence: readonly { readonly type: string; readonly statusCode?: unknown }[];
};

const HTTP_REDIRECT_MISSING_CODE = "https_redirect_missing";
const HTTP_HOMEPAGE_EVIDENCE_TYPE = "transport_http_homepage";

/**
 * Solo `200` prueba contenido servido: la fila publicada no lleva cuerpo ni tamaño (ver la especificación). Los
 * `2xx` sin cuerpo por definición (204, 205) quedan fuera; 201, 202, 203 y 206 no se tratan como prueba (ante la duda,
 * no se activa). Un `200` vacío no se distingue aún: laguna documentada, ampliar el contrato queda para después.
 */
function provesServedContent(statusCode: number): boolean {
  return statusCode === 200;
}

/**
 * El aviso aplica solo si: la observación esencial no está completa; hay un hallazgo `https_redirect_missing`
 * acreditado y grave; y una respuesta HTTP reproducible (fila `transport_http_homepage`) es 200.
 */
export function evaluatePublicAuditProvisionalHttpNoteV1(input: ProvisionalHttpNoteInput): boolean {
  if (input.essentialObservationStatus === "complete") return false;
  const accreditedGrave = input.findings.some((finding) =>
    finding.findingCode === HTTP_REDIRECT_MISSING_CODE && finding.status === "accredited" && finding.severity === "grave");
  if (!accreditedGrave) return false;
  return input.httpHomepageStatusCodes.some(provesServedContent);
}

/** Evaluación directa sobre un informe publicado (web y API usan la misma regla). */
export function evaluatePublicAuditProvisionalHttpNoteForReportV1(report: ProvisionalHttpNoteReportInput): boolean {
  // La nota única (rúbricas V4 y V5) ya marca ella misma lo provisional y se muestra (dictamen 40 P5): sin aviso aparte.
  if (isPublicAuditSingleScoreRubricVersion(report.rubricVersion)) return false;
  return evaluatePublicAuditProvisionalHttpNoteV1({
    essentialObservationStatus: report.coverage.essentialObservationStatus,
    findings: report.findings,
    httpHomepageStatusCodes: report.evidence.flatMap((row) =>
      row.type === HTTP_HOMEPAGE_EVIDENCE_TYPE && typeof row.statusCode === "number" ? [row.statusCode] : []),
  });
}

/** Literal del aviso, o `null` cuando no aplica. */
export function buildPublicAuditProvisionalHttpNoteTextV1(applies: boolean): string | null {
  return applies ? PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1 : null;
}
