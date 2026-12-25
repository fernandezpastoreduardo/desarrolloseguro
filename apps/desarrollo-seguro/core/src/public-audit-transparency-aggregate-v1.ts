import type {
  PublicAuditTransparencyCategoryGroupV1,
  PublicAuditTransparencyPartnerListV1,
} from "./public-audit-transparency-v1.js";

/**
 * Agregador puro de lo que el aviso declara por socio. Los nombres e identificadores solo sirven para deduplicar y no
 * salen de aquí. La entrada la aporta quien lea la declaración del sitio o de su CMP; nunca una lista externa.
 */
export type PublicAuditTransparencyDeclaredPartnerV1 = {
  tcfId: number | null;
  name: string;
  removed: boolean;
  /** `null`: el aviso presenta al socio sin decir qué recoge. */
  information: {
    dataCategories: number[];
    features: number[];
    specialFeatures: number[];
    purposes: number[];
    specialPurposes: number[];
  } | null;
};

export type PublicAuditTransparencyAggregateV1 = {
  list: PublicAuditTransparencyPartnerListV1 | null;
  /** Para `TR-C2`. `null` sin socios. */
  partnersWithoutPurpose: number | null;
};

/** Último identificador que nuestra tabla sabe nombrar en cada grupo (TCF Policies, apéndice A). */
export const PUBLIC_AUDIT_TRANSPARENCY_LAST_KNOWN_ID_V1: Readonly<Record<PublicAuditTransparencyCategoryGroupV1, number>> = {
  data: 11, feature: 3, special_feature: 2,
};

const GROUPS = [["data", "dataCategories"], ["feature", "features"], ["special_feature", "specialFeatures"]] as const;

export function aggregatePublicAuditTransparencyPartnersV1(
  partners: readonly PublicAuditTransparencyDeclaredPartnerV1[],
  { incomplete }: { incomplete: boolean },
): PublicAuditTransparencyAggregateV1 {
  const unique = new Map<string, PublicAuditTransparencyDeclaredPartnerV1["information"][]>();
  for (const { tcfId, name, removed, information } of partners) {
    if (removed) continue;
    const key = tcfId === null ? `name:${name}` : `tcf:${tcfId}`;
    unique.set(key, [...unique.get(key) ?? [], information]);
  }
  if (unique.size === 0) return { list: null, partnersWithoutPurpose: null };
  const declared = [...unique.values()].map((entries) => entries.filter((entry) => entry !== null));
  const categories = GROUPS.flatMap(([group, field]) => {
    const counts = new Map<number, number>();
    for (const entries of declared) {
      for (const id of new Set(entries.flatMap((entry) => entry[field]))) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return [...counts].sort(([left], [right]) => left - right).map(([id, count]) => ({ group, id, partners: count }));
  });
  return {
    list: {
      total: unique.size,
      withoutInformation: declared.filter((entries) => entries.length === 0).length,
      incomplete: incomplete || categories.some(({ group, id }) => id > PUBLIC_AUDIT_TRANSPARENCY_LAST_KNOWN_ID_V1[group]),
      categories,
    },
    partnersWithoutPurpose: declared.filter((entries) => entries.length > 0 &&
      entries.every(({ purposes, specialPurposes }) => purposes.length === 0 && specialPurposes.length === 0)).length,
  };
}
