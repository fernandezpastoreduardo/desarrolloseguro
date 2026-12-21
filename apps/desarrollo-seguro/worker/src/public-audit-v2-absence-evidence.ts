/**
 * Condiciones de evidencia de la ausencia de aviso (spec `public-audit-v2-no-notice-cookies.md`, sección 3, E1 a E7, y
 * conjunto N de `public-audit-v2-luna-vision.md`, sección 6). E8 no entra aquí: lo aporta el análisis visual.
 * Los hechos llegan ya medidos por el auditor; este módulo solo los valida y los cuenta. No infiere ninguno.
 */

export const PUBLIC_AUDIT_V2_ABSENCE_CONDITION_CODES = ["E1", "E2", "E5", "E6", "E7"] as const;
export type PublicAuditV2AbsenceConditionCode = (typeof PUBLIC_AUDIT_V2_ABSENCE_CONDITION_CODES)[number];

export type PublicAuditV2AbsenceEvidenceFactsV2 = {
  /** E1: navegador nuevo, sin estado de consentimiento previo y observación pasiva. */
  cleanProfile: boolean;
  /** E2: ventana completa tras `load` y sin topes truncados. */
  completeObservation: boolean;
  /** E5: las dos cargas concuerdan en E3 y E4. */
  loadsConcordant: boolean;
  /** E6: ubicación de observación declarada en el informe. */
  declaredLocation: boolean;
  /** E7: evidencia publicable sin datos del usuario. */
  publishableEvidence: boolean;
  /** Recuento de cookies o claves no exentas instaladas antes de elegir (E4). Entero no negativo. */
  nonExemptCookiesBeforeChoice: number;
};

export type PublicAuditV2AbsenceEvidenceResultV2 = {
  /** E4: hay al menos una cookie o clave no exenta instalada antes de elegir. */
  nonExemptInstallation: boolean;
  /** Condiciones distintas de E4 que no se cumplen (E1, E2, E5, E6, E7). Vacío si todas se cumplen. */
  unmetConditions: readonly PublicAuditV2AbsenceConditionCode[];
};

export class PublicAuditV2AbsenceEvidenceError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = "PublicAuditV2AbsenceEvidenceError";
    this.code = code;
  }
}

const BOOLEAN_FACT_CODES = {
  cleanProfile: "E1",
  completeObservation: "E2",
  loadsConcordant: "E5",
  declaredLocation: "E6",
  publishableEvidence: "E7",
} as const satisfies Record<Exclude<keyof PublicAuditV2AbsenceEvidenceFactsV2, "nonExemptCookiesBeforeChoice">, PublicAuditV2AbsenceConditionCode>;

/** Valida los hechos y evalúa E1, E2, E5, E6, E7 (no cumplidos) y E4 (recuento). Lanza ante entradas no válidas. */
export function evaluatePublicAuditV2AbsenceEvidence(
  facts: PublicAuditV2AbsenceEvidenceFactsV2,
): PublicAuditV2AbsenceEvidenceResultV2 {
  for (const field of Object.keys(BOOLEAN_FACT_CODES) as (keyof typeof BOOLEAN_FACT_CODES)[]) {
    if (typeof facts[field] !== "boolean") throw new PublicAuditV2AbsenceEvidenceError(`absence_fact_${field}`);
  }
  const count = facts.nonExemptCookiesBeforeChoice;
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new PublicAuditV2AbsenceEvidenceError("absence_fact_non_exempt_cookie_count");
  }

  const unmetConditions = (Object.keys(BOOLEAN_FACT_CODES) as (keyof typeof BOOLEAN_FACT_CODES)[])
    .filter((field) => !facts[field])
    .map((field) => BOOLEAN_FACT_CODES[field]);

  return { nonExemptInstallation: count > 0, unmetConditions };
}
