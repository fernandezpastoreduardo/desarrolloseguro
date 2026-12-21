/**
 * Dimensiones del resumen «Notas por partes», en el orden decidido el 2026-12-21 (UI-22, P1 opción B y P2 opción A).
 * Los nombres de privacidad, cumplimiento legal, rendimiento y accesibilidad son los de public-audit-v2-scoring-dimensions.md
 * (con «Cumplimiento legal» como decisión del desarrollador). Seguridad y transparencia aún no tienen especificación.
 * Es un modelo estático: no sale del DTO y no lleva nota ni número.
 */
export interface DimensionSummaryItem {
  readonly key: string;
  readonly name: string;
}

export const DIMENSION_SUMMARY_ITEMS: readonly DimensionSummaryItem[] = [
  { key: "privacy", name: "Privacidad" },
  { key: "legal-compliance", name: "Cumplimiento legal" },
  { key: "performance", name: "Rendimiento" },
  { key: "accessibility", name: "Accesibilidad" },
  { key: "security", name: "Seguridad" },
  { key: "transparency", name: "Transparencia" },
];
