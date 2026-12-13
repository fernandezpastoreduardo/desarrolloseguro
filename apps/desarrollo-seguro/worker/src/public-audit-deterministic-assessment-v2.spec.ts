import { calculatePublicAuditRubricV2 } from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import {
  createPublicAuditDeterministicAssessmentV2,
  type PublicAuditDeterministicAssessmentV2Input,
} from "./public-audit-deterministic-assessment-v2.js";

const claim = {
  jobId: "123e4567-e89b-42d3-a456-426614174030",
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  hostname: "example.org",
  profileVersion: "public-audit-v1" as const,
  targetUrl: "https://example.org/start",
  leaseToken: "123e4567-e89b-42d3-a456-426614174031",
};
const ids = {
  analysisId: claim.analysisId,
  runId: "123e4567-e89b-42d3-a456-426614174032",
  requestId: "123e4567-e89b-42d3-a456-426614174033",
  reportId: "123e4567-e89b-42d3-a456-426614174034",
  findingId: "123e4567-e89b-42d3-a456-426614174035",
};
const admission = {
  requestedUrl404Context: {
    requestId: ids.requestId,
    targetUrl: claim.targetUrl,
    openedTargetUrls: { reject: claim.targetUrl, accept_withdraw: claim.targetUrl },
  },
};
describe("public audit deterministic assessment V2", () => {
  it("accredits one terminal requested-URL 404 finding across both consent branches", async () => {
    const input = fixture({ branches: ["reject", "accept_withdraw"], statusCode: 404 });

    const result = await createPublicAuditDeterministicAssessmentV2().execute(input);

    expect(result.finalRunInput).toEqual({});
    expect(result.reportInput).toMatchObject({
      findings: [{ findingId: ids.findingId, findingCode: "requested_url_unavailable_404", status: "accredited",
        severity: "moderate", certainty: "confirmed", evidenceRefs: input.runComposition.evidence.map(({ evidenceRef }) => evidenceRef) }],
      factGroups: [{ factGroupRef: "requested-url-404", causalRuleRef: "requested_url_unavailable_404_v1",
        findingIds: [ids.findingId], evidenceRefs: input.runComposition.evidence.map(({ evidenceRef }) => evidenceRef) }],
      sources: [], legalConsequences: [], summaryCode: "accredited_findings",
    });
    const rubric = calculatePublicAuditRubricV2({
      essentialObservationStatus: "complete",
      findings: result.reportInput.findings,
      factGroups: toRubricGroups(result.reportInput.factGroups),
      evidenceRefs: input.runComposition.evidence.map(({ evidenceRef }) => evidenceRef),
      sourceRefs: [],
    });
    expect(rubric.score).toBe(92);
    expect(JSON.stringify(result)).not.toContain(claim.targetUrl);
  });

  it("uses the terminal redirect response and does not infer a 404 from the redirect itself", async () => {
    const input = fixture({ branches: ["reject"], statusCode: 404, redirect: true });

    const result = await createPublicAuditDeterministicAssessmentV2().execute(input);

    expect(result.reportInput.findings).toHaveLength(1);
    expect(result.reportInput.findings[0]?.evidenceRefs).toEqual([input.runComposition.evidence[0]?.evidenceRef]);
  });

  it("does not accredit a redirect response when its terminal response is not a 404", async () => {
    const input = fixture({ branches: ["reject"], statusCode: 302, redirect: true });

    const result = await createPublicAuditDeterministicAssessmentV2().execute(input);

    expect(result.reportInput.findings).toEqual([]);
    expect(result.reportInput.factGroups).toEqual([]);
  });

  it("keeps non-404 observations unpenalized and uses the completed summary", async () => {
    const input = fixture({ branches: ["reject", "accept_withdraw"], statusCode: 200 });

    const result = await createPublicAuditDeterministicAssessmentV2().execute(input);

    expect(result.reportInput).toMatchObject({ findings: [], factGroups: [], sources: [], legalConsequences: [], summaryCode: "audit_complete" });
    expect(calculatePublicAuditRubricV2({
      essentialObservationStatus: "complete", findings: [], factGroups: [], evidenceRefs: [], sourceRefs: [],
    }).score).toBe(100);
  });

  it("preserves an accredited 404 while withholding the numeric score for incomplete essential coverage", async () => {
    const input = fixture({ branches: ["reject"], statusCode: 404, essentialObservationStatus: "incomplete" });

    const result = await createPublicAuditDeterministicAssessmentV2().execute(input);

    expect(result.reportInput.summaryCode).toBe("audit_incomplete");
    expect(result.reportInput.findings).toHaveLength(1);
    expect(calculatePublicAuditRubricV2({
      essentialObservationStatus: "incomplete",
      findings: result.reportInput.findings,
      factGroups: toRubricGroups(result.reportInput.factGroups),
      evidenceRefs: input.runComposition.evidence.map(({ evidenceRef }) => evidenceRef),
      sourceRefs: [],
    }).score).toBeNull();
  });

  it("rejects crossed IDs, request context, and cancellation", async () => {
    const factory = createPublicAuditDeterministicAssessmentV2();
    const input = fixture({ branches: ["reject"], statusCode: 404 });

    await expect(factory.execute({ ...input, ids: { ...input.ids, runId: "123e4567-e89b-42d3-a456-426614174099" } }))
      .rejects.toThrow("public_audit_deterministic_assessment_v2_invalid");
    await expect(factory.execute({ ...input, admission: { ...admission, requestedUrl404Context: {
      ...admission.requestedUrl404Context, requestId: "123e4567-e89b-42d3-a456-426614174099",
    } } })).rejects.toThrow("public_audit_deterministic_assessment_v2_invalid");
    await expect(factory.execute({ ...input, admission: { requestedUrl404Context: {
      ...admission.requestedUrl404Context, targetUrl: "https://other.example/start",
    } } })).rejects.toThrow("public_audit_deterministic_assessment_v2_invalid");
    const controller = new AbortController();
    controller.abort();
    await expect(factory.execute({ ...input, signal: controller.signal }))
      .rejects.toThrow("public_audit_deterministic_assessment_v2_invalid");
  });
});

function toRubricGroups(groups: Array<{ factGroupRef: string; findingIds: string[]; evidenceRefs: string[] }>) {
  return groups.map(({ factGroupRef, findingIds, evidenceRefs }) => ({ factGroupRef, findingIds, evidenceRefs }));
}

function fixture(options: {
  branches: Array<"reject" | "accept_withdraw">;
  statusCode: number;
  redirect?: boolean;
  essentialObservationStatus?: "complete" | "incomplete" | "failed";
}) {
  const observedAt = "2026-12-13T10:00:02.000Z";
  const destinationHostname = options.redirect ? "landing.example.net" : claim.hostname;
  const evidence = options.branches.map((branch, index) => {
    const evidenceRef = `123e4567-e89b-52d3-a456-42661417400${index + 1}`;
    return {
      evidenceRef,
      type: "network" as const,
      phase: "before_consent" as const,
      observedAt,
      hostname: destinationHostname,
      resourceType: "document" as const,
      scheme: "https" as const,
      method: "GET" as const,
      outcome: "completed" as const,
      statusCode: options.statusCode,
      dataCategory: "network_metadata" as const,
    };
  });
  const deterministicEvidence = evidence.map((item, index) => ({
    evidenceRef: item.evidenceRef,
    kind: "http" as const,
    phase: "before_consent" as const,
    observedAt,
    branch: options.branches[index]!,
    checkpoint: "initial" as const,
    hostname: destinationHostname,
    documentSequence: 1,
    requestSequence: options.redirect ? 2 : 1,
    scheme: "https" as const,
    resourceType: "document" as const,
    responseOutcome: "completed" as const,
    statusCode: options.statusCode,
    transition: options.redirect ? "redirect_destination" as const : "initial" as const,
    redirectSourceSequence: options.redirect ? 1 : null,
    toHostname: options.redirect ? destinationHostname : null,
    toScheme: options.redirect ? "https" as const : null,
    initiator: null,
  }));
  const requestedNavigations = options.branches.map((branch) => ({
    navigationId: branch === "reject" ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    branch,
    phase: "before_consent" as const,
    checkpoint: "initial" as const,
    requestedDocumentHostname: claim.hostname,
    requestedDocumentStatusCode: options.redirect ? 302 : options.statusCode,
    requestedDocumentObservedAt: options.redirect ? "2026-12-13T10:00:01.000Z" : observedAt,
    requestedDocumentScheme: "https" as const,
    finalHostname: destinationHostname,
    finalScheme: "https" as const,
  }));
  const redirectChain = options.redirect ? options.branches.map((branch) => ({
    navigationId: branch === "reject" ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    branch,
    phase: "before_consent" as const,
    checkpoint: "initial" as const,
    sequence: 1,
    observedAt: "2026-12-13T10:00:01.000Z",
    fromHostname: claim.hostname,
    fromScheme: "https" as const,
    toHostname: destinationHostname,
    toScheme: "https" as const,
    statusCode: 302,
    destinationStatusCode: options.statusCode,
    destinationObservedAt: observedAt,
  })) : [];
  const run = {
    policyVersion: "public-audit-run-v2",
    runId: ids.runId,
    hostname: claim.hostname,
    profileVersion: claim.profileVersion,
    status: options.essentialObservationStatus === "complete" || options.essentialObservationStatus === undefined ? "complete" : "incomplete",
    coverage: { essentialObservationStatus: options.essentialObservationStatus ?? "complete" },
    deterministicMeasurements: {
      policyVersion: "public-audit-deterministic-measurements-v1",
      requestId: ids.requestId,
      evidence: deterministicEvidence,
    },
    navigationEvents: { requestedNavigations, redirectChain, documentNavigations: [] },
  };
  return {
    claim,
    ids,
    runComposition: {
      run,
      captureFacts: {},
      evidence,
      recipientObservationStatus: "unknown" as const,
      dataFlows: [] as [],
    },
    luna: { status: "completed" as const, manifest: {}, investigation: {
      action: "no_request", initialAdvisory: null, finalAdvisory: null,
      followupStatus: "not_requested", requestPending: false,
    }, modelAdvisories: [] },
    admission,
    signal: new AbortController().signal,
    reserveBytes: () => {},
  } as unknown as PublicAuditDeterministicAssessmentV2Input;
}
