import { describe, expect, it } from "vitest";
import type { PublicAuditCaptureDeterministicFactsV2 } from "./public-audit-capture-deterministic-facts-v2.js";
import {
  indexPublicAuditBrowserBeforeChoiceFactsV1,
  isPublicAuditBrowserEvidencePhaseCheckpointV1,
  parsePublicAuditBrowserBeforeChoiceEvidenceV1,
} from "./public-audit-browser-before-choice-measurements-v1.js";

const OBSERVED_BEFORE = "2026-12-11T10:00:00.000Z";
const OBSERVED_REJECTED = "2026-12-11T10:00:05.000Z";

describe("public audit browser before-choice measurements v1 (before_consent and rejected rows)", () => {
  const index = indexPublicAuditBrowserBeforeChoiceFactsV1(facts());

  it("indexes before_consent rows at initial and rejected rows at after_action, in their own phase", () => {
    expect(index.cookie).toEqual([
      expect.objectContaining({ phase: "before_consent", checkpoint: "initial", observedAt: OBSERVED_BEFORE, hostname: "example.org" }),
      expect.objectContaining({ phase: "rejected", checkpoint: "after_action", observedAt: OBSERVED_REJECTED, hostname: "example.org" }),
    ]);
    expect(index.web_storage.map(({ phase, checkpoint }) => `${phase}/${checkpoint}`)).toEqual([
      "before_consent/initial", "rejected/after_action",
    ]);
    expect(index.third_party_request.map(({ phase, checkpoint }) => `${phase}/${checkpoint}`)).toEqual([
      "rejected/after_action",
    ]);
  });

  it("accepts a rejected row only when it equals the measured rejected fact", () => {
    const row = {
      evidenceRef: "3f1c2a7e-9b4d-4e8f-8a1b-2c3d4e5f6a7b",
      kind: "cookie", phase: "rejected", checkpoint: "after_action", observedAt: OBSERVED_REJECTED,
      branch: "reject", hostname: "example.org", name: "session_pref", secure: true, httpOnly: false,
      sameSite: "lax", session: false, setBy: "http_response", firstParty: true, recognition: null,
    };
    expect(parsePublicAuditBrowserBeforeChoiceEvidenceV1(row, index)).toEqual(row);
    expect(() => parsePublicAuditBrowserBeforeChoiceEvidenceV1({ ...row, httpOnly: true }, index)).toThrow();
  });

  it("keeps the before_consent row matching unchanged", () => {
    const row = {
      evidenceRef: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
      kind: "web_storage", phase: "before_consent", checkpoint: "initial", observedAt: OBSERVED_BEFORE,
      branch: "reject", hostname: "example.org", storageKind: "local_storage", keyName: "theme", recognition: null,
    };
    expect(parsePublicAuditBrowserBeforeChoiceEvidenceV1(row, index)).toEqual(row);
  });

  it("rejects an incoherent phase/checkpoint pair even when the fact exists in another pair", () => {
    const incoherent = {
      evidenceRef: "1b2c3d4e-5f60-4a71-8b92-a3b4c5d6e7f8",
      kind: "web_storage", phase: "rejected", checkpoint: "initial", observedAt: OBSERVED_REJECTED,
      branch: "reject", hostname: "example.org", storageKind: "local_storage", keyName: "theme", recognition: null,
    };
    expect(() => parsePublicAuditBrowserBeforeChoiceEvidenceV1(incoherent, index)).toThrow();
    expect(() => parsePublicAuditBrowserBeforeChoiceEvidenceV1(
      { ...incoherent, phase: "before_consent", checkpoint: "after_action", observedAt: OBSERVED_BEFORE }, index,
    )).toThrow();
  });

  it.each([
    ["before_consent", "initial", true],
    ["rejected", "after_action", true],
    ["rejected", "initial", false],
    ["before_consent", "after_action", false],
    ["accepted", "after_action", false],
    ["after_withdrawal", "after_reload", false],
  ])("allows only the browser pairs %s/%s -> %s", (phase, checkpoint, allowed) => {
    expect(isPublicAuditBrowserEvidencePhaseCheckpointV1(phase, checkpoint)).toBe(allowed);
  });
});

function facts(): PublicAuditCaptureDeterministicFactsV2 {
  const browser = (phase: string, checkpoint: string, observedAt: string, cookies: unknown[], webStorage: unknown[], thirdPartyRequests: unknown[]) =>
    ({ phase, checkpoints: [{ checkpoint, observedAt }], cookies, webStorage, thirdPartyRequests });
  const cookie = (observedAt: string) => ({
    name: "session_pref", domain: "example.org", secure: true, httpOnly: false, sameSite: "lax", session: false,
    setBy: "http_response", firstParty: true, recognition: null, observedAt,
  });
  const storage = (observedAt: string) => ({
    storageKind: "local_storage", keyName: "theme", hostname: "example.org", recognition: null, observedAt,
  });
  const third = (observedAt: string) => ({
    hostname: "cdn.example.net", resourceType: "script", statusCode: 200, outcome: "completed",
    hasIdentifierParam: false, recognition: null, observedAt,
  });
  // Only the fields read by the browser index are modelled: the rest of the envelope is not under test here.
  return {
    branches: [
      { branch: "reject", phases: [
        browser("before_consent", "initial", OBSERVED_BEFORE, [cookie(OBSERVED_BEFORE)], [storage(OBSERVED_BEFORE)], []),
        browser("rejected", "after_action", OBSERVED_REJECTED, [cookie(OBSERVED_REJECTED)], [storage(OBSERVED_REJECTED)], [third(OBSERVED_REJECTED)]),
      ] },
      { branch: "accept_withdraw", phases: [] },
    ],
  } as unknown as PublicAuditCaptureDeterministicFactsV2;
}
