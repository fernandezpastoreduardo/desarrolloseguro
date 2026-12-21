/**
 * Topes de puntuación de la regla de ausencia de aviso y de la regla A (spec `public-audit-v2-no-notice-cookies.md`,
 * sección 5, y `public-audit-v2-luna-vision.md`, sección 6). Los topes no se acumulan: el resultado es el mínimo.
 * Este módulo solo calcula topes; no integra la puntuación global (T6).
 */

export const PUBLIC_AUDIT_V2_ABSENCE_SCORE_CAP = 39;
export const PUBLIC_AUDIT_V2_TRACKING_STORAGE_SCORE_CAP = 50;

export type PublicAuditV2ScoreCapSourceV2 = "absence_without_visible_mechanism" | "tracking_storage_before_choice";

export type PublicAuditV2ScoreCapV2 = {
  source: PublicAuditV2ScoreCapSourceV2;
  value: number;
};

/** Topes aplicables: 39 solo con hallazgo de ausencia; 50 si la regla A acredita seguimiento antes de elegir. */
export function buildPublicAuditV2ScoreCapsV2(input: {
  accreditedAbsence: boolean;
  trackingStorageBeforeChoice: boolean;
}): readonly PublicAuditV2ScoreCapV2[] {
  const caps: PublicAuditV2ScoreCapV2[] = [];
  if (input.accreditedAbsence) {
    caps.push({ source: "absence_without_visible_mechanism", value: PUBLIC_AUDIT_V2_ABSENCE_SCORE_CAP });
  }
  if (input.trackingStorageBeforeChoice) {
    caps.push({ source: "tracking_storage_before_choice", value: PUBLIC_AUDIT_V2_TRACKING_STORAGE_SCORE_CAP });
  }
  return caps;
}

/** `finalScore = Math.min(calculatedScore, ...applicableCaps)`. Sin topes, la nota calculada no cambia. */
export function applyPublicAuditV2ScoreCaps(calculatedScore: number, caps: readonly PublicAuditV2ScoreCapV2[]): number {
  return Math.min(calculatedScore, ...caps.map((cap) => cap.value));
}
