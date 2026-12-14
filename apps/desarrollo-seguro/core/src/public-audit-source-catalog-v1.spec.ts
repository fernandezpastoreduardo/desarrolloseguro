import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V1 } from "./public-audit-source-catalog-v1.js";
import { parsePublicAuditSourceRegistryV1 } from "./public-audit-source-registry-v1.js";

describe("public audit source catalog v1", () => {
  it("publishes the three reviewed official references through the registry contract", () => {
    const registry = parsePublicAuditSourceRegistryV1(PUBLIC_AUDIT_SOURCES_V1);

    expect(registry.sources.map(({ sourceRef, version }) => ({ sourceRef, version }))).toEqual([
      { sourceRef: "eu-gdpr", version: "eu-gdpr-v1" },
      { sourceRef: "es-lopdgdd", version: "es-lopdgdd-v1" },
      { sourceRef: "aepd-pa-00027-2024", version: "aepd-pa-00027-2024-v1" },
    ]);
    for (const source of registry.sources) {
      expect(new URL(source.url).href).toBe(source.url);
      expect(source.retrievedAt).toBe("2026-12-09T14:53:29.000Z");
      expect(source.reviewedAt).toBe(source.retrievedAt);
    }
    expect(registry.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({
        sourceRef: "eu-gdpr",
        kind: "legal_primary",
        url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
        jurisdiction: "EU",
        language: "es",
        license: "not-stated-by-publisher",
        revision: "OJ L 119, 4 May 2016",
      }),
      expect.objectContaining({
        sourceRef: "es-lopdgdd",
        kind: "legal_primary",
        url: "https://www.boe.es/eli/es/lo/2018/12/05/3/con",
        jurisdiction: "ES",
        language: "es",
        license: "not-stated-by-publisher",
        revision: "Consolidated text; informational consolidation",
      }),
      expect.objectContaining({
        sourceRef: "aepd-pa-00027-2024",
        kind: "legal_primary",
        url: "https://www.aepd.es/documento/pa-00027-2024.pdf",
        jurisdiction: "ES",
        language: "es",
        license: "not-stated-by-publisher",
        revision: "PA-00027-2024",
      }),
    ]));
  });

  it("keeps this source snapshot separate from rule interpretation and captured documents", () => {
    expect(Object.isFrozen(PUBLIC_AUDIT_SOURCES_V1)).toBe(true);
    expect(Object.isFrozen(PUBLIC_AUDIT_SOURCES_V1.sources)).toBe(true);
    expect(PUBLIC_AUDIT_SOURCES_V1.sources.every(Object.isFrozen)).toBe(true);
    expect(Reflect.set(PUBLIC_AUDIT_SOURCES_V1.sources[0]!, "issuer", "Unverified issuer")).toBe(false);
    expect(PUBLIC_AUDIT_SOURCES_V1).not.toHaveProperty("rules");
    expect(JSON.stringify(PUBLIC_AUDIT_SOURCES_V1)).not.toContain("reasoning");
    expect(JSON.stringify(PUBLIC_AUDIT_SOURCES_V1)).not.toContain("excerpt");
    expect(JSON.stringify(PUBLIC_AUDIT_SOURCES_V1)).not.toContain("body");
  });

  it("rejects duplicated references and incomplete source metadata", () => {
    expect(() => parsePublicAuditSourceRegistryV1({
      ...PUBLIC_AUDIT_SOURCES_V1,
      sources: [...PUBLIC_AUDIT_SOURCES_V1.sources, PUBLIC_AUDIT_SOURCES_V1.sources[0]],
    })).toThrow("public_audit_source_registry_invalid");

    const incompleteSource = { ...PUBLIC_AUDIT_SOURCES_V1.sources[0], issuer: "" };
    expect(() => parsePublicAuditSourceRegistryV1({
      ...PUBLIC_AUDIT_SOURCES_V1,
      sources: [incompleteSource, ...PUBLIC_AUDIT_SOURCES_V1.sources.slice(1)],
    })).toThrow("public_audit_source_registry_invalid");
  });
});
