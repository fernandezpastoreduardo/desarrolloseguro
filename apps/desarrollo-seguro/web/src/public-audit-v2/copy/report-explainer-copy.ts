/** Encabezados de las cajas explicativas llanas (D-UI-6). El texto de cada caja lo aporta su bloque. */
export type ReportExplainerKind = "meaning" | "why-it-matters";

export const REPORT_EXPLAINER_HEADING: Readonly<Record<ReportExplainerKind, string>> = {
  meaning: "Qué significa.",
  "why-it-matters": "Por qué importa.",
};

/** Resumen visible del plegable de un bloque (spec de UI 6.3); el nombre accesible añade el del bloque. */
export const REPORT_FOLD_SUMMARY = "Ver el detalle";
