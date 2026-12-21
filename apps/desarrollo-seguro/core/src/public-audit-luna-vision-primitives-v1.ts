/**
 * Utilidades comunes de los parsers de Luna visual. Los errores llevan solo un código cerrado y seguro: nunca el valor
 * recibido, cuerpos de proveedor ni datos de página (norma 23).
 */

export class PublicAuditLunaVisionContractError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = "PublicAuditLunaVisionContractError";
    this.code = code;
  }
}

export function lunaVisionInvalid(code: string): never {
  throw new PublicAuditLunaVisionContractError(code);
}

export function isLunaVisionOneOf<const T extends readonly string[]>(input: unknown, allowed: T): input is T[number] {
  return typeof input === "string" && (allowed as readonly string[]).includes(input);
}

/** SHA-256 en hexadecimal minúsculas (64 caracteres). */
const SHA256_HEX = /^[0-9a-f]{64}$/u;

export function isLunaVisionSha256Hex(input: unknown): input is string {
  return typeof input === "string" && SHA256_HEX.test(input);
}
