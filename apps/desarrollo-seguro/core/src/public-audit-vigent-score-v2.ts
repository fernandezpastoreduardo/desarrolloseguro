/**
 * Nota vigente de un informe publicado V2 (T5b de
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`, decisión D-1 y Q12).
 *
 * La V3 sustituye a la V2 en los informes nuevos cuando tiene nota (`scoreV3.score` no nulo). En los demás casos la
 * nota vigente es la V2: informes antiguos sin `scoreV3`, informes nuevos con la bandera apagada y V3 no disponible.
 * La función no recalcula nada ni inventa valores: solo elige, de los dos campos ya publicados, cuál está vigente.
 */
export type PublicAuditVigentScoreV2 =
  | { readonly source: "v3"; readonly value: number; readonly provisional: boolean }
  | { readonly source: "v2"; readonly value: number | null };

export type PublicAuditVigentScoreInputV2 = {
  readonly score: { readonly value: number | null };
  readonly scoreV3?: { readonly score: number | null; readonly provisional: boolean };
};

export function resolvePublicAuditVigentScoreV2(report: PublicAuditVigentScoreInputV2): PublicAuditVigentScoreV2 {
  const v3 = report.scoreV3;
  if (v3 !== undefined && v3.score !== null) {
    return { source: "v3", value: v3.score, provisional: v3.provisional };
  }
  return { source: "v2", value: report.score.value };
}
