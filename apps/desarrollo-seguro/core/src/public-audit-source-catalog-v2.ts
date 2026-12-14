import type {
  PublicAuditSourceRegistryV1,
  PublicAuditSourceV1,
} from "./public-audit-source-registry-v1.js";
import { PUBLIC_AUDIT_SOURCES_V1 } from "./public-audit-source-catalog-v1.js";

type PublicAuditSourceCatalogV2 = Omit<Readonly<PublicAuditSourceRegistryV1>, "sources"> & {
  readonly sources: readonly Readonly<PublicAuditSourceV1>[];
};

const retrievedAt = "2026-12-09T16:02:15.000Z";

const additions = [
  {
    sourceRef: "es-lssi",
    version: "es-lssi-v1",
    kind: "legal_primary",
    issuer: "Boletín Oficial del Estado",
    title: "Ley 34/2002 (texto consolidado)",
    url: "https://www.boe.es/eli/es/l/2002/07/11/34/con",
    jurisdiction: "ES",
    language: "es",
    revision: "Consolidated text; last update published 2025-01-23; informational consolidation",
    license: "not-stated-by-publisher",
    retrievedAt,
    reviewedAt: retrievedAt,
  },
  {
    sourceRef: "aepd-cookie-guide-may-2024",
    version: "aepd-cookie-guide-may-2024-v1",
    kind: "regulator_guidance",
    issuer: "Agencia Española de Protección de Datos",
    title: "Guía sobre el uso de las cookies",
    url: "https://www.aepd.es/guias/guia-cookies.pdf",
    jurisdiction: "ES",
    language: "es",
    revision: "Guide updated May 2024",
    license: "not-stated-by-publisher",
    retrievedAt,
    reviewedAt: retrievedAt,
  },
] satisfies PublicAuditSourceV1[];

export const PUBLIC_AUDIT_SOURCES_V2: PublicAuditSourceCatalogV2 = Object.freeze({
  policyVersion: "public-audit-source-registry-v1",
  sources: Object.freeze([
    ...PUBLIC_AUDIT_SOURCES_V1.sources.map((source) => Object.freeze({ ...source })),
    ...additions.map((source) => Object.freeze(source)),
  ]),
});
