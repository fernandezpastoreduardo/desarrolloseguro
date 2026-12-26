import { describe, expect, it } from "vitest";

import { processorResultRejectionOf } from "./public-audit-processor-result-rejection-v2.js";

const claim = {
  jobId: "11111111-1111-4111-8111-111111111111",
  hostname: "example.com",
  profileVersion: "public-audit-v1",
  targetUrl: "https://example.com/",
};
const at = "2026-12-11T12:00:00.000Z";
const runId = "22222222-2222-4222-8222-222222222222";
const requestId = "33333333-3333-4333-8333-333333333333";
const reportId = "44444444-4444-4444-8444-444444444444";

function result() {
  const shared = { runId, hostname: claim.hostname, profileVersion: claim.profileVersion, status: "incomplete" };
  return {
    outcome: "incomplete", analysisId: claim.jobId, runId, requestId, reportId,
    captureFacts: { contractVersion: 2, analysisId: claim.jobId, runId, requestId, requestedHostname: claim.hostname },
    run: { policyVersion: "public-audit-run-v2", ...shared, startedAt: at, completedAt: at },
    report: { policyVersion: "public-audit-published-report-v2", reportId, ...shared, startedAt: at, completedAt: at },
    requestedUrl404Context: {
      requestId, targetUrl: claim.targetUrl,
      openedTargetUrls: { reject: claim.targetUrl, accept_withdraw: claim.targetUrl },
    },
  };
}

describe("processorResultRejectionOf", () => {
  it("accepts a well formed result", () => {
    expect(processorResultRejectionOf(result(), claim)).toBeNull();
  });

  it.each([
    ["browserDiagnostic", { browserDiagnostic: { codes: ["Cookie _ga=valor"] } }],
    ["consentDiagnosis", { consentDiagnosis: { codes: ["Cookie _ga=valor"], decision: null } }],
    ["resultKeys", { extra: "valor de página" }],
    ["resultIds", { runId: claim.jobId }],
    ["requestedUrl404Context", { requestedUrl404Context: {} }],
    ["captureFacts", { captureFacts: {} }],
    ["run", { run: {} }],
    ["report", { report: {} }],
    ["transparencyUnmeasured", { transparencyUnmeasured: ["valor de página"] }],
    ["visualEvidence", { visualEvidence: [] }],
    ["clarityEvidence", { clarityEvidence: [] }],
  ])("names the rejected part %s without echoing its value", (rejection, change) => {
    expect(processorResultRejectionOf({ ...result(), ...change }, claim)).toBe(rejection);
  });

  it("accepts a valid diagnosis on a complete result", () => {
    const complete = result();
    const aggregate = {
      ...complete, outcome: "ready_for_persistence",
      run: { ...complete.run, status: "complete" }, report: { ...complete.report, status: "complete" },
      browserDiagnostic: { codes: ["after_reject_control_not_found"] },
    };
    expect(processorResultRejectionOf(aggregate, claim)).toBeNull();
  });

  it.each([["clarityBeforeChoice"], ["beforeChoiceConnections"]])("accepts sealed evidence with %s", (block) => {
    const base = result();
    const row = {
      control: "P6", evidenceRef: "e", load: 1, sequence: 1, observedAt: at, bodySha256: "0", result: "blocked",
      iv: "i", authTag: "t", ciphertext: "c",
    };
    const sealed = { ...base, report: { ...base.report, [block]: {} }, clarityEvidence: [row] };
    expect(processorResultRejectionOf(sealed, claim)).toBeNull();
  });

  it("names the failed outcome shape", () => {
    expect(processorResultRejectionOf({ outcome: "failed", analysisId: claim.jobId }, claim)).toBe("failureShape");
    expect(processorResultRejectionOf(null, claim)).toBe("analysisId");
  });
});
