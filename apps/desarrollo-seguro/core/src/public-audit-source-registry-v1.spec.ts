import { describe, expect, it } from "vitest";
import {
  parsePublicAuditSourceRegistryV1,
  resolvePublicAuditSourcesV1,
} from "./public-audit-source-registry-v1.js";

const registry = {
  policyVersion: "public-audit-source-registry-v1",
  sources: [
    {
      sourceRef: "eu-gdpr",
      version: "eu-gdpr-v1",
      kind: "legal_primary",
      issuer: "Unión Europea",
      title: "Reglamento (UE) 2016/679",
      url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
      jurisdiction: "EU",
      language: "es",
      revision: "2016-679",
      license: "official-publication",
      retrievedAt: "2026-12-09T10:00:00.000Z",
      reviewedAt: "2026-12-09T11:00:00.000Z",
    },
    {
      sourceRef: "regulator-guidance",
      version: "regulator-guidance-v2",
      kind: "regulator_guidance",
      issuer: "AEPD",
      title: "Guía sobre cookies",
      url: "https://www.aepd.es/guias/guia-cookies.pdf",
      jurisdiction: "ES",
      language: "es-ES",
      revision: "2024-01",
      license: "public-guidance",
      retrievedAt: "2026-12-09T10:00:00.000Z",
      reviewedAt: "2026-12-09T11:00:00.000Z",
    },
    {
      sourceRef: "technical-standard",
      version: "technical-standard-v1",
      kind: "technical_standard",
      issuer: "Example Standards Body",
      title: "HTTP Semantics",
      url: "https://standards.example.org/http",
      jurisdiction: "GLOBAL",
      language: "en",
      revision: "RFC 9110",
      license: "open-standard",
      retrievedAt: "2026-12-09T10:00:00.000Z",
      reviewedAt: "2026-12-09T11:00:00.000Z",
    },
  ],
};

describe("public audit source registry v1", () => {
  it("parses reviewed provenance metadata without storing source content", () => {
    const parsed = parsePublicAuditSourceRegistryV1(registry);
    expect(parsed.sources).toHaveLength(3);
    expect(parsed.sources[0]).toMatchObject({
      sourceRef: "eu-gdpr",
      version: "eu-gdpr-v1",
      kind: "legal_primary",
      jurisdiction: "EU",
    });
  });

  it("resolves only exact, unique source references while preserving order", () => {
    const parsed = parsePublicAuditSourceRegistryV1(registry);
    expect(resolvePublicAuditSourcesV1([
      { sourceRef: "technical-standard", version: "technical-standard-v1" },
      { sourceRef: "eu-gdpr", version: "eu-gdpr-v1" },
    ], parsed).map(({ sourceRef }) => sourceRef)).toEqual(["technical-standard", "eu-gdpr"]);
    expect(() => resolvePublicAuditSourcesV1([
      { sourceRef: "eu-gdpr", version: "eu-gdpr-v2" },
    ], parsed)).toThrow("public_audit_source_reference_invalid");
    expect(() => resolvePublicAuditSourcesV1([
      { sourceRef: "missing-source", version: "missing-source-v1" },
    ], parsed)).toThrow("public_audit_source_reference_invalid");
    expect(() => resolvePublicAuditSourcesV1([
      { sourceRef: "eu-gdpr", version: "eu-gdpr-v1" },
      { sourceRef: "eu-gdpr", version: "eu-gdpr-v1" },
    ], parsed)).toThrow("public_audit_source_reference_invalid");
  });

  it("keeps multiple immutable versions of one source resolvable", () => {
    const first = registry.sources[0];
    const second = { ...first, version: "eu-gdpr-v2", revision: "2016-679-amended" };
    const parsed = parsePublicAuditSourceRegistryV1({ ...registry, sources: [first, second] });
    expect(resolvePublicAuditSourcesV1([{ sourceRef: "eu-gdpr", version: "eu-gdpr-v1" }], parsed)[0]?.revision)
      .toBe("2016-679");
    expect(resolvePublicAuditSourcesV1([{ sourceRef: "eu-gdpr", version: "eu-gdpr-v2" }], parsed)[0]?.revision)
      .toBe("2016-679-amended");
  });

  it("rejects URLs and metadata that are unsafe, unreviewed, unknown, or contain content", () => {
    const source = registry.sources[0];
    const invalid = [
      { ...source, url: "http://eur-lex.europa.eu/law" },
      { ...source, url: "https://user:pass@eur-lex.europa.eu/law" },
      { ...source, url: "https://eur-lex.europa.eu:8443/law" },
      { ...source, url: "https://eur-lex.europa.eu/law?token=secret" },
      { ...source, url: "https://eur-lex.europa.eu/law#section" },
      { ...source, jurisdiction: "NOT_A_CODE" },
      { ...source, language: "not a language" },
      { ...source, title: "title\nwith control" },
      { ...source, kind: "unknown_source" },
      { ...source, reviewedAt: "2026-12-09T09:00:00.000Z" },
      { ...source, excerpt: "captured page body" },
    ];
    for (const entry of invalid) {
      expect(() => parsePublicAuditSourceRegistryV1({ ...registry, sources: [entry] }))
        .toThrow("public_audit_source_registry_invalid");
    }
  });

  it("rejects duplicate source versions and unknown registry fields", () => {
    expect(() => parsePublicAuditSourceRegistryV1({
      ...registry,
      sources: [registry.sources[0], registry.sources[0]],
    })).toThrow("public_audit_source_registry_invalid");
    expect(() => parsePublicAuditSourceRegistryV1({ ...registry, pageBody: "private" }))
      .toThrow("public_audit_source_registry_invalid");
  });
});
