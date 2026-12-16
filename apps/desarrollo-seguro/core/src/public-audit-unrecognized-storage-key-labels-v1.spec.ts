import { describe, expect, it } from "vitest";
import {
  buildUnrecognizedStorageKeyLabelsV1,
  PUBLIC_AUDIT_UNRECOGNIZED_STORAGE_KEY_LABEL_PATTERN_V1,
  publishedStorageKeyNameV1,
  publishStorageKeyNamesInMeasurementsV1,
  type PublicAuditStorageKeyRowV1,
} from "./public-audit-unrecognized-storage-key-labels-v1.js";
import type { PublicAuditDeterministicMeasurementsV1 } from "./public-audit-deterministic-measurements-v1.js";

const CURATED = { origin: "curated", providerId: "hotjar", category: "heatmap" } as const;
const UNRECOGNIZED = null;
const SEED = { origin: "seed", providerId: null, category: "unclassified_tracker" } as const;

function storage(keyName: string, overrides: Partial<PublicAuditStorageKeyRowV1> = {}): PublicAuditStorageKeyRowV1 {
  return { storageKind: "local_storage", hostname: "example.org", keyName, recognition: UNRECOGNIZED, ...overrides };
}

describe("buildUnrecognizedStorageKeyLabelsV1", () => {
  it("numbers unrecognized identities in canonical order, independent of the input order", () => {
    const rows = [storage("preferencias"), storage("consent-state"), storage("carrito")];
    const forward = buildUnrecognizedStorageKeyLabelsV1(rows);
    const backward = buildUnrecognizedStorageKeyLabelsV1([...rows].reverse());
    expect([...forward.values()]).toEqual(["clave no reconocida #1", "clave no reconocida #2", "clave no reconocida #3"]);
    expect([...forward.entries()]).toEqual([...backward.entries()]);
    expect([...forward.entries()].map(([, label]) => label)).toEqual([...forward.values()]);
  });

  it("gives the same label to the same key seen in several branches and a distinct one to a key on another host", () => {
    const labels = buildUnrecognizedStorageKeyLabelsV1([
      storage("consent-state"),
      storage("consent-state"),
      storage("consent-state", { hostname: "shop.example.org" }),
    ]);
    expect(labels.size).toBe(2);
    expect([...labels.values()].sort()).toEqual(["clave no reconocida #1", "clave no reconocida #2"]);
  });

  it("does not label recognized keys, which keep their real name", () => {
    const labels = buildUnrecognizedStorageKeyLabelsV1([storage("hjSession", { hostname: "hotjar.com", recognition: CURATED })]);
    expect(labels.size).toBe(0);
    expect(publishedStorageKeyNameV1(storage("hjSession", { hostname: "hotjar.com", recognition: CURATED }), labels)).toBe("hjSession");
  });

  it("labels seed rows as unrecognized", () => {
    const row = storage("_seed_track", { recognition: SEED });
    const labels = buildUnrecognizedStorageKeyLabelsV1([row]);
    expect(publishedStorageKeyNameV1(row, labels)).toBe("clave no reconocida #1");
  });

  it("produces only labels that the published pattern accepts", () => {
    const labels = buildUnrecognizedStorageKeyLabelsV1(Array.from({ length: 12 }, (_, index) => storage(`k${index}`)));
    for (const label of labels.values()) expect(label).toMatch(PUBLIC_AUDIT_UNRECOGNIZED_STORAGE_KEY_LABEL_PATTERN_V1);
  });

  it("fails closed when a row has no label, instead of publishing its real name", () => {
    expect(() => publishedStorageKeyNameV1(storage("consent-state"), new Map())).toThrow("public_audit_storage_key_label_missing");
  });
});

describe("publishStorageKeyNamesInMeasurementsV1", () => {
  it("replaces only the names of unrecognized web storage rows and keeps the rest of the measurement", () => {
    const measurements = {
      policyVersion: "public-audit-deterministic-measurements-v1",
      requestId: "123e4567-e89b-42d3-a456-426614174000",
      observations: [],
      evidence: [
        { kind: "web_storage", evidenceRef: "ref-1", branch: "reject", phase: "before_consent", checkpoint: "initial",
          hostname: "example.org", observedAt: "2026-12-16T10:00:00.000Z", storageKind: "local_storage",
          keyName: "consent-state", recognition: null },
        { kind: "web_storage", evidenceRef: "ref-2", branch: "reject", phase: "before_consent", checkpoint: "initial",
          hostname: "hotjar.com", observedAt: "2026-12-16T10:00:00.000Z", storageKind: "indexed_db",
          keyName: "hjSession", recognition: { catalogVersion: "v1", ...CURATED } },
        { kind: "cookie", evidenceRef: "ref-3", branch: "reject", phase: "before_consent", checkpoint: "initial",
          hostname: "example.org", observedAt: "2026-12-16T10:00:00.000Z", name: "sesion", recognition: null },
      ],
    } as unknown as PublicAuditDeterministicMeasurementsV1;

    const published = publishStorageKeyNamesInMeasurementsV1(measurements);

    expect(published.evidence[0]).toMatchObject({ kind: "web_storage", keyName: "clave no reconocida #1" });
    expect(published.evidence[1]).toMatchObject({ kind: "web_storage", keyName: "hjSession" });
    expect(published.evidence[2]).toEqual(measurements.evidence[2]);
    expect(published.requestId).toBe(measurements.requestId);
    expect(JSON.stringify(published)).not.toContain("consent-state");
    // The input is not mutated: the internal measurement keeps the real names for the causal correlation.
    expect(measurements.evidence[0]).toMatchObject({ keyName: "consent-state" });
  });
});
