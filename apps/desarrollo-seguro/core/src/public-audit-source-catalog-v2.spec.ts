import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V1 } from "./public-audit-source-catalog-v1.js";
import { PUBLIC_AUDIT_SOURCES_V2 } from "./public-audit-source-catalog-v2.js";
import { parsePublicAuditSourceRegistryV1 } from "./public-audit-source-registry-v1.js";

describe("public audit source catalog v2", () => {
  it("preserves v1 and adds the official consolidated LSSI and AEPD guidance", () => {
    const registry = parsePublicAuditSourceRegistryV1(PUBLIC_AUDIT_SOURCES_V2);

    expect(registry.sources.map(({ sourceRef, version }) => ({ sourceRef, version }))).toEqual([
      ...PUBLIC_AUDIT_SOURCES_V1.sources.map(({ sourceRef, version }) => ({ sourceRef, version })),
      { sourceRef: "es-lssi", version: "es-lssi-v1" },
      { sourceRef: "aepd-cookie-guide-may-2024", version: "aepd-cookie-guide-may-2024-v1" },
    ]);
    expect(registry.sources).toEqual(expect.arrayContaining([
      expect.objectContaining({
        sourceRef: "es-lssi",
        kind: "legal_primary",
        issuer: "Boletín Oficial del Estado",
        url: "https://www.boe.es/eli/es/l/2002/07/11/34/con",
        jurisdiction: "ES",
        language: "es",
        revision: "Consolidated text; last update published 2025-01-23; informational consolidation",
        license: "not-stated-by-publisher",
        retrievedAt: "2026-12-09T16:02:15.000Z",
      }),
      expect.objectContaining({
        sourceRef: "aepd-cookie-guide-may-2024",
        kind: "regulator_guidance",
        issuer: "Agencia Española de Protección de Datos",
        url: "https://www.aepd.es/guias/guia-cookies.pdf",
        jurisdiction: "ES",
        language: "es",
        revision: "Guide updated May 2024",
        license: "not-stated-by-publisher",
        retrievedAt: "2026-12-09T16:02:15.000Z",
      }),
    ]));
  });

  it("keeps both snapshots immutable and stores no source content", () => {
    expect(Object.isFrozen(PUBLIC_AUDIT_SOURCES_V1)).toBe(true);
    expect(Object.isFrozen(PUBLIC_AUDIT_SOURCES_V2)).toBe(true);
    expect(Object.isFrozen(PUBLIC_AUDIT_SOURCES_V2.sources)).toBe(true);
    expect(PUBLIC_AUDIT_SOURCES_V2.sources.every(Object.isFrozen)).toBe(true);
    expect(Reflect.set(PUBLIC_AUDIT_SOURCES_V2.sources[3]!, "issuer", "Unverified issuer")).toBe(false);
    expect(JSON.stringify(PUBLIC_AUDIT_SOURCES_V2)).not.toMatch(/body|excerpt|documentText/iu);
    expect(PUBLIC_AUDIT_SOURCES_V1.sources).toHaveLength(3);
  });

  it("rejects duplicated refs and incomplete additions", () => {
    expect(() => parsePublicAuditSourceRegistryV1({
      ...PUBLIC_AUDIT_SOURCES_V2,
      sources: [...PUBLIC_AUDIT_SOURCES_V2.sources, PUBLIC_AUDIT_SOURCES_V2.sources[3]],
    })).toThrow("public_audit_source_registry_invalid");
    const incomplete = { ...PUBLIC_AUDIT_SOURCES_V2.sources[3], issuer: "" };
    expect(() => parsePublicAuditSourceRegistryV1({
      ...PUBLIC_AUDIT_SOURCES_V2,
      sources: [...PUBLIC_AUDIT_SOURCES_V2.sources.slice(0, 3), incomplete, PUBLIC_AUDIT_SOURCES_V2.sources[4]],
    })).toThrow("public_audit_source_registry_invalid");
  });
});
