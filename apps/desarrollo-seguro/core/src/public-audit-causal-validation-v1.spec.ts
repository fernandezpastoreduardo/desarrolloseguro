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
  admission?: Record<string, unknown>;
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
    expect(validation.causalRuleRefs).toEqual(["requested_url_unavailable_404_v1", "tls_certificate_failure_v1", "security_header_absent_v1", "cookie_flag_absent_v1", "http_server_error_v1", "dns_no_public_address_v1", "tracker_storage_before_choice_v1", "tracker_storage_after_reject_v1", "tracker_request_after_reject_v1", "tracker_identifier_after_reject_v1", "tracker_identifier_before_choice_v1", "tracker_identifier_candidate_before_choice_v1", "tracker_identifier_accredited_after_reject_v1", "no_notice_unexempt_cookies_before_choice_v1"]);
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

  it("fails closed when the exact admitted URL context is absent or mismatched", () => {
    const base = context() as unknown as Record<string, unknown>;
    expect(validatePublicAuditCausalGroupV1(GROUP, { ...base, requestedUrl404Context: undefined } as never))
      .toBe(false);
    expect(validatePublicAuditCausalGroupV1(GROUP, {
      ...base,
      requestedUrl404Context: {
        requestId: "99999999-9999-4999-8999-999999999999",
        targetUrl: "https://example.org/account",
        openedTargetUrls: { reject: "https://example.org/account", accept_withdraw: "https://example.org/account" },
      },
    } as never)).toBe(false);
  });

  it("validates a terminal 404 after a correlated HTTP redirect", () => {
    type TestFixture = {
      run: {
        navigationEvents: { requestedNavigations: Array<Record<string, unknown>>; redirectChain: Array<Record<string, unknown>> };
        deterministicMeasurements: { evidence: Array<Record<string, unknown>> };
      };
      findings: Array<Record<string, unknown>>;
      evidence: Array<Record<string, unknown>>;
    };
    const fixture = context() as unknown as TestFixture;
    const ref = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const baseline = fixture.run.navigationEvents.requestedNavigations[0]!;
    baseline.finalHostname = "landing.example.org";
    baseline.requestedDocumentStatusCode = 302;
    fixture.run.navigationEvents.redirectChain.push({
      navigationId: baseline.navigationId,
      branch: "reject",
      phase: "before_consent",
      checkpoint: "initial",
      sequence: 1,
      observedAt: "2026-12-10T10:00:00.000Z",
      fromHostname: HOST,
      fromScheme: "https",
      toHostname: "landing.example.org",
      toScheme: "https",
      statusCode: 302,
      destinationStatusCode: 404,
      destinationObservedAt: "2026-12-10T10:00:01.000Z",
    });
    fixture.run.deterministicMeasurements.evidence = [{
      evidenceRef: ref,
      kind: "http",
      phase: "before_consent",
      observedAt: "2026-12-10T10:00:01.000Z",
      branch: "reject",
      checkpoint: "initial",
      hostname: "landing.example.org",
      scheme: "https",
      transition: "redirect_destination",
      redirectSourceSequence: 1,
      documentSequence: 1,
      requestSequence: 2,
      resourceType: "document",
      responseOutcome: "completed",
      statusCode: 404,
    }];
    fixture.evidence = [{
      evidenceRef: ref,
      type: "network",
      phase: "before_consent",
      observedAt: "2026-12-10T10:00:01.000Z",
      hostname: "landing.example.org",
      resourceType: "document",
      outcome: "completed",
      statusCode: 404,
    }];
    fixture.findings[0]!.evidenceRefs = [ref];
    const group = { ...GROUP, evidenceRefs: [ref] };

    expect(validatePublicAuditCausalGroupV1(group, fixture as never)).toBe(true);
  });
});

function context(changes: ContextChanges = {}) {
  const finding = {
    findingId: FINDING_ID,
    findingCode: "requested_url_unavailable_404",
    classification: "technical",
    phase: "before_consent",
    status: "accredited",
    severity: "moderate",
    certainty: "confirmed",
    evidenceRefs: [EVIDENCE_REF],
    ...changes.finding,
  };
  const evidence = {
    evidenceRef: EVIDENCE_REF,
    type: "network",
    phase: "before_consent",
    observedAt: "2026-12-10T10:00:00.000Z",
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
    observedAt: "2026-12-10T10:00:00.000Z",
    branch: "reject",
    checkpoint: "initial",
    hostname: HOST,
    scheme: "https",
    transition: "initial",
    documentSequence: 1,
    requestSequence: 1,
    resourceType: "document",
    responseOutcome: "completed",
    statusCode: 404,
    ...changes.measured,
  };
  return {
    run: {
      policyVersion: "public-audit-run-v2",
      runId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      hostname: HOST,
      navigationEvents: {
        requestedNavigations: ["reject", "accept_withdraw"].map((branch) => ({
          navigationId: branch === "reject" ? "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" : "ffffffff-ffff-4fff-8fff-ffffffffffff",
          branch,
          phase: "before_consent",
          checkpoint: "initial",
          requestedDocumentHostname: HOST,
          requestedDocumentStatusCode: branch === "reject" ? 404 : 200,
          requestedDocumentObservedAt: "2026-12-10T10:00:00.000Z",
          requestedDocumentScheme: "https",
          finalHostname: HOST,
          finalScheme: "https",
        })),
        redirectChain: [],
        documentNavigations: [],
      },
      deterministicMeasurements: {
        policyVersion: "public-audit-deterministic-measurements-v1",
        requestId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        evidence: [measurement],
      },
    },
    findings: [finding],
    evidence: [evidence],
    dataFlows: [],
    sources: [],
    requestedUrl404Context: {
      requestId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      targetUrl: "https://example.org/account",
      openedTargetUrls: { reject: "https://example.org/account", accept_withdraw: "https://example.org/account" },
      ...changes.admission,
    },
  } as never;
}

function merge<T extends object>(base: T, overrides: Record<string, unknown> | undefined): T {
  return overrides ? { ...base, ...overrides } : base;
}

describe("public audit causal validation v1 for absent security headers", () => {
  const measured = { kind: "headers", evidenceRef: EVIDENCE_REF, hostname: HOST, branch: "reject", phase: "before_consent",
    checkpoint: "initial", hsts: false, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true };
  const finding = { findingId: FINDING_ID, findingCode: "security_header_hsts_absent", classification: "technical",
    phase: "before_consent", status: "accredited", severity: "moderate", certainty: "confirmed",
    evidenceRefs: [EVIDENCE_REF], sourceRefs: [], legalBasisRefs: [] };
  const group = { factGroupRef: "security-header-1", causalRuleRef: "security_header_absent_v1",
    findingIds: [FINDING_ID], evidenceRefs: [EVIDENCE_REF] };
  const context = (changes: { finding?: object; published?: object; measured?: object } = {}) => ({
    findings: [{ ...finding, ...changes.finding }],
    evidence: [{ evidenceRef: EVIDENCE_REF, type: "headers", phase: "before_consent", hostname: HOST, ...changes.published }],
    run: { hostname: HOST, deterministicMeasurements: { evidence: [{ ...measured, ...changes.measured }] } },
  }) as never;

  it("accepts a finding the measured headers prove", () => {
    expect(validatePublicAuditCausalGroupV1(group as never, context())).toBe(true);
  });

  it.each([
    ["a header that was actually present", { measured: { hsts: true } }],
    ["a wrong severity", { finding: { severity: "grave" } }],
    ["a legal classification", { finding: { classification: "legal" } }],
    ["another evidence type", { published: { type: "tls" } }],
    ["another hostname", { published: { hostname: "other.example" } }],
    ["an unknown finding code", { finding: { findingCode: "security_header_other_absent" } }],
  ])("rejects %s", (_name, changes) => {
    expect(validatePublicAuditCausalGroupV1(group as never, context(changes))).toBe(false);
  });
});

describe("public audit causal validation v1 for a homepage 5xx", () => {
  const measured = { kind: "http", evidenceRef: EVIDENCE_REF, hostname: HOST, branch: "reject", phase: "before_consent",
    checkpoint: "initial", resourceType: "document", transition: "initial", statusCode: 503, responseOutcome: "completed" };
  const finding = { findingId: FINDING_ID, findingCode: "http_server_error", classification: "technical",
    phase: "before_consent", status: "accredited", severity: "moderate", certainty: "confirmed",
    evidenceRefs: [EVIDENCE_REF], sourceRefs: [], legalBasisRefs: [] };
  const group = { factGroupRef: "http-server-error-1", causalRuleRef: "http_server_error_v1",
    findingIds: [FINDING_ID], evidenceRefs: [EVIDENCE_REF] };
  const context = (changes: { finding?: object; published?: object; measured?: object } = {}) => ({
    findings: [{ ...finding, ...changes.finding }],
    evidence: [{ evidenceRef: EVIDENCE_REF, type: "network", phase: "before_consent", hostname: HOST, resourceType: "document", statusCode: 503, ...changes.published }],
    run: { hostname: HOST, deterministicMeasurements: { evidence: [{ ...measured, ...changes.measured }] } },
  }) as never;

  it("accepts a finding the measured 5xx proves", () => {
    expect(validatePublicAuditCausalGroupV1(group as never, context())).toBe(true);
  });

  it.each([
    ["a non-5xx measurement", { measured: { statusCode: 200 }, published: { statusCode: 200 } }],
    ["a published status that differs", { published: { statusCode: 500 } }],
    ["a wrong severity", { finding: { severity: "grave" } }],
    ["a legal classification", { finding: { classification: "legal" } }],
    ["another evidence type", { published: { type: "tls" } }],
    ["another hostname", { published: { hostname: "other.example" } }],
  ])("rejects %s", (_name, changes) => {
    expect(validatePublicAuditCausalGroupV1(group as never, context(changes))).toBe(false);
  });
});

describe("public audit causal validation v1 for non-public DNS", () => {
  const measured = { kind: "dns", evidenceRef: EVIDENCE_REF, hostname: HOST, branch: "reject", phase: "before_consent",
    checkpoint: "initial", status: "resolved", addressClass: "contains_non_public", authorization: "blocked" };
  const finding = { findingId: FINDING_ID, findingCode: "dns_no_public_address", classification: "technical",
    phase: "before_consent", status: "accredited", severity: "moderate", certainty: "confirmed",
    evidenceRefs: [EVIDENCE_REF], sourceRefs: [], legalBasisRefs: [] };
  const group = { factGroupRef: "dns-1", causalRuleRef: "dns_no_public_address_v1",
    findingIds: [FINDING_ID], evidenceRefs: [EVIDENCE_REF] };
  const context = (changes: { finding?: object; published?: object; measured?: object } = {}) => ({
    findings: [{ ...finding, ...changes.finding }],
    evidence: [{ evidenceRef: EVIDENCE_REF, type: "dns", phase: "before_consent", hostname: HOST, addressClass: "contains_non_public", ...changes.published }],
    run: { hostname: HOST, deterministicMeasurements: { evidence: [{ ...measured, ...changes.measured }] } },
  }) as never;

  it("accepts a finding the measured DNS facts prove", () => {
    expect(validatePublicAuditCausalGroupV1(group as never, context())).toBe(true);
  });

  it.each([
    ["public addresses", { measured: { addressClass: "all_public", authorization: "authorized" } }],
    ["a published class that differs", { published: { addressClass: "all_public" } }],
    ["a wrong severity", { finding: { severity: "grave" } }],
    ["a legal classification", { finding: { classification: "legal" } }],
    ["another evidence type", { published: { type: "tls" } }],
    ["another hostname", { published: { hostname: "other.example" } }],
  ])("rejects %s", (_name, changes) => {
    expect(validatePublicAuditCausalGroupV1(group as never, context(changes))).toBe(false);
  });
});

describe("public audit causal validation v1 for first-party cookie flags", () => {
  const measured = { kind: "cookie", evidenceRef: EVIDENCE_REF, hostname: HOST, branch: "reject", phase: "before_consent",
    checkpoint: "initial", name: "session", secure: false, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown",
    firstParty: true, recognition: null };
  const finding = { findingId: FINDING_ID, findingCode: "cookie_secure_flag_absent", classification: "technical",
    phase: "before_consent", status: "accredited", severity: "low", certainty: "confirmed",
    evidenceRefs: [EVIDENCE_REF], sourceRefs: [], legalBasisRefs: [] };
  const group = { factGroupRef: "cookie-flag-1", causalRuleRef: "cookie_flag_absent_v1",
    findingIds: [FINDING_ID], evidenceRefs: [EVIDENCE_REF] };
  const context = (changes: { finding?: object; published?: object; measured?: object } = {}) => ({
    findings: [{ ...finding, ...changes.finding }],
    evidence: [{ evidenceRef: EVIDENCE_REF, type: "cookie", phase: "before_consent", hostname: HOST, firstParty: true, ...changes.published }],
    run: { hostname: HOST, deterministicMeasurements: { evidence: [{ ...measured, ...changes.measured }] } },
  }) as never;

  it("accepts a finding the measured first-party cookie proves", () => {
    expect(validatePublicAuditCausalGroupV1(group as never, context())).toBe(true);
  });

  it.each([
    ["a cookie that was actually secure", { measured: { secure: true } }],
    ["a third-party cookie", { measured: { firstParty: false } }],
    ["a published third-party cookie", { published: { firstParty: false } }],
    ["a wrong severity", { finding: { severity: "moderate" } }],
    ["a legal classification", { finding: { classification: "legal" } }],
    ["another evidence type", { published: { type: "headers" } }],
    ["another hostname", { published: { hostname: "other.example" } }],
    ["an unknown finding code", { finding: { findingCode: "cookie_httponly_flag_absent" } }],
  ])("rejects %s", (_name, changes) => {
    expect(validatePublicAuditCausalGroupV1(group as never, context(changes))).toBe(false);
  });
});
