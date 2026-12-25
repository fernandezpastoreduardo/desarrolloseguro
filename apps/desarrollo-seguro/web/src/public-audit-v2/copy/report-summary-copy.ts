import { PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";

/**
 * Textos de la vista de resumen (informe de más de 90 días). Provisionales salvo indicación: registrados en
 * agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md (RES-1 a RES-6).
 */
export const REPORT_SUMMARY_COPY = {
  eyebrow: "Informe de más de 90 días",
  lead: "La evidencia técnica detallada de este informe se elimina a los 90 días. Queda este resumen.",
  explanationHeading: "Explicación resumida",
  dateLabel: "Fecha del informe",
  resultLabel: "Resultado",
  statusLabel: "Estado del análisis",
  hashLabel: "Huella digital del informe (SHA-256)",
  /** Aclaración exigida por el dictamen 35 (1). */
  hashNote: "La huella digital (hash) se conserva únicamente como referencia de integridad y no permite reconstruir la evidencia eliminada.",
} as const;

/** Explicación sin remitir a evidencias ni etapas que ya no se muestran. */
export const REPORT_SUMMARY_EXPLANATION: Readonly<Record<(typeof PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1)[number], string>> = {
  audit_complete: "Se completaron las observaciones esenciales incluidas en esta auditoría.",
  audit_incomplete: "Algunas observaciones esenciales no pudieron completarse.",
  audit_failed: "La auditoría se detuvo antes de producir un resultado completo.",
  accredited_findings: "El informe recogió hechos acreditados durante el análisis.",
  confirmed_legal_violation: "El informe acreditó una conducta vinculada a preceptos legales.",
};
