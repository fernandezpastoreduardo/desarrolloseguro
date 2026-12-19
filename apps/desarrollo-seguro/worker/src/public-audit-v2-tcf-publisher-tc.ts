import { PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID } from "./public-audit-v2-tcf-limits.js";
import type { PublicAuditV2TcfBitReader } from "./public-audit-v2-tcf-bit-reader.js";
import { publicAuditV2TcfOk, type PublicAuditV2TcfParse } from "./public-audit-v2-tcf-parse-result.js";
import { publicAuditV2TcfWordToIds } from "./public-audit-v2-tcf-core-segment.js";

/** Segmento opcional PublisherTC (tipo 3), tras el tipo de 3 bits ya consumido. */
export interface PublicAuditV2TcfPublisherTc {
  readonly pubPurposesConsents: readonly number[];
  readonly pubPurposesLegitimateInterests: readonly number[];
  readonly numCustomPurposes: number;
  readonly customPurposesConsents: readonly number[];
  readonly customPurposesLegitimateInterests: readonly number[];
}

export function readPublicAuditV2TcfPublisherTc(
  reader: PublicAuditV2TcfBitReader,
): PublicAuditV2TcfParse<PublicAuditV2TcfPublisherTc> {
  const pubConsents = reader.read(PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID, "publisherTc.pubPurposesConsent");
  if (!pubConsents.ok) return pubConsents;
  const pubLegitimateInterests = reader.read(
    PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID,
    "publisherTc.pubPurposesLegitimateInterests",
  );
  if (!pubLegitimateInterests.ok) return pubLegitimateInterests;
  const numCustomPurposes = reader.read(6, "publisherTc.numCustomPurposes");
  if (!numCustomPurposes.ok) return numCustomPurposes;

  const customConsents: number[] = [];
  for (let index = 1; index <= numCustomPurposes.value; index += 1) {
    const bit = reader.read(1, "publisherTc.customPurposesConsents");
    if (!bit.ok) return bit;
    if (bit.value === 1) customConsents.push(index);
  }
  const customLegitimateInterests: number[] = [];
  for (let index = 1; index <= numCustomPurposes.value; index += 1) {
    const bit = reader.read(1, "publisherTc.customPurposesLegitimateInterests");
    if (!bit.ok) return bit;
    if (bit.value === 1) customLegitimateInterests.push(index);
  }

  return publicAuditV2TcfOk({
    pubPurposesConsents: publicAuditV2TcfWordToIds(pubConsents.value, PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID),
    pubPurposesLegitimateInterests: publicAuditV2TcfWordToIds(
      pubLegitimateInterests.value,
      PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID,
    ),
    numCustomPurposes: numCustomPurposes.value,
    customPurposesConsents: customConsents,
    customPurposesLegitimateInterests: customLegitimateInterests,
  });
}
