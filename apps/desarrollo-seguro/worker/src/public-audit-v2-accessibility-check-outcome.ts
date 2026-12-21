/**
 * Resultado por carga de una comprobación pura de accesibilidad. Usa los tipos del contrato core: el estado y la causa
 * (`PUBLIC_AUDIT_ACCESSIBILITY_REASON_STATES_V1`) y los candidatos de la evidencia. El colector (tarea 5) lo completa
 * con los metadatos de la carga hasta formar un `PublicAuditAccessibilityLoadResultV1`.
 */
import {
  PUBLIC_AUDIT_ACCESSIBILITY_COUNT_KEYS_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_REASON_STATES_V1,
  type PublicAuditAccessibilityReasonCodeV1,
} from "@desarrolloseguro/core/public-audit-accessibility-limits-v1";
import type { PublicAuditAccessibilityCandidateV1 } from "@desarrolloseguro/core/public-audit-accessibility-load-v1";
import type {
  PublicAuditAccessibilityCheckCodeV1,
  PublicAuditAccessibilityImageVariantV1,
  PublicAuditAccessibilityLoadStateV1,
} from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";

/** Orden por unidades de código UTF-16, el mismo que usa `.sort()` sin comparador para cadenas. */
const compareByCodeUnit = (a: string, b: string): number => Number(a > b) - Number(a < b);

export type PublicAuditAccessibilityCheckOutcomeV1 = {
  state: PublicAuditAccessibilityLoadStateV1;
  reasonCode: PublicAuditAccessibilityReasonCodeV1 | null;
  /** Solo en `evaluated_issue`: al menos un candidato, muestra acotada. */
  candidates: PublicAuditAccessibilityCandidateV1[];
  /** Solo en `evaluated_issue` de las comprobaciones con recuento: recuento completo por clave del contrato. */
  counts: Record<string, number> | null;
  /** Solo en la comprobación de imágenes: variante con la que se evaluó. */
  variant: PublicAuditAccessibilityImageVariantV1 | null;
};

export function evaluatedPassOutcome(variant: PublicAuditAccessibilityImageVariantV1 | null = null): PublicAuditAccessibilityCheckOutcomeV1 {
  return { state: "evaluated_pass", reasonCode: null, candidates: [], counts: null, variant };
}

/**
 * Incidencia evaluada en esta carga. Exige candidatos: una incidencia sin elementos no puede describirse y el contrato
 * core la rechaza. `counts` debe tener exactamente las claves que fija el contrato para la comprobación.
 */
export function evaluatedIssueOutcome(
  code: PublicAuditAccessibilityCheckCodeV1,
  candidates: PublicAuditAccessibilityCandidateV1[],
  counts: Record<string, number> | null,
  variant: PublicAuditAccessibilityImageVariantV1 | null = null,
): PublicAuditAccessibilityCheckOutcomeV1 {
  if (candidates.length === 0) {
    throw new Error(`accessibility_issue_without_candidates:${code}`);
  }
  const expectedKeys = PUBLIC_AUDIT_ACCESSIBILITY_COUNT_KEYS_V1[code];
  if (expectedKeys.length === 0) {
    if (counts !== null) throw new Error(`accessibility_unexpected_counts:${code}`);
  } else if (
    counts === null ||
    Object.keys(counts).sort(compareByCodeUnit).join(",") !== [...expectedKeys].sort(compareByCodeUnit).join(",")
  ) {
    throw new Error(`accessibility_counts_keys_mismatch:${code}`);
  }
  return { state: "evaluated_issue", reasonCode: null, candidates, counts, variant };
}

/**
 * Carga no evaluable o con error. El estado sale de la causa según el contrato: nunca es `evaluated_pass`.
 */
export function blockedOutcome(
  reasonCode: PublicAuditAccessibilityReasonCodeV1,
  variant: PublicAuditAccessibilityImageVariantV1 | null = null,
): PublicAuditAccessibilityCheckOutcomeV1 {
  return {
    state: PUBLIC_AUDIT_ACCESSIBILITY_REASON_STATES_V1[reasonCode],
    reasonCode,
    candidates: [],
    counts: null,
    variant,
  };
}
