import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { validatePublicAuditCausalGroupV1 } from "./public-audit-causal-validation-v1.js";
import { parsePublicAuditFindingsV1 } from "./public-audit-findings-v1.js";
import { calculatePublicAuditRubricV2 } from "./public-audit-rubric-v2.js";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import { parsePublicAuditPublishedLegalConsequencesV1 } from "./public-audit-published-report-legal-v1.js";
import { PUBLIC_AUDIT_SOURCES_V2 } from "./public-audit-source-catalog-v2.js";
import {
  PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_RULE_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_APPEARS_AFTER_REJECT_FINDING_CODE_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_PERSISTS_AFTER_REJECT_FINDING_CODE_V1,
  buildPublicAuditTrackerStorageAfterRejectFindingV1,
  collectPublicAuditTrackerStorageAfterRejectGroupsV1,
  evaluatePublicAuditTrackerStorageAfterRejectFindingsV1,
} from "./public-audit-tracker-storage-after-reject-v1.js";
import { buildPublicAuditTrackerStorageAfterRejectLegalConsequenceV1 } from "./public-audit-tracker-storage-after-reject-legal-basis-v1.js";
import { evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1 } from "./public-audit-tracker-storage-before-choice-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

const AT = "2026-12-17T10:00:08.000Z";
const BEFORE_AT = "2026-12-17T10:00:05.000Z";
const PERSIST_ID = "11111111-1111-4111-8111-111111111111";
const APPEAR_ID = "22222222-2222-4222-8222-222222222222";
const ANALYTICS = { catalogVersion: "privacy-tracker-catalog-v1", origin: "curated", providerId: "example-analytics", category: "analytics" };
const ADS = { catalogVersion: "privacy-tracker-catalog-v1", origin: "curated", providerId: "example-ads", category: "advertising" };

type Row = Record<string, unknown> & { evidenceRef: string; kind: string };

const cookie = (evidenceRef: string, changes: Record<string, unknown> = {}): Row => ({
  kind: "cookie", evidenceRef, branch: "reject", phase: "rejected", checkpoint: "after_action", observedAt: AT,
  hostname: "tracker.example", name: "_ta", secure: true, httpOnly: false, sameSite: "lax", session: false,
  setBy: "http_response", firstParty: false, recognition: ANALYTICS, ...changes,
});
const storage = (evidenceRef: string, changes: Record<string, unknown> = {}): Row => ({
  kind: "web_storage", evidenceRef, branch: "reject", phase: "rejected", checkpoint: "after_action", observedAt: AT,
  hostname: "example.org", storageKind: "local_storage", keyName: "ta_id", recognition: ANALYTICS, ...changes,
});
const before = (row: Row, changes: Record<string, unknown> = {}): Row => ({
  ...row, phase: "before_consent", checkpoint: "initial", observedAt: BEFORE_AT, ...changes,
});
const request = (evidenceRef: string): Row => ({
  kind: "third_party_request", evidenceRef, branch: "reject", phase: "rejected", checkpoint: "after_action", observedAt: AT,
  hostname: "tracker.example", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true,
  recognition: ANALYTICS,
});
const run = (...evidence: Row[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;
const idFor = (group: { findingCode: string }) =>
  group.findingCode === PUBLIC_AUDIT_TRACKER_STORAGE_APPEARS_AFTER_REJECT_FINDING_CODE_V1 ? APPEAR_ID : PERSIST_ID;

describe("tracker storage after reject rule (tracker_storage_after_reject_v1)", () => {
  it("registers the rule in the causal allowlist and fixed Spanish copy for both codes", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_RULE_V1);
    expect(resolvePublicAuditFindingCopyV1(PUBLIC_AUDIT_TRACKER_STORAGE_PERSISTS_AFTER_REJECT_FINDING_CODE_V1).title)
      .toBe("Incumplimiento legal acreditado: almacenamiento de seguimiento sin consentimiento que persiste tras el rechazo");
    expect(resolvePublicAuditFindingCopyV1(PUBLIC_AUDIT_TRACKER_STORAGE_APPEARS_AFTER_REJECT_FINDING_CODE_V1).title)
      .toBe("Incumplimiento legal acreditado: instalación de almacenamiento de seguimiento sin consentimiento tras el rechazo");
  });

  it("accredits an appearing tracker cookie that was not measured before the choice", () => {
    expect(evaluatePublicAuditTrackerStorageAfterRejectFindingsV1(run(cookie("ev-after")), idFor)).toEqual([{
      findingId: APPEAR_ID,
      findingCode: "tracking_storage_appears_after_reject",
      classification: "legal",
      phase: "rejected",
      status: "accredited",
      severity: "grave",
      certainty: "confirmed",
      evidenceRefs: ["ev-after"],
      sourceRefs: ["es-lssi"],
      legalBasisRefs: ["es-lssi"],
    }]);
  });

  it("accredits a persisting cookie and cites both the rejected row and its before-choice equivalent", () => {
    const row = cookie("ev-after");
    const findings = evaluatePublicAuditTrackerStorageAfterRejectFindingsV1(run(before(row, { evidenceRef: "ev-before" }), row), idFor);
    expect(findings).toEqual([expect.objectContaining({
      findingId: PERSIST_ID, findingCode: "tracking_storage_persists_after_reject", evidenceRefs: ["ev-after", "ev-before"],
    })]);
  });

  it("matches local storage by storage kind and key, not only by key name", () => {
    const sessionKey = storage("ev-session", { storageKind: "session_storage" });
    const groups = collectPublicAuditTrackerStorageAfterRejectGroupsV1(run(
      before(storage("ev-before", { evidenceRef: "ev-before" })), sessionKey,
    ));
    expect(groups).toEqual([{
      findingCode: "tracking_storage_appears_after_reject", providerId: "example-analytics", evidenceRefs: ["ev-session"],
    }]);
  });

  it("splits one provider into one finding per code, persistence first", () => {
    const persisting = cookie("ev-persist", { name: "_p" });
    const appearing = cookie("ev-appear", { name: "_a" });
    const groups = collectPublicAuditTrackerStorageAfterRejectGroupsV1(run(
      before(persisting, { evidenceRef: "ev-persist-before" }), persisting, appearing,
    ));
    expect(groups).toEqual([
      { findingCode: "tracking_storage_persists_after_reject", providerId: "example-analytics", evidenceRefs: ["ev-persist", "ev-persist-before"] },
      { findingCode: "tracking_storage_appears_after_reject", providerId: "example-analytics", evidenceRefs: ["ev-appear"] },
    ]);
  });

  it("orders providers by identifier and keeps one finding per (code, provider)", () => {
    const findings = evaluatePublicAuditTrackerStorageAfterRejectFindingsV1(run(
      cookie("ev-analytics"), cookie("ev-ads", { recognition: ADS, name: "_ads" }), cookie("ev-analytics-2", { name: "_ta2" }),
    ), (group) => `${group.providerId}-${group.findingCode}`);
    expect(findings.map(({ findingId, evidenceRefs }) => ({ findingId, evidenceRefs }))).toEqual([
      { findingId: "example-ads-tracking_storage_appears_after_reject", evidenceRefs: ["ev-ads"] },
      { findingId: "example-analytics-tracking_storage_appears_after_reject", evidenceRefs: ["ev-analytics", "ev-analytics-2"] },
    ]);
  });

  it.each([
    ["a row in the before-choice phase (rule A covers it)", cookie("ev", { phase: "before_consent", checkpoint: "initial" })],
    ["a row of the accept_withdraw branch", cookie("ev", { branch: "accept_withdraw" })],
    ["a row of the reject branch with the wrong checkpoint", cookie("ev", { checkpoint: "initial" })],
    ["a seed recognition", cookie("ev", { recognition: { ...ANALYTICS, origin: "seed", providerId: null, category: "unclassified_tracker" } })],
    ["an unrecognized cookie", cookie("ev", { recognition: null })],
    ["an unrecognized web storage key", storage("ev", { recognition: null })],
    ["a curated unclassified category", cookie("ev", { recognition: { ...ANALYTICS, category: "unclassified_tracker" } })],
    ["the google-tag-manager exemption candidate", cookie("ev", { recognition: { ...ANALYTICS, providerId: "google-tag-manager" } })],
    ["the matomo-cloud exemption candidate", cookie("ev", { recognition: { ...ANALYTICS, providerId: "matomo-cloud" } })],
    ["a third-party request instead of storage", request("ev")],
  ])("credits nothing for %s", (_label, row) => {
    expect(evaluatePublicAuditTrackerStorageAfterRejectFindingsV1(run(row), idFor)).toEqual([]);
  });

  it("ignores a before-choice equivalent in the accept_withdraw branch when deciding persistence", () => {
    const row = cookie("ev-after");
    const groups = collectPublicAuditTrackerStorageAfterRejectGroupsV1(run(
      before(row, { evidenceRef: "ev-accept-before", branch: "accept_withdraw" }), row,
    ));
    expect(groups).toEqual([{
      findingCode: "tracking_storage_appears_after_reject", providerId: "example-analytics", evidenceRefs: ["ev-after"],
    }]);
  });

  it("produces no finding for measurements without rejected rows (regression of the before-choice rule)", () => {
    const beforeRows = [before(cookie("ev-b"))];
    expect(evaluatePublicAuditTrackerStorageAfterRejectFindingsV1(run(...beforeRows), idFor)).toEqual([]);
    expect(evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(...beforeRows), () => PERSIST_ID)).toHaveLength(1);
  });

  describe("causal validation", () => {
    const measured = [cookie("ev-after")];
    const measuredBefore = [before(cookie("ev-after"), { evidenceRef: "ev-before" }), cookie("ev-after")];
    const published = (refs: string[], phases: Record<string, string> = {}) => refs.map((evidenceRef) => ({
      evidenceRef, type: "cookie", phase: phases[evidenceRef] ?? "rejected", hostname: "tracker.example",
      recognition: { origin: "curated", providerId: "example-analytics", category: "analytics" },
    }));
    const finding = buildPublicAuditTrackerStorageAfterRejectFindingV1(APPEAR_ID, "tracking_storage_appears_after_reject", ["ev-after"]);
    const group = {
      factGroupRef: "tracker-storage-after-reject-1", causalRuleRef: PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_RULE_V1,
      findingIds: [APPEAR_ID], evidenceRefs: ["ev-after"],
    };
    const context = (changes: { finding?: object; evidence?: unknown[]; measured?: Row[]; group?: object } = {}) => ({
      run: run(...(changes.measured ?? measured)),
      findings: [{ ...finding, ...changes.finding }],
      evidence: changes.evidence ?? published(["ev-after"]),
    }) as never;
    const validate = (changes: { finding?: object; evidence?: unknown[]; measured?: Row[]; group?: object } = {}) =>
      validatePublicAuditCausalGroupV1({ ...group, ...changes.group } as never, context(changes));

    it("accepts the appearing finding when the measured rejected row proves it", () => {
      expect(validate()).toBe(true);
    });

    it("accepts the persisting finding with its before-choice equivalent", () => {
      const persistFinding = buildPublicAuditTrackerStorageAfterRejectFindingV1(PERSIST_ID, "tracking_storage_persists_after_reject", ["ev-after", "ev-before"]);
      const persistGroup = { ...group, findingIds: [PERSIST_ID], evidenceRefs: ["ev-after", "ev-before"] };
      const persistContext = {
        run: run(...measuredBefore),
        findings: [persistFinding],
        evidence: published(["ev-after", "ev-before"], { "ev-before": "before_consent" }),
      } as never;
      expect(validatePublicAuditCausalGroupV1(persistGroup, persistContext)).toBe(true);
    });

    it.each([
      ["a different severity", { finding: { severity: "critical" } }],
      ["a missing evidence reference", { finding: { evidenceRefs: [] } }],
      ["a before-choice code on the rejected phase", { finding: { findingCode: "tracking_storage_before_choice" } }],
      ["a non-rejected phase", { finding: { phase: "before_consent" } }],
      ["a non-legal classification", { finding: { classification: "technical" } }],
      ["an uncorroborated candidate", { finding: { status: "candidate", certainty: "high" } }],
      ["a published recognition that differs", { evidence: published(["ev-after"]).map((row) => ({ ...row, recognition: { origin: "curated", providerId: "other", category: "analytics" } })) }],
      ["a published hostname mismatch", { evidence: published(["ev-after"]).map((row) => ({ ...row, hostname: "other.example" })) }],
      ["a published phase different from the measured row", { evidence: published(["ev-after"]).map((row) => ({ ...row, phase: "before_consent" })) }],
      ["a measured row that is absent", { measured: [before(cookie("ev-after"))] }],
      ["a group that references another rule", { group: { causalRuleRef: "tls_certificate_failure_v1" } }],
    ])("does not accredit %s", (_label, changes) => {
      expect(validate(changes as never)).toBe(false);
    });
  });

  describe("publishability with the legal basis", () => {
    it("composes a publishable legal finding with its consequence and a rubric score of 50", () => {
      const refs = ["ev-after"];
      const findings = parsePublicAuditFindingsV1(
        [buildPublicAuditTrackerStorageAfterRejectFindingV1(APPEAR_ID, "tracking_storage_appears_after_reject", refs)],
        { evidenceRefs: refs, sourceRefs: ["es-lssi"] },
      );
      const consequences = parsePublicAuditPublishedLegalConsequencesV1(
        [buildPublicAuditTrackerStorageAfterRejectLegalConsequenceV1(APPEAR_ID)],
        findings,
        [...PUBLIC_AUDIT_SOURCES_V2.sources],
      );
      expect(consequences[0]).toMatchObject({
        conductCode: "tracker_storage_after_reject",
        provisions: [expect.objectContaining({
          lawCode: "es-lssi", version: "es-lssi-v1", article: "38.4.g", competentAuthority: expect.objectContaining({ code: "aepd" }),
          sanction: expect.objectContaining({ currency: "EUR", minimumAmount: null, maximumAmount: 30000 }),
        })],
      });
      const rubric = calculatePublicAuditRubricV2({
        essentialObservationStatus: "complete",
        findings,
        factGroups: [{ factGroupRef: "tracker-storage-after-reject-1", findingIds: [APPEAR_ID], evidenceRefs: refs }],
        evidenceRefs: refs,
        sourceRefs: ["es-lssi"],
      });
      expect(rubric).toMatchObject({ score: 50, severityCaps: [{ severity: "grave", maximum: 50 }] });
    });
  });
});

describe("tracker storage after reject: purpose not determined", () => {
  const HOTJAR = { catalogVersion: "privacy-tracker-catalog-v1", origin: "curated", providerId: "hotjar", category: "heatmap" };

  it("does not accredit the Hotjar survey state keys that appear after rejecting", () => {
    const rows = [
      cookie("ev-poll", { name: "_hjDonePolls", recognition: HOTJAR }),
      cookie("ev-closed", { name: "_hjClosedSurveyInvites", recognition: HOTJAR }),
      storage("ev-minimized", { keyName: "_hjMinimizedPolls", recognition: HOTJAR }),
    ];
    expect(collectPublicAuditTrackerStorageAfterRejectGroupsV1(run(...rows))).toEqual([]);
    expect(evaluatePublicAuditTrackerStorageAfterRejectFindingsV1(run(...rows), idFor)).toEqual([]);
  });

  it.each(["_hjCookieTest", "_hjTLDTest"])(
    "accredits the Hotjar technical check cookie %s that appears after rejecting",
    (name) => {
      expect(collectPublicAuditTrackerStorageAfterRejectGroupsV1(run(cookie("ev-check", { name, recognition: HOTJAR })))).toEqual([{
        findingCode: "tracking_storage_appears_after_reject", providerId: "hotjar", evidenceRefs: ["ev-check"],
      }]);
    },
  );

  it.each(["_hjLocalStorageTest", "_hjSessionStorageTest"])(
    "accredits the Hotjar technical check key %s that appears after rejecting",
    (keyName) => {
      expect(collectPublicAuditTrackerStorageAfterRejectGroupsV1(run(storage("ev-key", { keyName, recognition: HOTJAR })))).toEqual([{
        findingCode: "tracking_storage_appears_after_reject", providerId: "hotjar", evidenceRefs: ["ev-key"],
      }]);
    },
  );

  it("accredits a Hotjar identifier cookie that appears after rejecting and cites it with the technical check row", () => {
    const rows = [
      cookie("ev-test", { name: "_hjCookieTest", recognition: HOTJAR }),
      cookie("ev-track", { name: "_hjSessionUser_123", recognition: HOTJAR }),
    ];
    expect(collectPublicAuditTrackerStorageAfterRejectGroupsV1(run(...rows))).toEqual([{
      findingCode: "tracking_storage_appears_after_reject", providerId: "hotjar", evidenceRefs: ["ev-test", "ev-track"],
    }]);
  });

  it("does not exclude a technical check name recognized under another provider", () => {
    const groups = collectPublicAuditTrackerStorageAfterRejectGroupsV1(run(
      cookie("ev-other", { name: "_hjCookieTest", recognition: ANALYTICS }),
    ));
    expect(groups).toEqual([{
      findingCode: "tracking_storage_appears_after_reject", providerId: "example-analytics", evidenceRefs: ["ev-other"],
    }]);
  });

  it("accredits the Hotjar check cookie as persisting when it was measured before the choice and after rejecting", () => {
    const groups = collectPublicAuditTrackerStorageAfterRejectGroupsV1(run(
      before(cookie("ev-test-before", { name: "_hjCookieTest", recognition: HOTJAR })),
      cookie("ev-test", { name: "_hjCookieTest", recognition: HOTJAR }),
    ));
    expect(groups).toEqual([{
      findingCode: "tracking_storage_persists_after_reject", providerId: "hotjar", evidenceRefs: ["ev-test", "ev-test-before"],
    }]);
  });

  it("accredits the Hotjar sessionStorage test key when it persists after rejecting", () => {
    const groups = collectPublicAuditTrackerStorageAfterRejectGroupsV1(run(
      before(storage("ev-session-before", { storageKind: "session_storage", keyName: "_hjSessionStorageTest", recognition: HOTJAR })),
      storage("ev-session", { storageKind: "session_storage", keyName: "_hjSessionStorageTest", recognition: HOTJAR }),
    ));
    expect(groups).toEqual([{
      findingCode: "tracking_storage_persists_after_reject", providerId: "hotjar", evidenceRefs: ["ev-session", "ev-session-before"],
    }]);
  });

  it("matches the survey state names case-insensitively", () => {
    const rows = [cookie("ev-upper", { name: "_HJDONEPOLLS", recognition: HOTJAR })];
    expect(evaluatePublicAuditTrackerStorageAfterRejectFindingsV1(run(...rows), idFor)).toEqual([]);
  });
});
