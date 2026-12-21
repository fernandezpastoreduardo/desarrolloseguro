import type { PublicAuditLunaVisionFailureCodeV1 } from "@desarrolloseguro/core";

/**
 * Fallo de una llamada clasificado con un código cerrado de LV1. Lleva solo el código: nunca el cuerpo del proveedor,
 * la clave ni datos de la página (norma 23).
 */
export class PublicAuditLunaVisionCallFailureV1 extends Error {
  readonly failureCode: PublicAuditLunaVisionFailureCodeV1;

  constructor(failureCode: PublicAuditLunaVisionFailureCodeV1) {
    super(`public_audit_luna_vision_${failureCode}`);
    this.name = "PublicAuditLunaVisionCallFailureV1";
    this.failureCode = failureCode;
  }
}
