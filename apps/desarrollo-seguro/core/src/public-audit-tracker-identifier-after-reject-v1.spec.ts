import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { validatePublicAuditCausalGroupV1 } from "./public-audit-causal-validation-v1.js";
import { parsePublicAuditFindingsV1 } from "./public-audit-findings-v1.js";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_FINDING_CODE_V1,
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_RULE_V1,
  buildPublicAuditTrackerIdentifierAfterRejectFindingV1,
  collectPublicAuditTrackerIdentifierAfterRejectGroupsV1,
  evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV1,
} from "./public-audit-tracker-identifier-after-reject-v1.js";
import { PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_FINDING_CODE_V1 } from "./public-audit-tracker-request-after-reject-v1.js";

const AT = "2026-12-17T10:00:08.000Z";
const FINDING_ID = "22222222-2222-4222-8222-222222222222";
const ANALYTICS = { catalogVersion: "privacy-tracker-catalog-v1", origin: "curated", providerId: "example-analytics", category: "analytics" };
const ADS = { catalogVersion: "privacy-tracker-catalog-v1", origin: "curated", providerId: "example-ads", category: "advertising" };

type Row = Record<string, unknown> & { evidenceRef: string; kind: string };

const request = (evidenceRef: string, changes: Record<string, unknown> = {}): Row => ({
  kind: "third_party_request", evidenceRef, branch: "reject", phase: "rejected", checkpoint: "after_action", observedAt: AT,
  hostname: "tracker.example", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true,
  recognition: ANALYTICS, ...changes,
});
const cookie = (evidenceRef: string, changes: Record<string, unknown> = {}): Row => ({
  kind: "cookie", evidenceRef, branch: "reject", phase: "rejected", checkpoint: "after_action", observedAt: AT,
  hostname: "tracker.example", name: "_ta", secure: true, httpOnly: false, sameSite: "lax", session: false,
  setBy: "http_response", firstParty: false, recognition: ANALYTICS, ...changes,
});
const run = (...evidence: Row[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;
const idFor = () => FINDING_ID;

describe("tracker identifier request after reject rule (tracker_identifier_after_reject_v1)", () => {
  it("registers the rule in the causal allowlist and a Spanish candidate copy without legal-infringement wording", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_RULE_V1);
    const copy = resolvePublicAuditFindingCopyV1(PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_FINDING_CODE_V1);
    expect(copy.title).toBe("Peticiones con parámetros potencialmente identificativos tras rechazar el consentimiento");
    expect(copy.description).toContain("parámetros habitualmente utilizados para transportar identificadores");
    expect(copy.description).toContain("no acredita por sí sola la transmisión de identificadores personales");
    expect(`${copy.title} ${copy.description}`).not.toMatch(/Incumplimiento legal|multa|acceso/u);
  });

  it("produces one candidate per provider, citing only the rows that carry an identifier parameter", () => {
    const findings = evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV1(
      run(request("ev-1"), request("ev-2", { resourceType: "image", hasIdentifierParam: false }), request("ev-3")), idFor);
    expect(findings).toEqual([{
      findingId: FINDING_ID,
      findingCode: "tracking_identifier_request_after_reject",
      classification: "legal",
      phase: "rejected",
      status: "candidate",
      severity: "grave",
      certainty: "possible",
      evidenceRefs: ["ev-1", "ev-3"],
      sourceRefs: [],
      legalBasisRefs: [],
    }]);
  });

  it("orders providers by identifier and keeps one candidate per provider", () => {
    const groups = collectPublicAuditTrackerIdentifierAfterRejectGroupsV1(run(
      request("ev-ads", { recognition: ADS }),
      request("ev-analytics"),
      request("ev-ads-2", { recognition: ADS }),
    ));
    expect(groups).toEqual([
      { providerId: "example-ads", evidenceRefs: ["ev-ads", "ev-ads-2"] },
      { providerId: "example-analytics", evidenceRefs: ["ev-analytics"] },
    ]);
  });

  it("accepts each candidate category that the non-necessary tracker set covers", () => {
    for (const category of ["analytics", "advertising", "heatmap", "social"]) {
      expect(collectPublicAuditTrackerIdentifierAfterRejectGroupsV1(run(
        request("ev", { recognition: { ...ANALYTICS, category } }),
      ))).toHaveLength(1);
    }
  });

  it("ignores rows without an identifier parameter, even when they qualify for the request rule of step 4", () => {
    expect(collectPublicAuditTrackerIdentifierAfterRejectGroupsV1(run(
      request("ev-plain", { hasIdentifierParam: false }),
    ))).toEqual([]);
  });

  it("cuenta el intento que bloqueó el análisis cuando no hubo ninguna petición completada", () => {
    expect(collectPublicAuditTrackerIdentifierAfterRejectGroupsV1(run(
      request("ev-blocked", { outcome: "blocked", statusCode: null }),
    ))).toEqual([{ providerId: "example-analytics", evidenceRefs: ["ev-blocked"] }]);
  });

  it("ignores failed or pending identifier rows: they are not an attempt stopped by the analysis", () => {
    expect(evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV1(run(
      request("ev-failed", { outcome: "failed", statusCode: null }),
      request("ev-pending", { outcome: "pending", statusCode: null }),
    ), idFor)).toEqual([]);
  });

  it("cites only the completed identifier rows of a provider that also has blocked ones", () => {
    expect(collectPublicAuditTrackerIdentifierAfterRejectGroupsV1(run(
      request("ev-blocked", { outcome: "blocked", statusCode: null }),
      request("ev-done"),
    ))).toEqual([{ providerId: "example-analytics", evidenceRefs: ["ev-done"] }]);
  });

  it("ignores rows outside the rejected phase, the after_action checkpoint and the reject branch", () => {
    const disqualified = [
      request("ev-before", { phase: "before_consent", checkpoint: "initial" }),
      request("ev-accepted", { phase: "accepted", checkpoint: "after_action" }),
      request("ev-after-withdrawal", { phase: "after_withdrawal", checkpoint: "after_action" }),
      request("ev-checkpoint", { checkpoint: "after_reload" }),
      request("ev-accept-branch", { branch: "accept_withdraw" }),
    ];
    expect(collectPublicAuditTrackerIdentifierAfterRejectGroupsV1(run(...disqualified))).toEqual([]);
  });

  it("ignores rows without recognition, with a seed origin, outside the non-necessary categories or with an exempt provider", () => {
    const disqualified = [
      request("ev-unrecognized", { recognition: null }),
      request("ev-seed", { recognition: { ...ANALYTICS, origin: "seed" } }),
      request("ev-functional", { recognition: { ...ANALYTICS, category: "functional" } }),
      request("ev-gtm", { recognition: { ...ANALYTICS, providerId: "google-tag-manager" } }),
      request("ev-matomo", { recognition: { ...ANALYTICS, providerId: "matomo-cloud" } }),
      request("ev-no-provider", { recognition: { ...ANALYTICS, providerId: null } }),
    ];
    expect(collectPublicAuditTrackerIdentifierAfterRejectGroupsV1(run(...disqualified))).toEqual([]);
  });

  it("never treats cookies or storage rows as requests, even with an identifier parameter", () => {
    expect(collectPublicAuditTrackerIdentifierAfterRejectGroupsV1(run(cookie("ev-cookie", { hasIdentifierParam: true }))))
      .toEqual([]);
  });

  it("produces no candidate without rejected rows, so the measurement without this rule stays unchanged", () => {
    expect(evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV1(run(
      request("ev-before", { phase: "before_consent", checkpoint: "initial" }),
    ), idFor)).toEqual([]);
  });

  it("builds a candidate that never carries a legal basis, a source or accredited status", () => {
    const finding = buildPublicAuditTrackerIdentifierAfterRejectFindingV1(FINDING_ID, ["ev-1"]);
    expect(finding).toMatchObject({ status: "candidate", certainty: "possible", sourceRefs: [], legalBasisRefs: [] });
    expect(() => parsePublicAuditFindingsV1([finding], { evidenceRefs: ["ev-1"], sourceRefs: [] })).not.toThrow();
  });

  it("keeps the step-4 request code distinct from this identifier code", () => {
    expect(PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_FINDING_CODE_V1).not.toBe(PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_FINDING_CODE_V1);
  });

  describe("causal validation", () => {
    const measured = [request("ev-1"), request("ev-2"), request("ev-3", { resourceType: "image", hasIdentifierParam: false })];
    const published = (refs: string[], changes: Record<string, unknown> = {}) => refs.map((evidenceRef) => ({
      evidenceRef, type: "third_party_request", phase: "rejected", hostname: "tracker.example", outcome: "completed", hasIdentifierParam: true,
      recognition: { origin: "curated", providerId: "example-analytics", category: "analytics" }, ...changes,
    }));
    const finding = buildPublicAuditTrackerIdentifierAfterRejectFindingV1(FINDING_ID, ["ev-1", "ev-2"]);
    const group = {
      factGroupRef: "tracker-identifier-after-reject-1", causalRuleRef: PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_RULE_V1,
      findingIds: [FINDING_ID], evidenceRefs: ["ev-1", "ev-2"],
    };
    const validate = (changes: { finding?: object; evidence?: unknown[]; measured?: Row[]; group?: object } = {}) =>
      validatePublicAuditCausalGroupV1({ ...group, ...changes.group } as never, {
        run: run(...(changes.measured ?? measured)),
        findings: [{ ...finding, ...changes.finding }],
        evidence: changes.evidence ?? published(["ev-1", "ev-2"]),
      } as never);

    it("accepts the candidate when the measured rejected identifier rows of one provider prove it", () => {
      expect(validate()).toBe(true);
    });

    it("rejects a candidate that claims accredited status, a different certainty, a legal basis or another phase", () => {
      expect(validate({ finding: { status: "accredited", certainty: "confirmed" } })).toBe(false);
      expect(validate({ finding: { certainty: "probable" } })).toBe(false);
      expect(validate({ finding: { legalBasisRefs: ["es-lssi"] } })).toBe(false);
      expect(validate({ finding: { phase: "before_consent" } })).toBe(false);
    });

    it("rejects a severity or a finding code that differ from the measurement", () => {
      expect(validate({ finding: { severity: "moderate" } })).toBe(false);
      expect(validate({ finding: { findingCode: "tracking_request_after_reject" } })).toBe(false);
    });

    it("rejects incomplete or extra evidence references, including the rows without identifier", () => {
      expect(validate({ group: { evidenceRefs: ["ev-1"] } })).toBe(false);
      expect(validate({ finding: { evidenceRefs: ["ev-1"] } })).toBe(false);
      expect(validate({ finding: { evidenceRefs: ["ev-1", "ev-2", "ev-3"] }, group: { evidenceRefs: ["ev-1", "ev-2", "ev-3"] } }))
        .toBe(false);
    });

    it("rejects published rows whose type, hostname, identifier flag or recognition differ from the measurement", () => {
      expect(validate({ evidence: published(["ev-1", "ev-2"], { type: "cookie" }) })).toBe(false);
      expect(validate({ evidence: published(["ev-1", "ev-2"], { hostname: "other.example" }) })).toBe(false);
      expect(validate({ evidence: published(["ev-1", "ev-2"], { hasIdentifierParam: false }) })).toBe(false);
      expect(validate({ evidence: published(["ev-1", "ev-2"], { recognition: null }) })).toBe(false);
    });

    it("rejects a group whose measured identifier rows are missing", () => {
      expect(validate({ measured: [request("ev-1")] })).toBe(false);
    });

    it("does not accept a step-4 candidate as its own rule", () => {
      expect(validate({ group: { causalRuleRef: "tracker_request_after_reject_v1" } })).toBe(false);
    });
  });
});
