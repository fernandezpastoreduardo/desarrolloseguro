import { describe, expect, it } from "vitest";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import {
  evaluateRequestedUrlFinalHttp404V1,
  type RequestedUrl404ContextV1,
} from "./public-audit-requested-url-404-v1.js";

const RUN_ID = "123e4567-e89b-42d3-a456-426614174220";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174222";
const FINDING_ID = "123e4567-e89b-42d3-a456-426614174223";
const TARGET_URL = "https://example.org/account?view=public";
const REQUESTED_AT = "2026-12-11T10:00:01.000Z";
const RESPONSE_AT = "2026-12-11T10:00:02.000Z";
const LANDING_AT = "2026-12-11T10:00:04.000Z";

describe("requested URL terminal HTTP 404 rule v1", () => {
  it("credits a direct 404 on the requested document without redirects", () => {
    const { run, context } = makeCase({ rejectStatus: 404, acceptStatus: 200 });

    expect(evaluateRequestedUrlFinalHttp404V1(run, context)).toMatchObject({
      findingId: FINDING_ID,
      findingCode: "requested_url_unavailable_404",
      classification: "technical",
      phase: "before_consent",
      status: "accredited",
      severity: "moderate",
      certainty: "confirmed",
      evidenceRefs: [httpRef("reject")],
      sourceRefs: [],
      legalBasisRefs: [],
    });
  });

  it("credits a terminal 404 after an observed HTTP redirect", () => {
    const { run, context } = makeCase({
      rejectStatus: 302,
      acceptStatus: 200,
      rejectRedirect: true,
    });

    expect(evaluateRequestedUrlFinalHttp404V1(run, context)?.evidenceRefs).toEqual([httpRef("reject", "landing.org")]);
  });

  it("credits a terminal 404 after an observed JavaScript document navigation", () => {
    const { run, context } = makeCase({
      rejectStatus: 200,
      acceptStatus: 200,
      rejectDocumentNavigationStatus: 404,
    });

    expect(evaluateRequestedUrlFinalHttp404V1(run, context)?.evidenceRefs).toEqual([httpRef("reject", "landing.org")]);
  });

  it("does not credit an earlier 404 superseded by a later observed 200 navigation", () => {
    const { run, context } = makeCase({
      rejectStatus: 404,
      acceptStatus: 200,
      rejectDocumentNavigationStatus: 200,
    });

    expect(evaluateRequestedUrlFinalHttp404V1(run, context)).toBeNull();
  });

  it("requires trusted exact target URL correlation for both capture branches", () => {
    const { run, context } = makeCase({ rejectStatus: 404, acceptStatus: 200 });
    const wrongOpenedUrl = {
      ...context,
      openedTargetUrls: { ...context.openedTargetUrls, accept_withdraw: "https://example.org/other" },
    };

    expect(() => evaluateRequestedUrlFinalHttp404V1(run, wrongOpenedUrl)).toThrow(
      "public_audit_requested_url_404_context_invalid",
    );
    expect(() => evaluateRequestedUrlFinalHttp404V1(run, { ...context, targetUrl: "https://example.org/other" }))
      .toThrow("public_audit_requested_url_404_context_invalid");
    expect(() => evaluateRequestedUrlFinalHttp404V1(run, { ...context, targetUrl: "https://user:secret@example.org/account" }))
      .toThrow("public_audit_requested_url_404_context_invalid");
  });

  it("does not credit a terminal 404 without a correlated HTTP evidence reference", () => {
    const { run, context } = makeCase({ rejectStatus: 404, acceptStatus: 200 });
    run.deterministicMeasurements.evidence = run.deterministicMeasurements.evidence.filter(
      (row) => row.evidenceRef !== httpRef("reject"),
    );

    expect(evaluateRequestedUrlFinalHttp404V1(run, context)).toBeNull();
  });

  it("emits one finding and deduplicated evidence refs when both branches return 404", () => {
    const { run, context } = makeCase({ rejectStatus: 404, acceptStatus: 404 });
    const finding = evaluateRequestedUrlFinalHttp404V1(run, context);

    expect(finding?.evidenceRefs).toEqual([httpRef("reject"), httpRef("accept_withdraw")]);
    expect(JSON.stringify(finding)).not.toContain("/account");
    expect(JSON.stringify(finding)).not.toContain("view=public");
  });
});

function makeCase(options: {
  rejectStatus: number;
  acceptStatus: number;
  rejectRedirect?: boolean;
  rejectDocumentNavigationStatus?: number;
}): { run: PublicAuditRunV2; context: RequestedUrl404ContextV1 } {
  const rejectId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const acceptId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const requestedNavigations = [
    requestedNavigation(
      rejectId,
      "reject",
      options.rejectRedirect || options.rejectDocumentNavigationStatus !== undefined ? "landing.org" : "example.org",
      options.rejectRedirect ? 302 : options.rejectDocumentNavigationStatus === undefined ? options.rejectStatus : 200,
      options.rejectRedirect ? REQUESTED_AT : RESPONSE_AT,
    ),
    requestedNavigation(acceptId, "accept_withdraw", "example.org", options.acceptStatus),
  ];
  const redirectChain = options.rejectRedirect ? [{
    navigationId: rejectId,
    branch: "reject",
    phase: "before_consent",
    checkpoint: "initial",
    sequence: 1,
    observedAt: REQUESTED_AT,
    fromHostname: "example.org",
    fromScheme: "https",
    toHostname: "landing.org",
    toScheme: "https",
    statusCode: 302,
    destinationStatusCode: 404,
    destinationObservedAt: LANDING_AT,
  }] : [];
  const documentNavigations = options.rejectDocumentNavigationStatus === undefined ? [] : [{
    navigationId: rejectId,
    branch: "reject",
    phase: "before_consent",
    checkpoint: "initial",
    sequence: 1,
    observedAt: REQUESTED_AT,
    responseObservedAt: LANDING_AT,
    fromHostname: "example.org",
    fromScheme: "https",
    toHostname: "landing.org",
    toScheme: "https",
    responseStatusCode: options.rejectDocumentNavigationStatus,
    initiatorType: "script",
  }];
  const evidence = [
    httpEvidence("reject", options.rejectStatus, "example.org", options.rejectRedirect ? "http_redirect" : "initial", 1, 1,
      options.rejectRedirect ? REQUESTED_AT : RESPONSE_AT, options.rejectRedirect ? "landing.org" : null),
    httpEvidence("accept_withdraw", options.acceptStatus, "example.org"),
    ...(options.rejectRedirect || options.rejectDocumentNavigationStatus !== undefined
      ? [httpEvidence(
        "reject",
        options.rejectRedirect ? 404 : options.rejectDocumentNavigationStatus!,
        "landing.org",
        options.rejectRedirect ? "redirect_destination" : "document_navigation",
        options.rejectRedirect ? 2 : 1,
        options.rejectRedirect ? 2 : 1,
        LANDING_AT,
      )]
      : []),
  ];
  const run = {
    policyVersion: "public-audit-run-v2",
    runId: RUN_ID,
    hostname: "example.org",
    deterministicMeasurements: {
      policyVersion: "public-audit-deterministic-measurements-v1",
      requestId: REQUEST_ID,
      observations: [],
      evidence,
    },
    navigationEvents: {
      navigationEventsVersion: "public-audit-navigation-events-v1",
      requestedNavigations,
      redirectChain,
      documentNavigations,
    },
  } as unknown as PublicAuditRunV2;
  return {
    run,
    context: {
      requestId: REQUEST_ID,
      targetUrl: TARGET_URL,
      openedTargetUrls: { reject: TARGET_URL, accept_withdraw: TARGET_URL },
      findingId: FINDING_ID,
    },
  };
}

function requestedNavigation(
  navigationId: string,
  branch: "reject" | "accept_withdraw",
  finalHostname: string,
  statusCode = 404,
  observedAt = RESPONSE_AT,
) {
  return {
    navigationId,
    branch,
    phase: "before_consent",
    checkpoint: "initial",
    requestedDocumentHostname: "example.org",
    requestedDocumentStatusCode: statusCode,
    requestedDocumentObservedAt: observedAt,
    requestedDocumentScheme: "https",
    finalHostname,
    finalScheme: "https",
  };
}

function httpEvidence(
  branch: "reject" | "accept_withdraw",
  statusCode: number,
  hostname: string,
  transition: "initial" | "http_redirect" | "redirect_destination" | "document_navigation" = "initial",
  documentSequence = 1,
  requestSequence = hostname === "landing.org" ? 2 : 1,
  observedAt = hostname === "landing.org" ? LANDING_AT : RESPONSE_AT,
  redirectToHostname: string | null = null,
) {
  return {
    evidenceRef: httpRef(branch, hostname),
    kind: "http" as const,
    phase: "before_consent" as const,
    observedAt,
    branch,
    checkpoint: "initial" as const,
    documentSequence,
    requestSequence,
    hostname,
    scheme: "https" as const,
    resourceType: "document" as const,
    responseOutcome: "completed" as const,
    statusCode,
    transition,
    redirectSourceSequence: transition === "redirect_destination" ? 1 : null,
    toHostname: transition === "document_navigation" ? hostname : transition === "http_redirect" ? redirectToHostname : null,
    toScheme: transition === "document_navigation" || transition === "http_redirect" ? "https" as const : null,
    initiator: transition === "document_navigation" ? "script" as const : null,
  };
}

function httpRef(branch: "reject" | "accept_withdraw", hostname?: string): string {
  if (hostname === "landing.org") return branch === "reject"
    ? "50000000-0000-4000-8000-000000000003"
    : "50000000-0000-4000-8000-000000000004";
  return branch === "reject"
    ? "50000000-0000-4000-8000-000000000001"
    : "50000000-0000-4000-8000-000000000002";
}
