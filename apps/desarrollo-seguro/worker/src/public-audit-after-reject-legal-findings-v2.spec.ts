import { describe, expect, it } from "vitest";
import type { PublicAuditRunV2 } from "@desarrolloseguro/core";
import { evaluatePublicAuditAfterRejectLegalFindingsV2 } from "./public-audit-after-reject-legal-findings-v2.js";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";

const BEFORE_AT = "2026-12-17T10:00:05.000Z";
const AFTER_AT = "2026-12-17T10:00:08.000Z";
const ANALYTICS = { catalogVersion: "synthetic-catalog-v1", origin: "curated", providerId: "synthetic-analytics", category: "analytics" };
const row = (evidenceRef: string, changes: Record<string, unknown> = {}) => ({
  kind: "cookie", evidenceRef, branch: "reject", phase: "rejected", checkpoint: "after_action", observedAt: AFTER_AT,
  hostname: "stats.example.net", name: "_sa", secure: true, httpOnly: false, sameSite: "none", session: false,
  setBy: "unknown", firstParty: false, recognition: ANALYTICS, ...changes,
});
const measured = (...evidence: unknown[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;
const ids = () => "11111111-1111-4111-8111-111111111111";

describe("evaluatePublicAuditAfterRejectLegalFindingsV2", () => {
  it("returns nothing and no legal source when no rejected row qualifies", () => {
    expect(evaluatePublicAuditAfterRejectLegalFindingsV2(measured(row("ev", { recognition: null })), ids)).toEqual({
      findings: [], factGroups: [], legalConsequences: [], sources: [],
    });
  });

  it("returns the appearing finding with its fact group, consequence and the legal source", () => {
    const result = evaluatePublicAuditAfterRejectLegalFindingsV2(measured(row("ev-after")), ids);
    expect(result.findings).toEqual([expect.objectContaining({
      findingId: ids(), findingCode: "tracking_storage_appears_after_reject", phase: "rejected", status: "accredited",
      evidenceRefs: ["ev-after"],
    })]);
    expect(result.factGroups).toEqual([{
      factGroupRef: `tracker-storage-after-reject-${ids()}`, causalRuleRef: "tracker_storage_after_reject_v1",
      findingIds: [ids()], evidenceRefs: ["ev-after"],
    }]);
    expect(result.legalConsequences).toEqual([expect.objectContaining({ findingId: ids(), conductCode: "tracker_storage_after_reject" })]);
    expect(result.sources).toEqual([expect.objectContaining({ sourceRef: "es-lssi", version: "es-lssi-v1" })]);
  });

  it("cites the before-choice equivalent for a persisting cookie", () => {
    const before = row("ev-before", { branch: "reject", phase: "before_consent", checkpoint: "initial", observedAt: BEFORE_AT });
    const result = evaluatePublicAuditAfterRejectLegalFindingsV2(measured(before, row("ev-after")), ids);
    expect(result.findings).toEqual([expect.objectContaining({
      findingCode: "tracking_storage_persists_after_reject", evidenceRefs: ["ev-after", "ev-before"],
    })]);
  });
});

describe("evaluatePublicAuditLegalFindingsV2", () => {
  it("composes the before-choice and after-reject rules with one shared legal source", () => {
    let next = 0;
    const createId = () => `11111111-1111-4111-8111-${String(++next).padStart(12, "0")}`;
    const beforeRow = {
      kind: "cookie", evidenceRef: "ev-before-choice", branch: "reject", phase: "before_consent", checkpoint: "initial",
      observedAt: BEFORE_AT, hostname: "ads.example.net", name: "_ad", secure: true, httpOnly: false, sameSite: "none",
      session: false, setBy: "unknown", firstParty: false,
      recognition: { ...ANALYTICS, providerId: "synthetic-ads", category: "advertising" },
    };
    const result = evaluatePublicAuditLegalFindingsV2(measured(beforeRow, row("ev-after")), createId, [], true);
    expect(result.findings.map(({ findingCode, phase }) => ({ findingCode, phase }))).toEqual([
      { findingCode: "tracking_storage_before_choice", phase: "before_consent" },
      { findingCode: "tracking_storage_appears_after_reject", phase: "rejected" },
    ]);
    expect(result.sources).toHaveLength(1);
    expect(result.legalConsequences.map(({ conductCode }) => conductCode)).toEqual([
      "tracker_storage_without_consent", "tracker_storage_after_reject",
    ]);
  });
});
