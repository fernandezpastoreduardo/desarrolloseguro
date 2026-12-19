import {
  publicAuditV2TcfFail,
  publicAuditV2TcfOk,
  type PublicAuditV2TcfParse,
} from "./public-audit-v2-tcf-parse-result.js";

/**
 * Alfabeto base64url (RFC 4648, sección 5). La especificación de IAB solo dice «URL-safe base64»: no fija relleno, así
 * que el relleno «=» y cualquier otro carácter se rechazan (fail-closed).
 */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const VALUE_BY_CHARACTER = new Map<string, number>(Array.from(ALPHABET, (character, value) => [character, value]));

/** Convierte un segmento base64url en su secuencia de bits (6 por carácter, de mayor a menor peso). */
export function publicAuditV2TcfSegmentToBits(segment: string, field: string): PublicAuditV2TcfParse<Uint8Array> {
  if (segment.length === 0) return publicAuditV2TcfFail("empty_segment", field);
  const bits = new Uint8Array(segment.length * 6);
  for (let position = 0; position < segment.length; position += 1) {
    const value = VALUE_BY_CHARACTER.get(segment.charAt(position));
    if (value === undefined) return publicAuditV2TcfFail("invalid_characters", field);
    for (let bit = 0; bit < 6; bit += 1) {
      bits[position * 6 + bit] = (value >> (5 - bit)) & 1;
    }
  }
  return publicAuditV2TcfOk(bits);
}
