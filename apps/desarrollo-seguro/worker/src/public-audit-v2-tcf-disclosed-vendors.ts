import type { PublicAuditV2TcfBitReader } from "./public-audit-v2-tcf-bit-reader.js";
import type { PublicAuditV2TcfParse } from "./public-audit-v2-tcf-parse-result.js";
import { readPublicAuditV2TcfVendorSet, type PublicAuditV2TcfVendorSet } from "./public-audit-v2-tcf-vendor-set.js";

/**
 * Segmento disclosedVendors (tipo 1, tras el tipo de 3 bits ya consumido). Es obligatorio en TCF 2.3: una cadena sin
 * él se rechaza en el decodificador principal.
 */
export function readPublicAuditV2TcfDisclosedVendors(
  reader: PublicAuditV2TcfBitReader,
): PublicAuditV2TcfParse<PublicAuditV2TcfVendorSet> {
  return readPublicAuditV2TcfVendorSet(reader, "disclosedVendors");
}
