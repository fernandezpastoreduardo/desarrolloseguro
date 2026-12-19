/**
 * Los tres niveles de resultado (spec §5.2) más la pista de revisión. Rótulos de la lámina UI-0 aprobada.
 * «Incumplimiento legal acreditado» es el único rótulo que puede llevar el rojo de infracción.
 */
export type ReportLevelId = "legal-proven" | "pending-confirmation" | "measured-fact" | "review-hint";

export const REPORT_LEVEL_LABEL: Readonly<Record<ReportLevelId, string>> = {
  "legal-proven": "Incumplimiento legal acreditado",
  "pending-confirmation": "Pendiente de confirmar",
  "measured-fact": "Hecho medido",
  "review-hint": "Pista de revisión",
};
