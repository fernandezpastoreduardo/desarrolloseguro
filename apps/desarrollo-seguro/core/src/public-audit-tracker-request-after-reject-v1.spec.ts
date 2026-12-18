import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { validatePublicAuditCausalGroupV1 } from "./public-audit-causal-validation-v1.js";
import { parsePublicAuditFindingsV1 } from "./public-audit-findings-v1.js";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import {
  PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_FINDING_CODE_V1,
  PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_RULE_V1,
  PUBLIC_AUDIT_TRACKER_REQUEST_ATTEMPT_AFTER_REJECT_FINDING_CODE_V1,
  buildPublicAuditTrackerRequestAfterRejectFindingV1,
  collectPublicAuditTrackerRequestAfterRejectGroupsV1,
  evaluatePublicAuditTrackerRequestAfterRejectFindingsV1,
} from "./public-audit-tracker-request-after-reject-v1.js";

const AT = "2026-12-17T10:00:08.000Z";
const FINDING_ID = "11111111-1111-4111-8111-111111111111";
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
const ANALYTICS_PUBLISHED = { origin: "curated", providerId: "example-analytics", category: "analytics" };
const run = (...evidence: Row[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;
const idFor = () => FINDING_ID;

describe("tracker request after reject rule (tracker_request_after_reject_v1)", () => {
  it("registers the rule in the causal allowlist and a Spanish candidate copy without legal-infringement wording", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_RULE_V1);
    const copy = resolvePublicAuditFindingCopyV1(PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_FINDING_CODE_V1);
    expect(copy.title).toBe("Peticiones a proveedores asociados a tecnologías de seguimiento tras rechazar el consentimiento");
    expect(copy.description).toContain("No se atribuye una infracción legal.");
    expect(`${copy.title} ${copy.description}`).not.toMatch(/Incumplimiento legal|multa|LSSI|artículo 22/u);
  });

  it("registers a Spanish attempt copy that says the request was not completed and nothing is transmitted", () => {
    const copy = resolvePublicAuditFindingCopyV1(PUBLIC_AUDIT_TRACKER_REQUEST_ATTEMPT_AFTER_REJECT_FINDING_CODE_V1);
    expect(copy.title).toBe("Intentos de conexión a proveedores asociados a tecnologías de seguimiento tras rechazar el consentimiento");
    expect(copy.description).toBe("Después de ejecutar el rechazo del consentimiento se observó un intento de conexión a dominios asociados a proveedores de analítica, publicidad o mapas de calor. La petición no llegó a completarse, por lo que no se acredita transmisión alguna. La evidencia disponible no acredita por sí sola el almacenamiento o acceso no autorizado a información del equipo terminal. No se atribuye una infracción legal.");
    expect(`${copy.title} ${copy.description}`).not.toMatch(/Incumplimiento legal|multa|LSSI|artículo 22/u);
  });

  it("produces one candidate per provider that qualifies, citing every qualifying row", () => {
    const findings = evaluatePublicAuditTrackerRequestAfterRejectFindingsV1(
      run(request("ev-1"), request("ev-2", { resourceType: "image", hasIdentifierParam: false })), idFor);
    expect(findings).toEqual([{
      findingId: FINDING_ID,
      findingCode: "tracking_request_after_reject",
      classification: "legal",
      phase: "rejected",
      status: "candidate",
      severity: "grave",
      certainty: "possible",
      evidenceRefs: ["ev-1", "ev-2"],
      sourceRefs: [],
      legalBasisRefs: [],
    }]);
  });

  it("cites only the completed rows when a provider has both completed and blocked requests", () => {
    const findings = evaluatePublicAuditTrackerRequestAfterRejectFindingsV1(run(
      request("ev-blocked", { outcome: "blocked", statusCode: null }),
      request("ev-done"),
      request("ev-failed", { outcome: "failed", statusCode: null }),
    ), idFor);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ findingCode: "tracking_request_after_reject", evidenceRefs: ["ev-done"] });
  });

  it("reports a provider whose requests were only attempted with the attempt code and the attempted rows", () => {
    const findings = evaluatePublicAuditTrackerRequestAfterRejectFindingsV1(run(
      request("ev-blocked", { outcome: "blocked", statusCode: null }),
      request("ev-failed", { outcome: "failed", statusCode: null }),
      request("ev-pending", { outcome: "pending", statusCode: null }),
    ), idFor);
    expect(findings).toEqual([expect.objectContaining({
      findingCode: "tracking_request_attempt_after_reject",
      status: "candidate",
      certainty: "possible",
      evidenceRefs: ["ev-blocked", "ev-failed", "ev-pending"],
      sourceRefs: [],
      legalBasisRefs: [],
    })]);
  });

  it("keeps one finding per provider: attempt code for a blocked-only provider, completed code for another", () => {
    const groups = collectPublicAuditTrackerRequestAfterRejectGroupsV1(run(
      request("ev-ads-blocked", { recognition: ADS, outcome: "blocked", statusCode: null }),
      request("ev-analytics-done"),
      request("ev-analytics-failed", { outcome: "failed", statusCode: null }),
    ));
    expect(groups).toEqual([
      { providerId: "example-ads", kind: "attempt", evidenceRefs: ["ev-ads-blocked"] },
      { providerId: "example-analytics", kind: "completed", evidenceRefs: ["ev-analytics-done"] },
    ]);
  });

  it("treats a pending request as an attempt, never as a transmission", () => {
    expect(collectPublicAuditTrackerRequestAfterRejectGroupsV1(run(
      request("ev-pending", { outcome: "pending", statusCode: null }),
    ))).toEqual([{ providerId: "example-analytics", kind: "attempt", evidenceRefs: ["ev-pending"] }]);
  });

  it("orders providers by identifier and keeps one candidate per provider", () => {
    const groups = collectPublicAuditTrackerRequestAfterRejectGroupsV1(run(
      request("ev-ads", { recognition: ADS }),
      request("ev-analytics"),
      request("ev-ads-2", { recognition: ADS }),
    ));
    expect(groups).toEqual([
      { providerId: "example-ads", kind: "completed", evidenceRefs: ["ev-ads", "ev-ads-2"] },
      { providerId: "example-analytics", kind: "completed", evidenceRefs: ["ev-analytics"] },
    ]);
  });

  it("accepts each candidate category that the non-necessary tracker set covers", () => {
    for (const category of ["analytics", "advertising", "heatmap", "social"]) {
      expect(collectPublicAuditTrackerRequestAfterRejectGroupsV1(run(
        request("ev", { recognition: { ...ANALYTICS, category } }),
      ))).toHaveLength(1);
    }
  });

  it("ignores rows outside the rejected phase, the after_action checkpoint and the reject branch", () => {
    const disqualified = [
      request("ev-before", { phase: "before_consent", checkpoint: "initial" }),
      request("ev-accepted", { phase: "accepted", checkpoint: "after_action" }),
      request("ev-after-withdrawal", { phase: "after_withdrawal", checkpoint: "after_action" }),
      request("ev-checkpoint", { checkpoint: "after_reload" }),
      request("ev-accept-branch", { branch: "accept_withdraw" }),
    ];
    expect(collectPublicAuditTrackerRequestAfterRejectGroupsV1(run(...disqualified))).toEqual([]);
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
    expect(collectPublicAuditTrackerRequestAfterRejectGroupsV1(run(...disqualified))).toEqual([]);
  });

  it("never treats cookies or storage rows as requests, even when they are recognized after reject", () => {
    expect(collectPublicAuditTrackerRequestAfterRejectGroupsV1(run(cookie("ev-cookie")))).toEqual([]);
  });

  it("produces no candidate without rejected rows, so the measurement without this rule stays unchanged", () => {
    expect(evaluatePublicAuditTrackerRequestAfterRejectFindingsV1(run(
      request("ev-before", { phase: "before_consent", checkpoint: "initial" }),
    ), idFor)).toEqual([]);
  });

  it("builds a candidate that never carries a legal basis, a source or accredited status", () => {
    const finding = buildPublicAuditTrackerRequestAfterRejectFindingV1(FINDING_ID, { kind: "completed", evidenceRefs: ["ev-1"] });
    expect(finding).toMatchObject({ status: "candidate", certainty: "possible", sourceRefs: [], legalBasisRefs: [] });
    expect(() => parsePublicAuditFindingsV1([finding], { evidenceRefs: ["ev-1"], sourceRefs: [] })).not.toThrow();
  });

  describe("causal validation", () => {
    const measured = [request("ev-1"), request("ev-2", { resourceType: "image", hasIdentifierParam: false })];
    const published = (refs: string[], changes: Record<string, unknown> = {}) => refs.map((evidenceRef) => ({
      evidenceRef, type: "third_party_request", phase: "rejected", hostname: "tracker.example", outcome: "completed",
      recognition: { origin: "curated", providerId: "example-analytics", category: "analytics" }, ...changes,
    }));
    const finding = buildPublicAuditTrackerRequestAfterRejectFindingV1(FINDING_ID, { kind: "completed", evidenceRefs: ["ev-1", "ev-2"] });
    const group = {
      factGroupRef: "tracker-request-after-reject-1", causalRuleRef: PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_RULE_V1,
      findingIds: [FINDING_ID], evidenceRefs: ["ev-1", "ev-2"],
    };
    const validate = (changes: { finding?: object; evidence?: unknown[]; measured?: Row[]; group?: object } = {}) =>
      validatePublicAuditCausalGroupV1({ ...group, ...changes.group } as never, {
        run: run(...(changes.measured ?? measured)),
        findings: [{ ...finding, ...changes.finding }],
        evidence: changes.evidence ?? published(["ev-1", "ev-2"]),
      } as never);

    it("accepts the candidate when the measured rejected request rows of one provider prove it", () => {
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
      expect(validate({ finding: { findingCode: "tracking_storage_appears_after_reject" } })).toBe(false);
    });

    it("rejects incomplete or extra evidence references", () => {
      expect(validate({ group: { evidenceRefs: ["ev-1"] } })).toBe(false);
      expect(validate({ finding: { evidenceRefs: ["ev-1"] } })).toBe(false);
    });

    it("rejects published rows whose type, hostname or recognition differ from the measurement", () => {
      expect(validate({ evidence: published(["ev-1", "ev-2"], { type: "cookie" }) })).toBe(false);
      expect(validate({ evidence: published(["ev-1", "ev-2"], { hostname: "other.example" }) })).toBe(false);
      expect(validate({ evidence: published(["ev-1", "ev-2"], { recognition: null }) })).toBe(false);
    });

    it("rejects a group whose measured rows are missing", () => {
      expect(validate({ measured: [request("ev-1")] })).toBe(false);
    });

    it("accepts the attempt code only for a provider without completed requests", () => {
      const blockedRows = [
        request("ev-1", { outcome: "blocked", statusCode: null }),
        request("ev-2", { outcome: "failed", statusCode: null }),
      ];
      const attempt = buildPublicAuditTrackerRequestAfterRejectFindingV1(FINDING_ID, { kind: "attempt", evidenceRefs: ["ev-1", "ev-2"] });
      const attemptPublished = [
        { evidenceRef: "ev-1", type: "third_party_request", phase: "rejected", hostname: "tracker.example", outcome: "blocked", recognition: ANALYTICS_PUBLISHED },
        { evidenceRef: "ev-2", type: "third_party_request", phase: "rejected", hostname: "tracker.example", outcome: "failed", recognition: ANALYTICS_PUBLISHED },
      ];
      const attemptGroup = { ...group, factGroupRef: "tracker-request-after-reject-attempt" };
      expect(validatePublicAuditCausalGroupV1(attemptGroup as never, {
        run: run(...blockedRows), findings: [attempt], evidence: attemptPublished,
      } as never)).toBe(true);
      expect(validatePublicAuditCausalGroupV1(group as never, {
        run: run(...measured), findings: [attempt], evidence: published(["ev-1", "ev-2"]),
      } as never)).toBe(false);
    });

    it("rejects a published row whose outcome differs from the measurement", () => {
      expect(validate({ evidence: published(["ev-1", "ev-2"], { outcome: "blocked" }) })).toBe(false);
    });
  });
});
