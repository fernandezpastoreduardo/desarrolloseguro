/** Encabezados de las cajas explicativas llanas (D-UI-6). El texto de cada caja lo aporta su bloque. */
export type ReportExplainerKind = "meaning" | "why-it-matters";

export const REPORT_EXPLAINER_HEADING: Readonly<Record<ReportExplainerKind, string>> = {
  meaning: "Qué significa.",
  "why-it-matters": "Por qué importa.",
};
