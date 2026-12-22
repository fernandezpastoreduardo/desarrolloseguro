/**
 * Dimensiones del resumen «Notas por partes», en el orden decidido el 2026-12-21 (UI-22, P1 opción B y P2 opción A).
 * Los nombres de privacidad, cumplimiento legal, rendimiento y accesibilidad son los de public-audit-v2-scoring-dimensions.md
 * (con «Cumplimiento legal» como decisión del desarrollador). Seguridad y transparencia aún no tienen especificación ni metodología: «Previsto» (dictamen #15); el resto, «Próximamente».
 * Es un modelo estático: no sale del DTO y no lleva nota ni número.
 */
export interface DimensionSummaryItem {
  readonly key: string;
  readonly name: string;
  /** «planned»: sin metodología definida (dictamen #15, B.4); «soon»: con metodología en curso. */
  readonly status: "planned" | "soon";
}

export const DIMENSION_SUMMARY_ITEMS: readonly DimensionSummaryItem[] = [
  { key: "privacy", status: "soon", name: "Privacidad" },
  { key: "legal-compliance", status: "soon", name: "Cumplimiento legal" },
  { key: "performance", status: "soon", name: "Rendimiento" },
  { key: "accessibility", status: "soon", name: "Accesibilidad" },
  { key: "security", status: "planned", name: "Seguridad" },
  { key: "transparency", status: "planned", name: "Transparencia" },
];
