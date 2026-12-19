import { PublicAuditV2TcfBitReader } from "./public-audit-v2-tcf-bit-reader.js";
import { publicAuditV2TcfSegmentToBits } from "./public-audit-v2-tcf-base64url.js";
import { readPublicAuditV2TcfCore, type PublicAuditV2TcfCore } from "./public-audit-v2-tcf-core-segment.js";
import { readPublicAuditV2TcfDisclosedVendors } from "./public-audit-v2-tcf-disclosed-vendors.js";
import {
  PUBLIC_AUDIT_V2_TCF_MAX_SEGMENTS,
  PUBLIC_AUDIT_V2_TCF_MAX_STRING_LENGTH,
} from "./public-audit-v2-tcf-limits.js";
import {
  findPublicAuditV2TcfRestrictedLegitimateInterests,
  type PublicAuditV2TcfIncoherence,
} from "./public-audit-v2-tcf-purpose-rules.js";
import {
  publicAuditV2TcfFail,
  publicAuditV2TcfOk,
  type PublicAuditV2TcfFailure,
  type PublicAuditV2TcfParse,
} from "./public-audit-v2-tcf-parse-result.js";
import { readPublicAuditV2TcfPublisherTc, type PublicAuditV2TcfPublisherTc } from "./public-audit-v2-tcf-publisher-tc.js";
import type { PublicAuditV2TcfVendorSet } from "./public-audit-v2-tcf-vendor-set.js";

const SEGMENT_TYPE_DISCLOSED_VENDORS = 1;
const SEGMENT_TYPE_PUBLISHER_TC = 3;
const SEGMENT_TYPE_BITS = 3;

export interface PublicAuditV2TcfDecoded {
  readonly status: "decoded";
  readonly core: PublicAuditV2TcfCore;
  readonly disclosedVendors: PublicAuditV2TcfVendorSet;
  readonly publisherTc: PublicAuditV2TcfPublisherTc | null;
  /** Incoherencias de formato (no errores de lectura), p. ej. interés legítimo en finalidades 3 a 6. */
  readonly incoherences: readonly PublicAuditV2TcfIncoherence[];
}

export type PublicAuditV2TcfDecodeResult = PublicAuditV2TcfDecoded | PublicAuditV2TcfFailure;

/**
 * Decodifica en memoria una cadena TCF 2.3 (segmentos separados por «.»). El resultado no contiene la cadena original
 * (TJUE C-604/22). Cualquier entrada inválida, truncada o fuera de límites produce «not_evaluable» con su motivo y
 * campo; nunca lanza excepciones ni rellena valores por defecto.
 */
export function decodePublicAuditV2TcfString(tcString: unknown): PublicAuditV2TcfDecodeResult {
  if (typeof tcString !== "string") return publicAuditV2TcfFail("not_a_string", "tcString").failure;
  if (tcString.length > PUBLIC_AUDIT_V2_TCF_MAX_STRING_LENGTH) return publicAuditV2TcfFail("too_long", "tcString").failure;

  const segments = tcString.split(".");
  if (segments.length > PUBLIC_AUDIT_V2_TCF_MAX_SEGMENTS) {
    return publicAuditV2TcfFail("too_many_segments", "tcString").failure;
  }

  const decoded = decodeSegments(segments);
  if (!decoded.ok) return decoded.failure;
  return decoded.value;
}

function decodeSegments(segments: readonly string[]): PublicAuditV2TcfParse<PublicAuditV2TcfDecoded> {
  const coreBits = publicAuditV2TcfSegmentToBits(segments[0], "core");
  if (!coreBits.ok) return coreBits;
  const coreReader = new PublicAuditV2TcfBitReader(coreBits.value);
  const core = readPublicAuditV2TcfCore(coreReader);
  if (!core.ok) return core;
  const corePadding = coreReader.expectPaddingOnly("core");
  if (!corePadding.ok) return corePadding;

  let disclosedVendors: PublicAuditV2TcfVendorSet | null = null;
  let publisherTc: PublicAuditV2TcfPublisherTc | null = null;

  for (let index = 1; index < segments.length; index += 1) {
    const field = `segment${index}`;
    const bits = publicAuditV2TcfSegmentToBits(segments[index], field);
    if (!bits.ok) return bits;
    const reader = new PublicAuditV2TcfBitReader(bits.value);
    const segmentType = reader.read(SEGMENT_TYPE_BITS, `${field}.type`);
    if (!segmentType.ok) return segmentType;

    if (segmentType.value === SEGMENT_TYPE_DISCLOSED_VENDORS) {
      if (disclosedVendors !== null) return publicAuditV2TcfFail("duplicate_segment", field);
      const parsed = readPublicAuditV2TcfDisclosedVendors(reader);
      if (!parsed.ok) return parsed;
      disclosedVendors = parsed.value;
    } else if (segmentType.value === SEGMENT_TYPE_PUBLISHER_TC) {
      if (publisherTc !== null) return publicAuditV2TcfFail("duplicate_segment", field);
      const parsed = readPublicAuditV2TcfPublisherTc(reader);
      if (!parsed.ok) return parsed;
      publisherTc = parsed.value;
    } else {
      // Incluye el tipo 2 (allowedVendors), que la especificación consultada no define: no se adivina su formato.
      return publicAuditV2TcfFail("unknown_segment_type", field);
    }

    const padding = reader.expectPaddingOnly(field);
    if (!padding.ok) return padding;
  }

  if (disclosedVendors === null) return publicAuditV2TcfFail("missing_disclosed_vendors", "disclosedVendors");

  const incoherences = [
    ...findPublicAuditV2TcfRestrictedLegitimateInterests("core", core.value.purposeLegitimateInterests),
    ...findPublicAuditV2TcfRestrictedLegitimateInterests(
      "publisherTc",
      publisherTc?.pubPurposesLegitimateInterests ?? [],
    ),
  ];

  return publicAuditV2TcfOk({
    status: "decoded",
    core: core.value,
    disclosedVendors,
    publisherTc,
    incoherences,
  });
}
