import { describe, expect, it } from "vitest";
import { publishDeterministicMeasurementsV1 } from "./public-audit-published-deterministic-measurements-v1.js";
import type { PublicAuditDeterministicMeasurementsV1 } from "./public-audit-deterministic-measurements-v1.js";

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174400";
const COOKIE_REF = "123e4567-e89b-42d3-a456-426614174401";
const STORAGE_REF = "123e4567-e89b-42d3-a456-426614174402";
const DNS_REF = "123e4567-e89b-42d3-a456-426614174403";

function internalMeasurements(): PublicAuditDeterministicMeasurementsV1 {
  const base = { observedAt: "2026-12-16T10:00:05.000Z", branch: "reject", checkpoint: "initial", phase: "before_consent" } as const;
  return {
    policyVersion: "public-audit-deterministic-measurements-v1",
    requestId: REQUEST_ID,
    observations: [],
    evidence: [
      {
        ...base, evidenceRef: DNS_REF, kind: "dns", hostname: "example.org", status: "resolved",
        aRecordCount: 2, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized",
      },
      {
        ...base, evidenceRef: COOKIE_REF, kind: "cookie", hostname: "ads.example.net", name: "_sad", secure: true,
        httpOnly: false, sameSite: "none", session: false, setBy: "unknown", firstParty: false,
        recognition: { catalogVersion: "synthetic-catalog-v1", origin: "curated", providerId: "synthetic-ads", category: "advertising" },
      },
      {
        ...base, evidenceRef: STORAGE_REF, kind: "web_storage", hostname: "example.org", storageKind: "local_storage",
        keyName: "consent-state", recognition: null,
      },
    ],
  } as PublicAuditDeterministicMeasurementsV1;
}

describe("publishDeterministicMeasurementsV1", () => {
  it("drops catalogVersion from browser recognitions and labels unrecognized storage keys", () => {
    const published = publishDeterministicMeasurementsV1(internalMeasurements());
    const cookie = published.evidence.find((row) => row.kind === "cookie");
    const storage = published.evidence.find((row) => row.kind === "web_storage");

    expect(cookie).toMatchObject({ recognition: { origin: "curated", providerId: "synthetic-ads", category: "advertising" } });
    expect(cookie?.recognition).not.toHaveProperty("catalogVersion");
    expect(storage).toMatchObject({ keyName: "clave no reconocida #1", recognition: null });
    expect(JSON.stringify(published)).not.toContain("synthetic-catalog-v1");
    expect(JSON.stringify(published)).not.toContain("consent-state");
  });

  it("leaves control rows unchanged and never mutates the internal measurement", () => {
    const internal = internalMeasurements();
    const before = structuredClone(internal);
    const published = publishDeterministicMeasurementsV1(internal);

    expect(published.evidence.find((row) => row.kind === "dns")).toEqual(before.evidence[0]);
    expect(internal).toEqual(before);
    expect(published.requestId).toBe(REQUEST_ID);
  });
});
