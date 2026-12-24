/**
 * Dimensiones del resumen «Notas por partes», en el orden decidido el 2026-12-21 (UI-22, P1 opción B y P2 opción A).
 * Los nombres de privacidad, cumplimiento legal, rendimiento y accesibilidad son los de public-audit-v2-scoring-dimensions.md
 * (con «Cumplimiento legal» como decisión del desarrollador). Seguridad y transparencia aún no tienen especificación ni metodología: «Previsto» (dictamen #15); el resto, «Próximamente».
 * La lista es estática; el estado de privacidad, cumplimiento legal y rendimiento sale, si existe, de `scoreV3.dimensions`
 * del DTO (T5c, F3-1). Accesibilidad, seguridad y transparencia nunca llevan nota.
 */
export interface DimensionSummaryItem {
  readonly key: string;
  readonly name: string;
  /** Clave en `scoreV3.dimensions` cuando la dimensión ya se calcula en el backend; ausente si no. */
  readonly publishedKey?: "privacy" | "legal" | "performance";
  /** «planned»: sin metodología definida (dictamen #15, B.4); «soon»: con metodología en curso. */
  readonly status: "planned" | "soon";
}

export const DIMENSION_SUMMARY_ITEMS: readonly DimensionSummaryItem[] = [
  { key: "privacy", status: "soon", name: "Privacidad", publishedKey: "privacy" },
  { key: "legal-compliance", status: "soon", name: "Cumplimiento legal", publishedKey: "legal" },
  { key: "performance", status: "soon", name: "Rendimiento", publishedKey: "performance" },
  { key: "accessibility", status: "soon", name: "Accesibilidad" },
  { key: "security", status: "planned", name: "Seguridad" },
  { key: "transparency", status: "planned", name: "Transparencia" },
];

/** Estado publicado de una dimensión (mismo vocabulario cerrado que `scoreV3.dimensions`). */
export type PublishedDimensionState =
  | { readonly status: "scored"; readonly score: number }
  | { readonly status: "not_applicable" }
  | { readonly status: "not_evaluated" };

export type PublishedDimensions = Readonly<Record<"privacy" | "legal" | "performance", PublishedDimensionState>>;

/** Lo que pinta una fila: nota, estado de dimensión medida sin cifra, o el estado estático previo. */
export type DimensionRowState =
  | { readonly kind: "scored"; readonly score: number }
  | { readonly kind: "not_applicable" }
  | { readonly kind: "not_evaluated" }
  | { readonly kind: "planned" | "soon" };

/**
 * Estado de cada fila. Sin dimensiones publicadas (informe anterior, bandera apagada o cifra oculta) todas conservan su
 * estado estático. Con ellas, solo las tres calculadas cambian; el resto sigue «Próximamente» o «Previsto».
 */
export function resolveDimensionRowState(item: DimensionSummaryItem, dimensions: PublishedDimensions | null): DimensionRowState {
  if (dimensions === null || item.publishedKey === undefined) return { kind: item.status };
  const published = dimensions[item.publishedKey];
  return published.status === "scored" ? { kind: "scored", score: published.score } : { kind: published.status };
}

/**
 * Filas que se pintan. Sin dimensiones publicadas solo quedan las que aún no existen: privacidad, cumplimiento legal y
 * rendimiento existen y el informe no dice su estado (spec de UI 6.4).
 */
export function visibleDimensionItems(dimensions: PublishedDimensions | null): readonly DimensionSummaryItem[] {
  return dimensions === null ? DIMENSION_SUMMARY_ITEMS.filter((item) => item.publishedKey === undefined) : DIMENSION_SUMMARY_ITEMS;
}

/** Motivos aprobados que el informe trae para una dimensión «no evaluada»; solo rendimiento los publica. */
export type DimensionCauses = Partial<Record<keyof PublishedDimensions, readonly string[]>>;
