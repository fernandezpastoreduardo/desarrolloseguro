/**
 * Tabla cerrada y versionada grupo → dimensión de la nota V3 (T5c de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-scoring-dimensions.md, «Tabla cerrada grupo → dimensión»,
 * aprobada por el desarrollador el 2026-12-22 para el MVP).
 *
 * La clave es el `causalRuleRef` del grupo de hechos. Cada regla del catálogo de Core tiene exactamente una entrada.
 * Un grupo cuya regla no esté en la tabla se rechaza: no hay valor por defecto.
 */
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import type { DimensionKey } from "./public-audit-rubric-v3-score.js";

export const PUBLIC_AUDIT_DIMENSION_TABLE_VERSION_V1 = "public-audit-dimension-table-v1" as const;

/**
 * Destino de un grupo:
 * - una dimensión de la nota (`privacy` o `legal`), que lo penaliza;
 * - `candidate`: candidato, no penaliza;
 * - `outside_initial`: fuera de las dimensiones iniciales (decisión 8); no penaliza en el MVP.
 */
export type PublicAuditDimensionAssignmentV3 = DimensionKey | "candidate" | "outside_initial";

export const PUBLIC_AUDIT_DIMENSION_TABLE_V1 = Object.freeze({
  tracker_storage_before_choice_v1: "legal",
  tracker_storage_after_reject_v1: "legal",
  // T5: entrada exigida por el catálogo. La no duplicación de penalización con la regla A (R7) la resuelve T6.
  no_notice_unexempt_cookies_before_choice_v1: "legal",
  tracker_identifier_before_choice_v1: "privacy",
  tracker_identifier_after_reject_v1: "privacy",
  tracker_identifier_accredited_after_reject_v1: "privacy",
  tracker_request_after_reject_v1: "privacy",
  tracker_identifier_candidate_before_choice_v1: "candidate",
  tls_certificate_failure_v1: "outside_initial",
  tls_obsolete_protocols_v1: "outside_initial",
  https_redirect_missing_v1: "outside_initial",
  security_header_absent_v1: "outside_initial",
  http_server_error_v1: "outside_initial",
  dns_no_public_address_v1: "outside_initial",
  requested_url_unavailable_404_v1: "outside_initial",
} satisfies Record<string, PublicAuditDimensionAssignmentV3>);

/** Devuelve el destino del grupo. Lanza error si la regla no está en la tabla (sin valor por defecto). */
export function dimensionAssignmentOfCausalRuleV3(causalRuleRef: string): PublicAuditDimensionAssignmentV3 {
  if (!Object.hasOwn(PUBLIC_AUDIT_DIMENSION_TABLE_V1, causalRuleRef)) {
    throw new Error("public_audit_dimension_table_unknown_rule");
  }
  return PUBLIC_AUDIT_DIMENSION_TABLE_V1[causalRuleRef as keyof typeof PUBLIC_AUDIT_DIMENSION_TABLE_V1];
}

/** Comprueba que la tabla cubre el catálogo de reglas causales exactamente (ni más ni menos). */
export function assertDimensionTableCoversCausalRulesV3(causalRuleRefs: readonly string[] = PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1): void {
  const tableRefs = Object.keys(PUBLIC_AUDIT_DIMENSION_TABLE_V1);
  const catalog = new Set(causalRuleRefs);
  if (tableRefs.length !== catalog.size || tableRefs.some((ref) => !catalog.has(ref))) {
    throw new Error("public_audit_dimension_table_mismatch");
  }
}
