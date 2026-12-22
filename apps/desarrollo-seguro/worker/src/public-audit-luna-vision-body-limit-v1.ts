import { PublicAuditLunaVisionContractError } from "@desarrolloseguro/core";

/**
 * Tope del cuerpo JSON de una petición de carga (decisión del desarrollador 2026-12-21, spec 12.2 B): 2,5 MiB.
 * Tres JPEG de 512 KiB en bruto (1,5 MiB) ocupan unos 2,0 MiB en base64, más instrucciones y metadatos.
 */
export const PUBLIC_AUDIT_LUNA_VISION_BODY_MAX_BYTES_V1 = 2.5 * 1024 * 1024;

/** Código cerrado de error de entrada (no es un estado del modelo). */
export const PUBLIC_AUDIT_LUNA_VISION_BODY_TOO_LARGE_CODE_V1 = "luna_vision_input_body_size";

/** Rechaza un cuerpo JSON por encima del tope. Se llama antes de cualquier llamada de red. */
export function assertPublicAuditLunaVisionBodyWithinLimitV1(body: string): void {
  if (new TextEncoder().encode(body).byteLength > PUBLIC_AUDIT_LUNA_VISION_BODY_MAX_BYTES_V1) {
    throw new PublicAuditLunaVisionContractError(PUBLIC_AUDIT_LUNA_VISION_BODY_TOO_LARGE_CODE_V1);
  }
}
