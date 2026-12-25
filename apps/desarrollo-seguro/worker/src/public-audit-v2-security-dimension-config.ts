import { resolveSecurityDimensionFlagV1 } from "@desarrolloseguro/core/public-audit-security-dimension-v1";

/**
 * Bandera `DS_PUBLIC_AUDIT_V2_SECURITY_DIMENSION_ENABLED`. Apagada por defecto: el informe no lleva
 * `securityDimension`. Cualquier valor no reconocido aborta el arranque antes de abrir recursos.
 */
export function resolvePublicAuditV2SecurityDimensionEnabled(environment: NodeJS.ProcessEnv): boolean {
  try {
    return resolveSecurityDimensionFlagV1(environment.DS_PUBLIC_AUDIT_V2_SECURITY_DIMENSION_ENABLED);
  } catch (error) {
    throw new Error("public_audit_v2_security_dimension_flag_invalid", { cause: error });
  }
}
