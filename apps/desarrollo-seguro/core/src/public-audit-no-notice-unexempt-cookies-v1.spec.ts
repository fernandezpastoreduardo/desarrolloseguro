import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { validatePublicAuditCausalGroupV1 } from "./public-audit-causal-validation-v1.js";
import {
  collectPublicAuditNoNoticeEvidenceRefsV1,
  PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_FINDING_CODE_V1,
  PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_RULE_V1,
} from "./public-audit-no-notice-unexempt-cookies-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

const AT = "2026-12-10T10:00:00.000Z";
const FINDING_ID = "11111111-1111-4111-8111-111111111111";
const ANALYTICS = { catalogVersion: "privacy-tracker-catalog-v1", origin: "curated", providerId: "example-analytics", category: "analytics" };
const ADS = { catalogVersion: "privacy-tracker-catalog-v1", origin: "curated", providerId: "example-ads", category: "advertising" };

type Row = Record<string, unknown> & { evidenceRef: string; kind: string };

const cookie = (evidenceRef: string, changes: Record<string, unknown> = {}): Row => ({
  kind: "cookie", evidenceRef, branch: "reject", phase: "before_consent", checkpoint: "initial", observedAt: AT,
  hostname: "tracker.example", name: "_ta", recognition: ANALYTICS, ...changes,
});
const run = (...evidence: Row[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;

describe("no notice unexempt cookies rule: evidence", () => {
  it("groups the rows of every provider once, in provider order, without repeating a row", () => {
    const rows = [
      cookie("ev-ads", { recognition: ADS }),
      cookie("ev-a"),
      cookie("ev-a", { branch: "accept_withdraw" }),
    ];
    expect(collectPublicAuditNoNoticeEvidenceRefsV1(run(...rows))).toEqual(["ev-ads", "ev-a"]);
  });

  it("collects nothing from rows the catalog does not recognize or that are not before the choice", () => {
    const rows = [
      cookie("ev-seed", { recognition: { ...ANALYTICS, origin: "seed", providerId: null, category: "unclassified_tracker" } }),
      cookie("ev-null", { recognition: null }),
      cookie("ev-late", { phase: "rejected" }),
    ];
    expect(collectPublicAuditNoNoticeEvidenceRefsV1(run(...rows))).toEqual([]);
  });
});

describe("no notice unexempt cookies rule: causal validation", () => {
  const measured = [cookie("ev-a"), cookie("ev-b", { recognition: ADS, hostname: "ads.example" })];
  const published = (refs: string[]) => refs.map((evidenceRef) => ({
    evidenceRef, type: "cookie", phase: "before_consent",
    hostname: evidenceRef === "ev-b" ? "ads.example" : "tracker.example",
    recognition: evidenceRef === "ev-b"
      ? { origin: "curated", providerId: "example-ads", category: "advertising" }
      : { origin: "curated", providerId: "example-analytics", category: "analytics" },
  }));
  const finding = {
    findingId: FINDING_ID,
    findingCode: PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_FINDING_CODE_V1,
    classification: "legal", phase: "before_consent", status: "accredited", severity: "grave", certainty: "confirmed",
    evidenceRefs: ["ev-a", "ev-b"], sourceRefs: ["es-lssi"], legalBasisRefs: ["es-lssi"],
  };
  const group = {
    factGroupRef: "no-notice-1", causalRuleRef: PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_RULE_V1,
    findingIds: [FINDING_ID], evidenceRefs: ["ev-a", "ev-b"],
  };
  const context = (changes: { finding?: object; evidence?: unknown[]; measured?: Row[] } = {}) => ({
    run: run(...(changes.measured ?? measured)),
    findings: [{ ...finding, ...changes.finding }],
    evidence: changes.evidence ?? published(["ev-a", "ev-b"]),
  }) as never;

  it("is registered in the causal allowlist", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_RULE_V1);
  });

  it("accepts one finding that cites every measured unexempt row", () => {
    expect(validatePublicAuditCausalGroupV1(group, context())).toBe(true);
  });

  it.each([
    ["a missing evidence reference", { finding: { evidenceRefs: ["ev-a"] } }],
    ["an extra evidence reference", { finding: { evidenceRefs: ["ev-a", "ev-b", "ev-c"] } }],
    ["a lower severity", { finding: { severity: "high" } }],
    ["a non-legal classification", { finding: { classification: "technical" } }],
    ["a candidate status", { finding: { status: "candidate", certainty: "possible" } }],
    ["a later phase", { finding: { phase: "rejected" } }],
    ["another legal source", { finding: { sourceRefs: ["other"] } }],
    ["no legal basis", { finding: { legalBasisRefs: [] } }],
    ["a different published recognition", { evidence: published(["ev-a", "ev-b"]).map((row) => ({ ...row, recognition: { origin: "curated", providerId: "other", category: "analytics" } })) }],
    ["a published hostname mismatch", { evidence: published(["ev-a", "ev-b"]).map((row) => ({ ...row, hostname: "other.example" })) }],
    ["an unpublished row", { evidence: published(["ev-a"]) }],
    ["a measurement without unexempt rows", { measured: [cookie("ev-a", { recognition: null }), cookie("ev-b", { recognition: null })] }],
    ["a measured row that is not a before-choice row", { measured: [cookie("ev-a"), cookie("ev-b", { recognition: ADS, hostname: "ads.example", phase: "rejected" })] }],
  ])("does not accredit %s", (_label, changes) => {
    expect(validatePublicAuditCausalGroupV1(group, context(changes as never))).toBe(false);
  });

  it("rejects a group that cites two findings", () => {
    expect(validatePublicAuditCausalGroupV1({ ...group, findingIds: [FINDING_ID, "other"] }, context())).toBe(false);
  });
});
