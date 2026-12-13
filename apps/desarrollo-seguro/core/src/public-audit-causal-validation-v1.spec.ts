import { describe, expect, it } from "vitest";
import {
  createPublicAuditCausalValidationV1,
  validatePublicAuditCausalGroupV1,
} from "./public-audit-causal-validation-v1.js";

const HOST = "example.org";
const EVIDENCE_REF = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const FINDING_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const GROUP = {
  factGroupRef: "requested-url-404",
  causalRuleRef: "requested_url_unavailable_404_v1",
  findingIds: [FINDING_ID],
  evidenceRefs: [EVIDENCE_REF],
};
type ContextChanges = {
  finding?: Record<string, unknown>;
  published?: Record<string, unknown>;
  measured?: Record<string, unknown>;
  group?: Record<string, unknown>;
};
const INVALID_CASES: Array<[string, ContextChanges]> = [
  ["a later document navigation", { measured: { transition: "document_navigation" } }],
  ["a redirect destination", { measured: { transition: "redirect_destination" } }],
  ["a different hostname", { published: { hostname: "other.example" } }],
  ["a non-document resource", { published: { resourceType: "image" }, measured: { resourceType: "image" } }],
  ["a failed response", { published: { outcome: "failed" }, measured: { responseOutcome: "failed" } }],
  ["a different HTTP status", { published: { statusCode: 503 }, measured: { statusCode: 503 } }],
  ["a mismatched evidence reference", { measured: { evidenceRef: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" } }],
  ["a later consent phase", { published: { phase: "rejected" }, measured: { phase: "rejected" } }],
  ["another capture branch", { measured: { branch: "accept_withdraw" } }],
  ["a noninitial checkpoint", { measured: { checkpoint: "after_action" } }],
  ["a later document sequence", { measured: { requestSequence: 2 } }],
  ["an uncorrelated candidate", { finding: { status: "candidate", certainty: "high" } }],
  ["a privacy finding", { finding: { classification: "privacy" } }],
  ["a legal finding", { finding: { classification: "legal" } }],
  ["an unknown rule", { group: { causalRuleRef: "unknown_rule_v1" } }],
];

describe("public audit causal validation v1", () => {
  it("provides the immutable versioned catalog and validates a correlated requested URL 404", () => {
    const validation = createPublicAuditCausalValidationV1();
    expect(validation.causalRuleRefs).toEqual(["requested_url_unavailable_404_v1"]);
    expect(Object.isFrozen(validation)).toBe(true);
    expect(Object.isFrozen(validation.causalRuleRefs)).toBe(true);
    expect(validation.validateCausalGroup(GROUP, context())).toBe(true);
  });

  it.each(INVALID_CASES)("does not accredit %s", (_label, changes) => {
    expect(validatePublicAuditCausalGroupV1(merge(GROUP, changes.group), context(changes))).toBe(false);
  });

  it("fails closed on malformed contexts", () => {
    expect(validatePublicAuditCausalGroupV1(GROUP, null as never)).toBe(false);
  });
});

function context(changes: ContextChanges = {}) {
  const finding = {
    findingId: FINDING_ID,
    classification: "technical",
    phase: "before_consent",
    status: "accredited",
    certainty: "confirmed",
    evidenceRefs: [EVIDENCE_REF],
    ...changes.finding,
  };
  const evidence = {
    evidenceRef: EVIDENCE_REF,
    type: "network",
    phase: "before_consent",
    hostname: HOST,
    resourceType: "document",
    outcome: "completed",
    statusCode: 404,
    ...changes.published,
  };
  const measurement = {
    evidenceRef: EVIDENCE_REF,
    kind: "http",
    phase: "before_consent",
    branch: "reject",
    checkpoint: "initial",
    hostname: HOST,
    transition: "initial",
    documentSequence: 1,
    requestSequence: 1,
    resourceType: "document",
    responseOutcome: "completed",
    statusCode: 404,
    ...changes.measured,
  };
  return {
    run: { hostname: HOST, deterministicMeasurements: { evidence: [measurement] } },
    findings: [finding],
    evidence: [evidence],
    dataFlows: [],
    sources: [],
  } as never;
}

function merge<T extends object>(base: T, overrides: Record<string, unknown> | undefined): T {
  return overrides ? { ...base, ...overrides } : base;
}
