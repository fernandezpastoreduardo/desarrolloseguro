import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { validatePublicAuditCausalGroupV1 } from "./public-audit-causal-validation-v1.js";
import { parsePublicAuditFindingsV1 } from "./public-audit-findings-v1.js";
import { calculatePublicAuditRubricV2 } from "./public-audit-rubric-v2.js";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import { parsePublicAuditPublishedLegalConsequencesV1 } from "./public-audit-published-report-legal-v1.js";
import { PUBLIC_AUDIT_SOURCES_V2 } from "./public-audit-source-catalog-v2.js";
import {
  PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_FINDING_CODE_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_RULE_V1,
  buildPublicAuditTrackerStorageFindingV1,
  collectPublicAuditTrackerStorageProvidersV1,
  evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1,
} from "./public-audit-tracker-storage-before-choice-v1.js";
import {
  buildPublicAuditTrackerStorageLegalConsequenceV1,
} from "./public-audit-tracker-storage-legal-basis-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

const AT = "2026-12-10T10:00:00.000Z";
const FINDING_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_FINDING_ID = "22222222-2222-4222-8222-222222222222";
const ANALYTICS = { catalogVersion: "privacy-tracker-catalog-v1", origin: "curated", providerId: "example-analytics", category: "analytics" };
const ADS = { catalogVersion: "privacy-tracker-catalog-v1", origin: "curated", providerId: "example-ads", category: "advertising" };

type Row = Record<string, unknown> & { evidenceRef: string; kind: string };

const cookie = (evidenceRef: string, changes: Record<string, unknown> = {}): Row => ({
  kind: "cookie", evidenceRef, branch: "reject", phase: "before_consent", checkpoint: "initial", observedAt: AT,
  hostname: "tracker.example", name: "_ta", secure: true, httpOnly: false, sameSite: "lax", session: false,
  setBy: "http_response", firstParty: false, recognition: ANALYTICS, ...changes,
});
const storage = (evidenceRef: string, changes: Record<string, unknown> = {}): Row => ({
  kind: "web_storage", evidenceRef, branch: "reject", phase: "before_consent", checkpoint: "initial", observedAt: AT,
  hostname: "example.org", storageKind: "local_storage", keyName: "ta_id", recognition: ANALYTICS, ...changes,
});
const request = (evidenceRef: string): Row => ({
  kind: "third_party_request", evidenceRef, branch: "reject", phase: "before_consent", checkpoint: "initial", observedAt: AT,
  hostname: "tracker.example", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true,
  recognition: ANALYTICS,
});
const run = (...evidence: Row[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;
const idFor = (providerId: string) => providerId === "example-ads" ? OTHER_FINDING_ID : FINDING_ID;

describe("tracker storage before choice rule A", () => {
  it.each(["google-tag-manager", "matomo-cloud"])(
    "does not accredit %s, a provider whose consent exemption is not ruled out",
    (providerId) => {
      const exempt = { ...ANALYTICS, providerId };
      const rows = [cookie("ev-a", { recognition: exempt }), storage("ev-b", { recognition: exempt })];
      expect(collectPublicAuditTrackerStorageProvidersV1(run(...rows))).toEqual([]);
      expect(evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(...rows), idFor)).toEqual([]);
    },
  );

  it("still accredits other providers when an exemption candidate appears beside them", () => {
    const exempt = { ...ANALYTICS, providerId: "matomo-cloud" };
    const findings = evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(
      run(cookie("ev-a", { recognition: exempt }), cookie("ev-b", { recognition: ADS })), idFor);
    expect(findings.map((finding) => finding.evidenceRefs)).toEqual([["ev-b"]]);
  });

  it("accredits one legal finding for a curated non-necessary cookie before any choice", () => {
    const findings = evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(cookie("ev-a")), idFor);
    expect(findings).toEqual([{
      findingId: FINDING_ID,
      findingCode: "tracking_storage_before_choice",
      classification: "legal",
      phase: "before_consent",
      status: "accredited",
      severity: "grave",
      certainty: "confirmed",
      evidenceRefs: ["ev-a"],
      sourceRefs: ["es-lssi"],
      legalBasisRefs: ["es-lssi"],
    }]);
  });

  it("cites the rows of every branch that shows the same provider, one finding per provider", () => {
    const findings = evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(
      cookie("ev-reject"),
      cookie("ev-accept", { branch: "accept_withdraw" }),
      storage("ev-ads-storage", { recognition: ADS, hostname: "example.org" }),
    ), idFor);
    // Providers are ordered by providerId: "example-ads" precedes "example-analytics".
    expect(findings.map(({ findingId, evidenceRefs }) => ({ findingId, evidenceRefs }))).toEqual([
      { findingId: OTHER_FINDING_ID, evidenceRefs: ["ev-ads-storage"] },
      { findingId: FINDING_ID, evidenceRefs: ["ev-reject", "ev-accept"] },
    ]);
    expect(collectPublicAuditTrackerStorageProvidersV1(run(cookie("ev-reject")))).toEqual([
      { providerId: "example-analytics", evidenceRefs: ["ev-reject"] },
    ]);
  });

  it("accepts local storage keys and advertising or heatmap or social categories alike", () => {
    expect(evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(storage("ev-s")), idFor)).toHaveLength(1);
    for (const category of ["advertising", "heatmap", "social"]) {
      const recognition = { ...ANALYTICS, category };
      expect(evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(cookie("ev-c", { recognition })), idFor))
        .toHaveLength(1);
    }
  });

  it("counts first-party cookies recognized as tracking, since the exemption is not inferred from the domain", () => {
    expect(evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(cookie("ev-fp", { firstParty: true })), idFor))
      .toHaveLength(1);
  });

  it.each([
    ["a seed recognition", cookie("ev", { recognition: { ...ANALYTICS, origin: "seed", providerId: null, category: "unclassified_tracker" } })],
    ["an unrecognized cookie (exempt or technical)", cookie("ev", { recognition: null })],
    ["an unrecognized web storage key", storage("ev", { recognition: null })],
    ["a curated unclassified category", cookie("ev", { recognition: { ...ANALYTICS, category: "unclassified_tracker" } })],
    ["a rejected-phase cookie", cookie("ev", { phase: "rejected" })],
    ["an after-action checkpoint", cookie("ev", { checkpoint: "after_action" })],
    ["a third-party request instead of storage", request("ev")],
  ])("credits nothing for %s", (_label, row) => {
    expect(evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(row), idFor)).toEqual([]);
  });

  it("registers the rule in the causal allowlist and a stable Spanish copy", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_RULE_V1);
    expect(resolvePublicAuditFindingCopyV1(PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_FINDING_CODE_V1).title)
      .toBe("Incumplimiento legal acreditado: cookies de seguimiento antes de elegir");
  });

  describe("causal validation", () => {
    const measured = [cookie("ev-reject"), cookie("ev-accept", { branch: "accept_withdraw" })];
    const published = (refs: string[]) => refs.map((evidenceRef) => ({
      evidenceRef, type: "cookie", phase: "before_consent", hostname: "tracker.example",
      recognition: { origin: "curated", providerId: "example-analytics", category: "analytics" },
    }));
    const finding = buildPublicAuditTrackerStorageFindingV1(FINDING_ID, ["ev-reject", "ev-accept"]);
    const group = {
      factGroupRef: "tracker-storage-1", causalRuleRef: PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_RULE_V1,
      findingIds: [FINDING_ID], evidenceRefs: ["ev-reject", "ev-accept"],
    };
    const context = (changes: { finding?: object; evidence?: unknown[]; measured?: Row[] } = {}) => ({
      run: run(...(changes.measured ?? measured)),
      findings: [{ ...finding, ...changes.finding }],
      evidence: changes.evidence ?? published(["ev-reject", "ev-accept"]),
    }) as never;

    it("accepts the finding when the measured rows of one provider prove it", () => {
      expect(validatePublicAuditCausalGroupV1(group, context())).toBe(true);
    });

    it.each([
      ["a different severity", { finding: { severity: "critical" } }],
      ["a missing evidence reference", { finding: { evidenceRefs: ["ev-reject"] } }],
      ["a non-legal classification", { finding: { classification: "technical", legalBasisRefs: [] } }],
      ["an uncorroborated candidate", { finding: { status: "candidate", certainty: "high" } }],
      ["a different published recognition", { evidence: published(["ev-reject", "ev-accept"]).map((row) => ({ ...row, recognition: { origin: "curated", providerId: "other", category: "analytics" } })) }],
      ["a published hostname mismatch", { evidence: published(["ev-reject", "ev-accept"]).map((row) => ({ ...row, hostname: "other.example" })) }],
      ["a measured row that is not in the measurements", { measured: [cookie("ev-reject")] }],
      ["a measured row with a different phase", { measured: [cookie("ev-reject"), cookie("ev-accept", { phase: "rejected" })] }],
    ])("does not accredit %s", (_label, changes) => {
      expect(validatePublicAuditCausalGroupV1(group, context(changes as never))).toBe(false);
    });

    it("rejects a group that references another rule", () => {
      expect(validatePublicAuditCausalGroupV1({ ...group, causalRuleRef: "tls_certificate_failure_v1" }, context())).toBe(false);
    });
  });

  describe("publishability with the legal basis", () => {
    it("composes a publishable legal finding with its consequence, rubric score and copy", () => {
      const refs = ["ev-reject"];
      const findings = parsePublicAuditFindingsV1(
        [buildPublicAuditTrackerStorageFindingV1(FINDING_ID, refs)],
        { evidenceRefs: refs, sourceRefs: ["es-lssi"] },
      );
      const sources = [...PUBLIC_AUDIT_SOURCES_V2.sources];

      const consequences = parsePublicAuditPublishedLegalConsequencesV1(
        [buildPublicAuditTrackerStorageLegalConsequenceV1(FINDING_ID)],
        findings,
        sources,
      );
      expect(consequences[0]?.provisions[0]).toMatchObject({
        lawCode: "es-lssi", version: "es-lssi-v1", article: "38.4.g", competentAuthority: { code: "aepd" },
        sanction: { currency: "EUR", minimumAmount: null, maximumAmount: 30000, percentageOfTurnover: null },
      });

      const rubric = calculatePublicAuditRubricV2({
        essentialObservationStatus: "complete",
        findings,
        factGroups: [{ factGroupRef: "tracker-storage-1", findingIds: [FINDING_ID], evidenceRefs: refs }],
        evidenceRefs: refs,
        sourceRefs: ["es-lssi"],
      });
      expect(rubric).toMatchObject({
        score: 50,
        severityCaps: [{ factGroupRef: "tracker-storage-1", severity: "grave", maximum: 50 }],
      });
    });

    it("fails closed when an accredited legal finding has no consequence", () => {
      const refs = ["ev-reject"];
      const findings = parsePublicAuditFindingsV1(
        [buildPublicAuditTrackerStorageFindingV1(FINDING_ID, refs)],
        { evidenceRefs: refs, sourceRefs: ["es-lssi"] },
      );
      expect(() => parsePublicAuditPublishedLegalConsequencesV1([], findings, [...PUBLIC_AUDIT_SOURCES_V2.sources]))
        .toThrow("public_audit_published_legal_consequences_invalid");
    });
  });
});


describe("tracker storage before choice rule A: purpose not determined", () => {
  const HOTJAR = { catalogVersion: "privacy-tracker-catalog-v1", origin: "curated", providerId: "hotjar", category: "heatmap" };

  it.each(["_hjCookieTest", "_hjTLDTest"])(
    "accredits the Hotjar technical check cookie %s: it is not necessary and generates a finding",
    (name) => {
      const rows = [cookie("ev-check", { name, recognition: HOTJAR, hostname: "example.com" })];
      expect(collectPublicAuditTrackerStorageProvidersV1(run(...rows))).toEqual([{ providerId: "hotjar", evidenceRefs: ["ev-check"] }]);
      expect(evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(...rows), idFor)).toHaveLength(1);
    },
  );

  it.each(["_hjLocalStorageTest", "_hjSessionStorageTest"])(
    "accredits the Hotjar technical check key %s in web storage",
    (keyName) => {
      const rows = [storage("ev-key", { keyName, recognition: HOTJAR })];
      const findings = evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(...rows), idFor);
      expect(findings.map((finding) => finding.evidenceRefs)).toEqual([["ev-key"]]);
    },
  );

  it("does not accredit the Hotjar survey state keys", () => {
    const rows = [
      cookie("ev-1", { name: "_hjClosedSurveyInvites", recognition: HOTJAR }),
      cookie("ev-2", { name: "_hjDonePolls", recognition: HOTJAR }),
      storage("ev-3", { keyName: "_hjMinimizedPolls", recognition: HOTJAR }),
    ];
    expect(collectPublicAuditTrackerStorageProvidersV1(run(...rows))).toEqual([]);
    expect(evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(...rows), idFor)).toEqual([]);
  });

  it("accredits a Hotjar identifier cookie and cites the survey-free Hotjar rows of the provider together", () => {
    const rows = [
      cookie("ev-test", { name: "_hjCookieTest", recognition: HOTJAR }),
      cookie("ev-track", { name: "_hjSessionUser_123", recognition: HOTJAR }),
      cookie("ev-poll", { name: "_hjDonePolls", recognition: HOTJAR }),
    ];
    const findings = evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(...rows), idFor);
    expect(findings.map((finding) => finding.evidenceRefs)).toEqual([["ev-test", "ev-track"]]);
  });

  it("accredits a Hotjar identifier cookie alone", () => {
    const findings = evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(
      run(cookie("ev-track", { name: "_hjSessionUser_123", recognition: HOTJAR })), idFor);
    expect(findings).toHaveLength(1);
  });

  it("does not exclude a technical check name recognized under another provider", () => {
    const findings = evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(
      run(cookie("ev-other", { name: "_hjCookieTest", recognition: ANALYTICS })), idFor);
    expect(findings.map((finding) => finding.evidenceRefs)).toEqual([["ev-other"]]);
  });

  it("matches the survey state names case-insensitively", () => {
    const rows = [cookie("ev-upper", { name: "_HJDONEPOLLS", recognition: HOTJAR })];
    expect(evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run(...rows), idFor)).toEqual([]);
  });

  it("accredits the Hotjar sessionStorage test key when it is the only Hotjar row", () => {
    const rows = [storage("ev-session", { storageKind: "session_storage", keyName: "_hjSessionStorageTest", recognition: HOTJAR })];
    expect(collectPublicAuditTrackerStorageProvidersV1(run(...rows))).toEqual([{ providerId: "hotjar", evidenceRefs: ["ev-session"] }]);
  });
});
