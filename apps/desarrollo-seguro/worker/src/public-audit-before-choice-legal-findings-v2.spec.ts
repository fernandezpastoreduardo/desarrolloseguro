import { describe, expect, it } from "vitest";
import type { PublicAuditRunV2 } from "@desarrolloseguro/core";
import { evaluatePublicAuditBeforeChoiceLegalFindingsV2 } from "./public-audit-before-choice-legal-findings-v2.js";

const AT = "2026-12-16T10:00:05.000Z";
const ANALYTICS = { catalogVersion: "synthetic-catalog-v1", origin: "curated", providerId: "synthetic-analytics", category: "analytics" };
const row = (evidenceRef: string, changes: Record<string, unknown> = {}) => ({
  kind: "cookie", evidenceRef, branch: "reject", phase: "before_consent", checkpoint: "initial", observedAt: AT,
  hostname: "stats.example.net", name: "_sa", secure: true, httpOnly: false, sameSite: "none", session: false,
  setBy: "unknown", firstParty: false, recognition: ANALYTICS, ...changes,
});
const measured = (...evidence: unknown[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;
const ids = () => "11111111-1111-4111-8111-111111111111";

describe("evaluatePublicAuditBeforeChoiceLegalFindingsV2", () => {
  it("returns nothing and no legal source when no row qualifies", () => {
    expect(evaluatePublicAuditBeforeChoiceLegalFindingsV2(measured(row("ev", { recognition: null })), ids)).toEqual({
      findings: [], factGroups: [], legalConsequences: [], sources: [],
    });
  });

  it("returns one finding, its grouped fact, its consequence and the legal source for a qualifying provider", () => {
    const result = evaluatePublicAuditBeforeChoiceLegalFindingsV2(measured(row("ev-reject"), row("ev-accept", { branch: "accept_withdraw" })), ids);
    expect(result.findings).toEqual([expect.objectContaining({
      findingId: ids(), findingCode: "tracking_storage_before_choice", status: "accredited", evidenceRefs: ["ev-reject", "ev-accept"],
    })]);
    expect(result.factGroups).toEqual([{
      factGroupRef: `tracker-storage-before-choice-${ids()}`, causalRuleRef: "tracker_storage_before_choice_v1",
      findingIds: [ids()], evidenceRefs: ["ev-reject", "ev-accept"],
    }]);
    expect(result.legalConsequences).toEqual([expect.objectContaining({ findingId: ids(), conductCode: "tracker_storage_without_consent" })]);
    expect(result.sources).toEqual([expect.objectContaining({ sourceRef: "es-lssi", version: "es-lssi-v1" })]);
  });
});
