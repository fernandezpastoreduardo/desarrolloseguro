import type {
  PublicAuditSourceRegistryV1,
  PublicAuditSourceV1,
} from "./public-audit-source-registry-v1.js";

type PublicAuditSourceCatalogV1 = Omit<Readonly<PublicAuditSourceRegistryV1>, "sources"> & {
  readonly sources: readonly Readonly<PublicAuditSourceV1>[];
};

const registry = {
  policyVersion: "public-audit-source-registry-v1",
  sources: [
    {
      sourceRef: "eu-gdpr",
      version: "eu-gdpr-v1",
      kind: "legal_primary",
      issuer: "Unión Europea",
      title: "Reglamento (UE) 2016/679 (RGPD)",
      url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
      jurisdiction: "EU",
      language: "es",
      revision: "OJ L 119, 4 May 2016",
      license: "not-stated-by-publisher",
      retrievedAt: "2026-12-09T14:53:29.000Z",
      reviewedAt: "2026-12-09T14:53:29.000Z",
    },
    {
      sourceRef: "es-lopdgdd",
      version: "es-lopdgdd-v1",
      kind: "legal_primary",
      issuer: "Boletín Oficial del Estado",
      title: "Ley Orgánica 3/2018 (texto consolidado)",
      url: "https://www.boe.es/eli/es/lo/2018/12/05/3/con",
      jurisdiction: "ES",
      language: "es",
      revision: "Consolidated text; informational consolidation",
      license: "not-stated-by-publisher",
      retrievedAt: "2026-12-09T14:53:29.000Z",
      reviewedAt: "2026-12-09T14:53:29.000Z",
    },
    {
      sourceRef: "aepd-pa-00027-2024",
      version: "aepd-pa-00027-2024-v1",
      kind: "legal_primary",
      issuer: "Agencia Española de Protección de Datos",
      title: "Resolución PA-00027-2024",
      url: "https://www.aepd.es/documento/pa-00027-2024.pdf",
      jurisdiction: "ES",
      language: "es",
      revision: "PA-00027-2024",
      license: "not-stated-by-publisher",
      retrievedAt: "2026-12-09T14:53:29.000Z",
      reviewedAt: "2026-12-09T14:53:29.000Z",
    },
  ],
} satisfies PublicAuditSourceRegistryV1;

export const PUBLIC_AUDIT_SOURCES_V1: PublicAuditSourceCatalogV1 = Object.freeze({
  ...registry,
  sources: Object.freeze(registry.sources.map((source) => Object.freeze(source))),
});
