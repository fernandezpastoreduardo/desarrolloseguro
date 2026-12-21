/**
 * Versión de los criterios del reconocimiento visual (spec «Contrato de entrada», Q8 y P6). La valida el desarrollador:
 * `v1` es el valor inicial de este contrato y debe confirmarse antes de su uso en producción.
 */

export const PUBLIC_AUDIT_LUNA_VISION_CRITERIA_VERSION_V1 = "v1" as const;

const CRITERIA_VERSION = /^v[1-9][0-9]*$/u;

export function isPublicAuditLunaVisionCriteriaVersion(input: unknown): input is string {
  return typeof input === "string" && CRITERIA_VERSION.test(input);
}
