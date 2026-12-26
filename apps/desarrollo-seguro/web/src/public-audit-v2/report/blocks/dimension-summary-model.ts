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
  /** No puntúa en esta versión: con medición en el informe, su tarjeta lo dice. */
  readonly zeroWeight?: true;
  /** «planned»: sin metodología definida (dictamen #15, B.4); «soon»: con metodología en curso. */
  readonly status: "planned" | "soon";
}

export const DIMENSION_SUMMARY_ITEMS: readonly DimensionSummaryItem[] = [
  { key: "privacy", status: "soon", name: "Privacidad", publishedKey: "privacy" },
  { key: "legal-compliance", status: "soon", name: "Cumplimiento legal", publishedKey: "legal" },
  { key: "performance", status: "soon", name: "Rendimiento", publishedKey: "performance" },
  { key: "accessibility", status: "soon", name: "Accesibilidad", zeroWeight: true },
  { key: "security", status: "planned", name: "Seguridad" },
  { key: "transparency", status: "planned", name: "Transparencia", zeroWeight: true },
];

/** Estado publicado de una dimensión (mismo vocabulario cerrado que `scoreV3.dimensions`). */
export type PublishedDimensionState =
  | { readonly status: "scored"; readonly score: number }
  | { readonly status: "not_applicable" }
  | { readonly status: "not_evaluated" };

export type PublishedDimensions = Readonly<Record<"privacy" | "legal" | "performance", PublishedDimensionState>>;

/** Lo que pinta una fila: nota, estado de dimensión sin cifra, o el estado estático previo. */
export type DimensionRowState =
  | { readonly kind: "scored"; readonly score: number }
  | { readonly kind: "measured" }
  | { readonly kind: "not_applicable" }
  | { readonly kind: "not_evaluated" }
  | { readonly kind: "incomplete" }
  | { readonly kind: "planned" | "soon" };

/**
 * Estado de la tarjeta «Accesibilidad» (ACC1; spec public-audit-v2-accessibility.md, «Tarjeta en «Notas por partes»»).
 * Peso cero: nunca lleva cifra.
 */
export type AccessibilityCardState = "measured" | "incomplete" | "not_evaluated" | "not_applicable";

/** Subconjunto de `PublicAuditAccessibilityMeasurementV1` que necesita la tarjeta. */
export interface AccessibilityMeasurementInput {
  readonly profile: "mobile" | "desktop";
  readonly status: "measured" | "not_measured_failed";
}

/**
 * «Medida»: hay una medición por perfil y las dos están medidas. «No evaluada»: hay mediciones, pero falta un perfil o
 * alguno no está medido. Sin mediciones en el informe (informe anterior o bandera apagada) devuelve `undefined`: no
 * sabemos si la dimensión se midió, así que la fila conserva su estado estático («Próximamente»), nunca «No aplica».
 */
export function resolveAccessibilityCardState(
  rows: readonly AccessibilityMeasurementInput[] | null | undefined,
): AccessibilityCardState | undefined {
  if (rows === null || rows === undefined || rows.length === 0) return undefined;
  const profiles = new Set(rows.map((row) => row.profile));
  const complete = profiles.has("mobile") && profiles.has("desktop") && rows.length === profiles.size;
  if (!complete) return "not_evaluated";
  const measured = rows.filter((row) => row.status === "measured").length;
  // M2: con un perfil medido y otro no, la fila dice lo mismo que el bloque.
  if (measured === rows.length) return "measured";
  return measured === 0 ? "not_evaluated" : "incomplete";
}

/**
 * Estado de cada fila. Sin dimensiones publicadas (informe anterior, bandera apagada o cifra oculta) todas conservan su
 * estado estático. Con ellas, solo las tres calculadas cambian; el resto sigue «Próximamente» o «Previsto».
 * La fila de accesibilidad toma `accessibility` cuando se pasa; sin él conserva el estado estático.
 */
export function resolveDimensionRowState(
  item: DimensionSummaryItem,
  dimensions: PublishedDimensions | null,
  accessibility?: AccessibilityCardState,
  transparency?: AccessibilityCardState,
): DimensionRowState {
  if (item.key === "accessibility" && accessibility !== undefined) return { kind: accessibility };
  // Peso cero: la fila dice si se midió; la cifra y su aviso están en el bloque propio.
  if (item.key === "transparency" && transparency !== undefined) return { kind: transparency };
  if (dimensions === null || item.publishedKey === undefined) return { kind: item.status };
  const published = dimensions[item.publishedKey];
  return published.status === "scored" ? { kind: "scored", score: published.score } : { kind: published.status };
}
