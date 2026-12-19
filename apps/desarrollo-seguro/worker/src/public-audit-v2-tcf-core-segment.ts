import { PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID, PUBLIC_AUDIT_V2_TCF_SUPPORTED_VERSION } from "./public-audit-v2-tcf-limits.js";
import type { PublicAuditV2TcfBitReader } from "./public-audit-v2-tcf-bit-reader.js";
import {
  publicAuditV2TcfFail,
  publicAuditV2TcfOk,
  type PublicAuditV2TcfParse,
} from "./public-audit-v2-tcf-parse-result.js";
import {
  readPublicAuditV2TcfRangeEntries,
  readPublicAuditV2TcfVendorSet,
  type PublicAuditV2TcfRange,
  type PublicAuditV2TcfVendorSet,
} from "./public-audit-v2-tcf-vendor-set.js";

export type PublicAuditV2TcfRestrictionType = "not_allowed" | "require_consent" | "require_legitimate_interest" | "undefined";

const RESTRICTION_TYPES: readonly PublicAuditV2TcfRestrictionType[] = [
  "not_allowed",
  "require_consent",
  "require_legitimate_interest",
  "undefined",
];

export interface PublicAuditV2TcfPublisherRestriction {
  readonly purposeId: number;
  readonly restrictionType: PublicAuditV2TcfRestrictionType;
  readonly vendorRanges: readonly PublicAuditV2TcfRange[];
}

/** Campos del segmento núcleo de la cadena TCF 2.x, decodificados en memoria. */
export interface PublicAuditV2TcfCore {
  readonly version: number;
  /** Valor crudo del campo Created de 36 bits (tiempo de época tal como lo codifica la especificación). */
  readonly createdRaw: number;
  /** Valor crudo del campo LastUpdated de 36 bits. */
  readonly lastUpdatedRaw: number;
  readonly cmpId: number;
  readonly cmpVersion: number;
  readonly consentScreen: number;
  readonly consentLanguage: string;
  readonly vendorListVersion: number;
  readonly tcfPolicyVersion: number;
  readonly isServiceSpecific: true;
  readonly useNonStandardTexts: boolean;
  readonly specialFeatureOptins: readonly number[];
  readonly purposeConsents: readonly number[];
  readonly purposeLegitimateInterests: readonly number[];
  readonly purposeOneTreatment: boolean;
  readonly publisherCountryCode: string;
  readonly vendorConsents: PublicAuditV2TcfVendorSet;
  readonly vendorLegitimateInterests: PublicAuditV2TcfVendorSet;
  readonly publisherRestrictions: readonly PublicAuditV2TcfPublisherRestriction[];
}

/** Convierte una palabra de bits en los identificadores (desde 1) cuyo bit está a uno; el bit de mayor peso es el 1. */
export function publicAuditV2TcfWordToIds(word: number, width: number): number[] {
  const ids: number[] = [];
  for (let index = 0; index < width; index += 1) {
    if (Math.floor(word / 2 ** (width - 1 - index)) % 2 === 1) ids.push(index + 1);
  }
  return ids;
}

/** Lee el segmento núcleo completo: 16 campos de cabecera y las tres secciones de proveedores y restricciones. */
export function readPublicAuditV2TcfCore(reader: PublicAuditV2TcfBitReader): PublicAuditV2TcfParse<PublicAuditV2TcfCore> {
  const version = reader.read(6, "core.version");
  if (!version.ok) return version;
  if (version.value !== PUBLIC_AUDIT_V2_TCF_SUPPORTED_VERSION) return publicAuditV2TcfFail("unsupported_version", "core.version");

  const createdRaw = reader.read(36, "core.created");
  if (!createdRaw.ok) return createdRaw;
  const lastUpdatedRaw = reader.read(36, "core.lastUpdated");
  if (!lastUpdatedRaw.ok) return lastUpdatedRaw;
  const cmpId = reader.read(12, "core.cmpId");
  if (!cmpId.ok) return cmpId;
  const cmpVersion = reader.read(12, "core.cmpVersion");
  if (!cmpVersion.ok) return cmpVersion;
  const consentScreen = reader.read(6, "core.consentScreen");
  if (!consentScreen.ok) return consentScreen;
  const consentLanguage = reader.readLetterPair("core.consentLanguage");
  if (!consentLanguage.ok) return consentLanguage;
  const vendorListVersion = reader.read(12, "core.vendorListVersion");
  if (!vendorListVersion.ok) return vendorListVersion;
  const tcfPolicyVersion = reader.read(6, "core.tcfPolicyVersion");
  if (!tcfPolicyVersion.ok) return tcfPolicyVersion;

  const isServiceSpecific = reader.read(1, "core.isServiceSpecific");
  if (!isServiceSpecific.ok) return isServiceSpecific;
  if (isServiceSpecific.value !== 1) return publicAuditV2TcfFail("service_specific_false", "core.isServiceSpecific");

  const useNonStandardTexts = reader.readFlag("core.useNonStandardTexts");
  if (!useNonStandardTexts.ok) return useNonStandardTexts;
  const specialFeatureOptins = reader.read(12, "core.specialFeatureOptins");
  if (!specialFeatureOptins.ok) return specialFeatureOptins;
  const purposeConsents = reader.read(PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID, "core.purposeConsents");
  if (!purposeConsents.ok) return purposeConsents;
  const purposeLegitimateInterests = reader.read(PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID, "core.purposeLegitimateInterests");
  if (!purposeLegitimateInterests.ok) return purposeLegitimateInterests;
  const purposeOneTreatment = reader.readFlag("core.purposeOneTreatment");
  if (!purposeOneTreatment.ok) return purposeOneTreatment;
  const publisherCountryCode = reader.readLetterPair("core.publisherCountryCode");
  if (!publisherCountryCode.ok) return publisherCountryCode;

  const vendorConsents = readPublicAuditV2TcfVendorSet(reader, "core.vendorConsents");
  if (!vendorConsents.ok) return vendorConsents;
  const vendorLegitimateInterests = readPublicAuditV2TcfVendorSet(reader, "core.vendorLegitimateInterests");
  if (!vendorLegitimateInterests.ok) return vendorLegitimateInterests;
  const publisherRestrictions = readPublisherRestrictions(reader);
  if (!publisherRestrictions.ok) return publisherRestrictions;

  return publicAuditV2TcfOk({
    version: version.value,
    createdRaw: createdRaw.value,
    lastUpdatedRaw: lastUpdatedRaw.value,
    cmpId: cmpId.value,
    cmpVersion: cmpVersion.value,
    consentScreen: consentScreen.value,
    consentLanguage: consentLanguage.value,
    vendorListVersion: vendorListVersion.value,
    tcfPolicyVersion: tcfPolicyVersion.value,
    isServiceSpecific: true,
    useNonStandardTexts: useNonStandardTexts.value,
    specialFeatureOptins: publicAuditV2TcfWordToIds(specialFeatureOptins.value, 12),
    purposeConsents: publicAuditV2TcfWordToIds(purposeConsents.value, PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID),
    purposeLegitimateInterests: publicAuditV2TcfWordToIds(
      purposeLegitimateInterests.value,
      PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID,
    ),
    purposeOneTreatment: purposeOneTreatment.value,
    publisherCountryCode: publisherCountryCode.value,
    vendorConsents: vendorConsents.value,
    vendorLegitimateInterests: vendorLegitimateInterests.value,
    publisherRestrictions: publisherRestrictions.value,
  });
}

/** NumPubRestrictions (12 bits, obligatorio aunque sea 0) y, por cada entrada, PurposeId, RestrictionType y rangos. */
function readPublisherRestrictions(
  reader: PublicAuditV2TcfBitReader,
): PublicAuditV2TcfParse<PublicAuditV2TcfPublisherRestriction[]> {
  const count = reader.read(12, "core.publisherRestrictions.count");
  if (!count.ok) return count;

  const restrictions: PublicAuditV2TcfPublisherRestriction[] = [];
  for (let index = 0; index < count.value; index += 1) {
    const purposeId = reader.read(6, "core.publisherRestrictions.purposeId");
    if (!purposeId.ok) return purposeId;
    if (purposeId.value < 1 || purposeId.value > PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID) {
      return publicAuditV2TcfFail("invalid_value", "core.publisherRestrictions.purposeId");
    }
    const restrictionType = reader.read(2, "core.publisherRestrictions.restrictionType");
    if (!restrictionType.ok) return restrictionType;
    const vendorRanges = readPublicAuditV2TcfRangeEntries(reader, "core.publisherRestrictions.vendors");
    if (!vendorRanges.ok) return vendorRanges;
    restrictions.push({
      purposeId: purposeId.value,
      restrictionType: RESTRICTION_TYPES[restrictionType.value],
      vendorRanges: vendorRanges.value,
    });
  }
  return publicAuditV2TcfOk(restrictions);
}
