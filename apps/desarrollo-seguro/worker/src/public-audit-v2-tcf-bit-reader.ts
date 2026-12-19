import {
  publicAuditV2TcfFail,
  publicAuditV2TcfOk,
  type PublicAuditV2TcfParse,
} from "./public-audit-v2-tcf-parse-result.js";

/** Cuántos valores de 6 bits corresponden a cada letra ISO (a=0..z=25). */
const LETTER_CODE_MAX = 25;

/** Relleno final máximo admitido por segmento (bits a cero): un grupo de 3 bytes, es decir, 4 caracteres base64url. */
const PUBLIC_AUDIT_V2_TCF_MAX_PADDING_BITS = 24;

/**
 * Lector secuencial de bits en orden big-endian (el primer bit es el de mayor peso). Los campos de más de 31 bits se
 * acumulan con aritmética, sin operadores de bits, para no perder precisión (p. ej. Created de 36 bits).
 */
export class PublicAuditV2TcfBitReader {
  private position = 0;

  constructor(private readonly bits: Uint8Array) {}

  get remaining(): number {
    return this.bits.length - this.position;
  }

  read(width: number, field: string): PublicAuditV2TcfParse<number> {
    if (width > this.remaining) return publicAuditV2TcfFail("truncated", field);
    let value = 0;
    for (let index = 0; index < width; index += 1) {
      value = value * 2 + this.bits[this.position];
      this.position += 1;
    }
    return publicAuditV2TcfOk(value);
  }

  readFlag(field: string): PublicAuditV2TcfParse<boolean> {
    const parsed = this.read(1, field);
    if (!parsed.ok) return parsed;
    return publicAuditV2TcfOk(parsed.value === 1);
  }

  /** Lee dos letras de 6 bits cada una (a=0..z=25) y devuelve el código de dos caracteres en minúsculas. */
  readLetterPair(field: string): PublicAuditV2TcfParse<string> {
    const first = this.read(6, field);
    if (!first.ok) return first;
    const second = this.read(6, field);
    if (!second.ok) return second;
    if (first.value > LETTER_CODE_MAX || second.value > LETTER_CODE_MAX) {
      return publicAuditV2TcfFail("invalid_value", field);
    }
    return publicAuditV2TcfOk(String.fromCharCode(97 + first.value, 97 + second.value));
  }

  /**
   * Comprueba que lo que resta del segmento es solo relleno a cero de menos de 24 bits (un grupo de 3 bytes, es decir,
   * 4 caracteres base64url). La especificación de IAB no define relleno; este límite se fija porque los tres segmentos
   * de sus ejemplos ocupan un número entero de grupos de 24 bits (el de disclosedVendors, 99 bits útiles, ocupa 120).
   */
  expectPaddingOnly(field: string): PublicAuditV2TcfParse<true> {
    if (this.remaining >= PUBLIC_AUDIT_V2_TCF_MAX_PADDING_BITS) return publicAuditV2TcfFail("trailing_data", field);
    for (let index = this.position; index < this.bits.length; index += 1) {
      if (this.bits[index] !== 0) return publicAuditV2TcfFail("trailing_data", field);
    }
    return publicAuditV2TcfOk(true);
  }
}
