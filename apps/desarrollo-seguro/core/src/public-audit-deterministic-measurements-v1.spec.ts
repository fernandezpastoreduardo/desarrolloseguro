import { describe, expect, it } from "vitest";
import {
  parsePublicAuditDeterministicMeasurementsV1,
  type PublicAuditDeterministicMeasurementsV1,
} from "./public-audit-deterministic-measurements-v1.js";
import type {
  PublicAuditCaptureDeterministicFactsV2,
  PublicAuditCaptureNetworkFactV2,
} from "./public-audit-capture-deterministic-facts-v2.js";

const START = "2026-12-11T10:00:00.000Z";
const END = "2026-12-11T10:01:00.000Z";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174222";

describe("public audit deterministic measurements v1", () => {
  it("parses baseline measurements for both branches and matches all evidence sources", () => {
    const { input, context } = validMeasurement();
    expect(parsePublicAuditDeterministicMeasurementsV1(input, context)).toEqual(input);
  });

  it("preserves a requested URL 404 as an observed HTTP response", () => {
    const { input, context } = validMeasurement();
    const parsed = parsePublicAuditDeterministicMeasurementsV1(input, context);
    const http = parsed.evidence.find((item) => item.kind === "http");
    expect(http).toMatchObject({ transition: "initial", statusCode: 404 });
    expect(parsed.observations.find((item) => item.controlId === "DS-HTTP-01"))
      .toMatchObject({ status: "observed", outcome: "observed", causeCode: null });
  });

  it.each([
    { policyVersion: "unknown" },
    { requestId: "not-a-uuid" },
    { extra: "cookie=secret" },
  ])("rejects malformed or unexpected envelope data: %o", (override) => {
    const { input, context } = validMeasurement();
    expect(() => parsePublicAuditDeterministicMeasurementsV1({ ...input, ...override }, context)).toThrow();
  });

  it("rejects duplicate refs, orphan refs and cross-phase/control references", () => {
    const { input, context } = validMeasurement();
    input.observations[0]!.evidenceRefs = [input.evidence[0]!.evidenceRef, input.evidence[0]!.evidenceRef];
    expect(() => parsePublicAuditDeterministicMeasurementsV1(input, context)).toThrow();

    const { input: orphan, context: orphanContext } = validMeasurement();
    orphan.observations[0]!.evidenceRefs[0] = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    expect(() => parsePublicAuditDeterministicMeasurementsV1(orphan, orphanContext)).toThrow();

    const { input: wrongControl, context: wrongContext } = validMeasurement();
    wrongControl.observations[0]!.controlId = "DS-TLS-01";
    expect(() => parsePublicAuditDeterministicMeasurementsV1(wrongControl, wrongContext)).toThrow();
  });

  it("rejects evidence that does not match the correlated capture facts", () => {
    const { input, context } = validMeasurement();
    const dns = input.evidence.find((item) => item.kind === "dns");
    if (dns?.kind !== "dns") throw new Error("fixture_missing_dns");
    dns.hostname = "other.example";
    expect(() => parsePublicAuditDeterministicMeasurementsV1(input, context)).toThrow();
  });

  it("requires both baseline branches and all checkpoints for observed phase results", () => {
    const { input, context } = validMeasurement();
    input.observations[0]!.evidenceRefs.pop();
    expect(() => parsePublicAuditDeterministicMeasurementsV1(input, context)).toThrow();
  });

  it("does not mark an incomplete capture source as observed", () => {
    const { input, context } = validMeasurement();
    const facts = context.facts as PublicAuditCaptureDeterministicFactsV2;
    facts.captureComplete = false;
    facts.captureCauseCode = "capture_observation_incomplete";
    facts.branches[0].phases[0]!.sources.dns = "incomplete";
    facts.branches[0].phases[0]!.causes.dns = "dns_metadata_unavailable";

    expect(() => parsePublicAuditDeterministicMeasurementsV1(input, context)).toThrow();
  });

  it("validates status, outcome, cause, timestamp and evidence cardinality", () => {
    const { input, context } = validMeasurement();
    input.observations[0]!.causeCode = "capture_timeout";
    expect(() => parsePublicAuditDeterministicMeasurementsV1(input, context)).toThrow();

    const { input: unknown, context: unknownContext } = validMeasurement();
    unknown.observations[0]!.status = "unknown";
    unknown.observations[0]!.outcome = "inconclusive";
    unknown.observations[0]!.causeCode = "capture_observation_incomplete";
    unknown.observations[0]!.observedAt = null;
    expect(parsePublicAuditDeterministicMeasurementsV1(unknown, unknownContext).observations[0]!.status)
      .toBe("unknown");

    const { input: fabricatedTime, context: fabricatedContext } = validMeasurement();
    fabricatedTime.observations[0]!.status = "unknown";
    fabricatedTime.observations[0]!.outcome = "inconclusive";
    fabricatedTime.observations[0]!.causeCode = "capture_timeout";
    fabricatedTime.observations[0]!.observedAt = "2026-12-11T10:00:20.000Z";
    expect(() => parsePublicAuditDeterministicMeasurementsV1(fabricatedTime, fabricatedContext)).toThrow();

    const { input: noRefs, context: noRefsContext } = validMeasurement();
    noRefs.observations[0]!.evidenceRefs = [];
    expect(() => parsePublicAuditDeterministicMeasurementsV1(noRefs, noRefsContext)).toThrow();
  });

  it("matches document-navigation evidence to the navigation projection and destination response", () => {
    const { input, context } = validMeasurement();
    input.evidence.push({
      evidenceRef: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      kind: "http", phase: "before_consent", observedAt: START,
      branch: "reject", checkpoint: "initial", documentSequence: 2, requestSequence: 2,
      hostname: "landing.example.org", scheme: "https", resourceType: "document",
      responseOutcome: "completed", statusCode: 200, transition: "document_navigation",
      redirectSourceSequence: null,
      toHostname: "landing.example.org", toScheme: "https", initiator: "script",
    });
    input.observations.find((item) => item.controlId === "DS-HTTP-01")!.evidenceRefs.push(
      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );

    const facts = context.facts as PublicAuditCaptureDeterministicFactsV2;
    facts.branches[0].phases[0]!.events.push(networkEvent({
      branch: "reject", sequence: 2, phase: "before_consent", checkpoint: "initial",
      hostname: "landing.example.org", statusCode: 200, observedAt: START,
      documentSequence: 2,
    }));
    const navigationEvents = context.navigationEvents as {
      requestedNavigations: Array<{ finalHostname: string | null; finalScheme: string | null }>;
      documentNavigations: unknown[];
    };
    navigationEvents.requestedNavigations[0]!.finalHostname = "landing.example.org";
    navigationEvents.requestedNavigations[0]!.finalScheme = "https";
    navigationEvents.documentNavigations.push({
      navigationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", branch: "reject", phase: "before_consent",
      checkpoint: "initial", sequence: 2, observedAt: START, responseObservedAt: START,
      fromHostname: "example.org", fromScheme: "https",
      toHostname: "landing.example.org", toScheme: "https", responseStatusCode: 200, initiatorType: "script",
    });

    expect(parsePublicAuditDeterministicMeasurementsV1(input, context).evidence.at(-1)?.kind).toBe("http");
  });

  it("binds redirect destination evidence to its exact followed source response", () => {
    const { input, context } = validMeasurement();
    const source = networkEvent({ branch: "reject", sequence: 2, phase: "before_consent", checkpoint: "initial",
      hostname: "example.org", statusCode: 302, observedAt: START, documentSequence: 1 });
    source.redirect = { toHostname: "landing.example.org", toScheme: "https", followed: true };
    const destination = networkEvent({ branch: "reject", sequence: 3, phase: "before_consent", checkpoint: "initial",
      hostname: "landing.example.org", statusCode: 404, observedAt: START, documentSequence: 1 });
    const facts = context.facts as PublicAuditCaptureDeterministicFactsV2;
    facts.branches[0].phases[0]!.events.push(source, destination);
    input.evidence.push({
      evidenceRef: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", kind: "http", phase: "before_consent",
      observedAt: START, branch: "reject", checkpoint: "initial", hostname: "example.org",
      documentSequence: 1, requestSequence: 2, scheme: "https", resourceType: "document",
      responseOutcome: "completed", statusCode: 302, transition: "http_redirect",
      redirectSourceSequence: null, toHostname: "landing.example.org", toScheme: "https", initiator: null,
    }, {
      evidenceRef: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", kind: "http", phase: "before_consent",
      observedAt: START, branch: "reject", checkpoint: "initial", hostname: "landing.example.org",
      documentSequence: 1, requestSequence: 3, scheme: "https", resourceType: "document",
      responseOutcome: "completed", statusCode: 404, transition: "redirect_destination",
      redirectSourceSequence: 2, toHostname: null, toScheme: null, initiator: null,
    });
    expect(parsePublicAuditDeterministicMeasurementsV1(input, context).evidence.at(-1)).toMatchObject({
      transition: "redirect_destination", requestSequence: 3, redirectSourceSequence: 2, statusCode: 404,
    });
  });

  it("rejects redirect destination evidence bound to a different source or destination", () => {
    const { input, context } = validMeasurement();
    const source = networkEvent({ branch: "reject", sequence: 2, phase: "before_consent", checkpoint: "initial",
      hostname: "example.org", statusCode: 302, observedAt: START, documentSequence: 1 });
    source.redirect = { toHostname: "landing.example.org", toScheme: "https", followed: true };
    const destination = networkEvent({ branch: "reject", sequence: 3, phase: "before_consent", checkpoint: "initial",
      hostname: "landing.example.org", statusCode: 404, observedAt: START, documentSequence: 1 });
    (context.facts as PublicAuditCaptureDeterministicFactsV2).branches[0].phases[0]!.events.push(source, destination);
    input.evidence.push({
      evidenceRef: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", kind: "http", phase: "before_consent",
      observedAt: START, branch: "reject", checkpoint: "initial", hostname: "landing.example.org",
      documentSequence: 1, requestSequence: 3, scheme: "https", resourceType: "document",
      responseOutcome: "completed", statusCode: 404, transition: "redirect_destination",
      redirectSourceSequence: 1, toHostname: null, toScheme: null, initiator: null,
    });
    expect(() => parsePublicAuditDeterministicMeasurementsV1(input, context)).toThrow();
  });

  it.each([
    "https://example.org/path", "192.0.2.1", "cookie=secret", "Bearer abc", "?token=secret",
  ])("rejects sensitive URLs, addresses, or free text in allowlisted fields: %s", (host) => {
    const { input, context } = validMeasurement();
    const evidence = input.evidence.find((item) => item.kind === "dns");
    if (evidence?.kind !== "dns") throw new Error("fixture_missing_dns");
    evidence.hostname = host;
    expect(() => parsePublicAuditDeterministicMeasurementsV1(input, context)).toThrow();
  });

  it("measures before-choice browser rows that match their capture facts exactly", () => {
    const { input, context } = validBrowserMeasurement();
    const parsed = parsePublicAuditDeterministicMeasurementsV1(input, context);
    expect(parsed.evidence.slice(-3).map(({ kind }) => kind)).toEqual(["cookie", "web_storage", "third_party_request"]);
  });

  it("rejects browser evidence that diverges from its fact or carries a value field", () => {
    const diverging = validBrowserMeasurement();
    const cookieRow = diverging.input.evidence.find((item) => item.kind === "cookie");
    if (cookieRow?.kind !== "cookie") throw new Error("fixture_missing_cookie");
    cookieRow.name = "other_cookie";
    expect(() => parsePublicAuditDeterministicMeasurementsV1(diverging.input, diverging.context)).toThrow();

    const withValue = validBrowserMeasurement();
    (withValue.input.evidence.find((item) => item.kind === "web_storage") as Record<string, unknown>).value = "token";
    expect(() => parsePublicAuditDeterministicMeasurementsV1(withValue.input, withValue.context)).toThrow();

    const unmatched = validBrowserMeasurement();
    unmatched.input.evidence.push({
      evidenceRef: "c0000000-0000-4000-8000-000000000009", kind: "third_party_request", phase: "before_consent",
      observedAt: START, branch: "reject", checkpoint: "initial", hostname: "ghost.example.net",
      resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: false, recognition: null,
    });
    expect(() => parsePublicAuditDeterministicMeasurementsV1(unmatched.input, unmatched.context)).toThrow();
  });
  it("binds the recognition of browser evidence to its fact and rejects extra recognition fields", () => {
    const changed = validBrowserMeasurement();
    const row = changed.input.evidence.find((item) => item.kind === "third_party_request");
    if (row?.kind !== "third_party_request") throw new Error("fixture_missing_third_party");
    row.recognition = { ...SEED_RECOGNITION, category: "social" as never };
    expect(() => parsePublicAuditDeterministicMeasurementsV1(changed.input, changed.context)).toThrow();

    const nulled = validBrowserMeasurement();
    const cookieRow = nulled.input.evidence.find((item) => item.kind === "cookie");
    if (cookieRow?.kind !== "cookie") throw new Error("fixture_missing_cookie");
    cookieRow.recognition = null;
    expect(() => parsePublicAuditDeterministicMeasurementsV1(nulled.input, nulled.context)).toThrow();

    const extra = validBrowserMeasurement();
    const extraCookie = extra.input.evidence.find((item) => item.kind === "cookie");
    if (extraCookie?.kind !== "cookie") throw new Error("fixture_missing_cookie");
    extraCookie.recognition = { ...CURATED_RECOGNITION, url: "https://tracker.example.net/?id=1" } as never;
    expect(() => parsePublicAuditDeterministicMeasurementsV1(extra.input, extra.context)).toThrow();
  });
});

function validBrowserMeasurement(): {
  input: PublicAuditDeterministicMeasurementsV1;
  context: Parameters<typeof parsePublicAuditDeterministicMeasurementsV1>[1];
} {
  const { input, context } = validMeasurement();
  const facts = context.facts as PublicAuditCaptureDeterministicFactsV2;
  const baseline = facts.branches[0].phases[0]!;
  baseline.cookies = [{
    name: "session_pref", domain: "example.org", secure: true, httpOnly: false, sameSite: "lax",
    session: false, setBy: "http_response", firstParty: true, recognition: CURATED_RECOGNITION, observedAt: START,
  }];
  baseline.webStorage = [{
    storageKind: "local_storage", keyName: "theme", hostname: "example.org", recognition: null, observedAt: START,
  }];
  baseline.thirdPartyRequests = [{
    hostname: "cdn.example.net", resourceType: "script", statusCode: 200, outcome: "completed",
    hasIdentifierParam: true, recognition: SEED_RECOGNITION, observedAt: START,
  }];
  input.evidence.push(
    {
      evidenceRef: "c0000000-0000-4000-8000-000000000001", kind: "cookie", phase: "before_consent", observedAt: START,
      branch: "reject", checkpoint: "initial", hostname: "example.org", name: "session_pref", secure: true,
      httpOnly: false, sameSite: "lax", session: false, setBy: "http_response", firstParty: true,
      recognition: CURATED_RECOGNITION,
    },
    {
      evidenceRef: "c0000000-0000-4000-8000-000000000002", kind: "web_storage", phase: "before_consent",
      observedAt: START, branch: "reject", checkpoint: "initial", hostname: "example.org",
      storageKind: "local_storage", keyName: "theme", recognition: null,
    },
    {
      evidenceRef: "c0000000-0000-4000-8000-000000000003", kind: "third_party_request", phase: "before_consent",
      observedAt: START, branch: "reject", checkpoint: "initial", hostname: "cdn.example.net",
      resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true,
      recognition: SEED_RECOGNITION,
    },
  );
  return { input, context };
}

const CURATED_RECOGNITION = {
  catalogVersion: "2026.12.01", origin: "curated" as const, providerId: "analytics-provider", category: "analytics" as const,
};
const SEED_RECOGNITION = {
  catalogVersion: "2026.12.01", origin: "seed" as const, providerId: null, category: "unclassified_tracker" as const,
};

function validMeasurement(): {
  input: PublicAuditDeterministicMeasurementsV1;
  context: Parameters<typeof parsePublicAuditDeterministicMeasurementsV1>[1];
} {
  const captureFacts = makeFacts();
  const nav = {
    navigationEventsVersion: "public-audit-navigation-events-v1" as const,
    requestedNavigations: ["reject", "accept_withdraw"].map((branch, index) => ({
      navigationId: index === 0 ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      branch, phase: "before_consent", checkpoint: "initial", requestedDocumentHostname: "example.org",
      requestedDocumentStatusCode: 404, requestedDocumentObservedAt: START, requestedDocumentScheme: "https",
      finalHostname: "example.org", finalScheme: "https",
    })),
    redirectChain: [], documentNavigations: [],
  };
  const evidence = [
    ...(["reject", "accept_withdraw"] as const).map((branch, index) => ({
      evidenceRef: index === 0 ? "10000000-0000-4000-8000-000000000001" : "10000000-0000-4000-8000-000000000002",
      kind: "dns" as const, phase: "before_consent" as const, observedAt: START, branch, checkpoint: "initial" as const,
      hostname: "example.org", status: "resolved" as const, aRecordCount: 1, aaaaRecordCount: 0,
      addressClass: "all_public" as const, authorization: "authorized" as const,
    })),
    ...(["reject", "accept_withdraw"] as const).map((branch, index) => ({
      evidenceRef: index === 0 ? "20000000-0000-4000-8000-000000000001" : "20000000-0000-4000-8000-000000000002",
      kind: "tls" as const, phase: "before_consent" as const, observedAt: START, branch, checkpoint: "initial" as const,
      hostname: "example.org", protocol: "TLSv1.3" as const, certificate: "valid" as const,
      hostnameMatch: "match" as const,
    })),
    ...(["reject", "accept_withdraw"] as const).map((branch, index) => ({
      evidenceRef: index === 0 ? "30000000-0000-4000-8000-000000000001" : "30000000-0000-4000-8000-000000000002",
      kind: "http" as const, phase: "before_consent" as const, observedAt: START, branch, checkpoint: "initial" as const,
      documentSequence: 1, requestSequence: 1, hostname: "example.org", scheme: "https" as const,
      resourceType: "document" as const, responseOutcome: "completed" as const, statusCode: 404,
      transition: "initial" as const, redirectSourceSequence: null, toHostname: null, toScheme: null, initiator: null,
    })),
    ...(["reject", "accept_withdraw"] as const).map((branch, index) => ({
      evidenceRef: index === 0 ? "40000000-0000-4000-8000-000000000001" : "40000000-0000-4000-8000-000000000002",
      kind: "headers" as const, phase: "before_consent" as const, observedAt: START, branch, checkpoint: "initial" as const,
      requestSequence: 1, hostname: "example.org", statusCode: 404, hsts: true, nosniff: true,
      frameProtection: true, referrerPolicy: true, csp: true,
    })),
  ];
  const observations = [
    observation("DS-DNS-01", "before_consent", "dns", evidence.filter((e) => e.kind === "dns").map(({ evidenceRef }) => evidenceRef), START),
    observation("DS-TLS-01", "before_consent", "tls", evidence.filter((e) => e.kind === "tls").map(({ evidenceRef }) => evidenceRef), START),
    observation("DS-HTTP-01", "before_consent", "http", evidence.filter((e) => e.kind === "http").map(({ evidenceRef }) => evidenceRef), START),
    observation("DS-HDR-01", "before_consent", "headers", evidence.filter((e) => e.kind === "headers").map(({ evidenceRef }) => evidenceRef), START),
  ];
  return {
    input: { policyVersion: "public-audit-deterministic-measurements-v1", requestId: REQUEST_ID, observations, evidence },
    context: { startedAt: START, completedAt: END, facts: captureFacts, navigationEvents: nav },
  };
}

function observation(
  controlId: "DS-DNS-01" | "DS-TLS-01" | "DS-HTTP-01" | "DS-HDR-01",
  phase: "before_consent" | "rejected" | "accepted" | "withdrawn",
  kind: "dns" | "tls" | "http" | "headers",
  evidenceRefs: string[],
  observedAt: string | null,
) {
  return {
    policyVersion: "public-audit-deterministic-observation-v1" as const,
    observationRef: `${controlId === "DS-DNS-01" ? "50000000" : controlId === "DS-TLS-01" ? "60000000" : controlId === "DS-HTTP-01" ? "70000000" : "80000000"}-0000-4000-8000-000000000001`,
    controlId, phase, status: "observed" as const, outcome: "observed" as const,
    causeCode: null, observedAt, evidenceRefs,
  };
}

function makeFacts(): PublicAuditCaptureDeterministicFactsV2 {
  const checkpoints = (phase: string) => {
    const names = phase === "before_consent" ? ["initial"] : phase === "rejected" ? ["after_action"] : ["after_action", "after_reload"];
    return names.map((checkpoint) => ({
      checkpoint, status: "complete", observedAt: START, causeCode: null,
      sourceCauses: { network: null, dns: null, tls: null, headers: null },
    }));
  };
  const makePhase = (phase: string, branch: "reject" | "accept_withdraw") => ({
    phase,
    checkpoints: checkpoints(phase),
    sources: { network: "complete", dns: "complete", tls: "complete", headers: "complete" },
    causes: { network: null, dns: null, tls: null, headers: null },
    events: [
      ...(phase === "before_consent" ? [networkEvent({
        branch, sequence: 1, phase, checkpoint: "initial", hostname: "example.org",
        statusCode: 404, observedAt: START, documentSequence: 1, headers: true,
      })] : []),
    ],
    dnsResolutions: phase === "before_consent" ? [{
      branch, sequence: 1, checkpoint: "initial", hostname: "example.org", status: "resolved",
      aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized", observedAt: START,
    }] : [],
    tlsConnections: phase === "before_consent" ? [{
      branch, connectionSequence: 1, hostname: "example.org", observedPhase: phase, checkpoint: "initial",
      protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match", observedAt: START,
    }] : [],
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
  });
  return {
    contractVersion: 2, analysisId: "123e4567-e89b-42d3-a456-426614174220",
    runId: "123e4567-e89b-42d3-a456-426614174221", requestId: REQUEST_ID,
    requestedHostname: "example.org", captureComplete: true, captureCauseCode: null,
    branches: [
      { branch: "reject", phases: [makePhase("before_consent", "reject"), makePhase("rejected", "reject")] },
      { branch: "accept_withdraw", phases: [makePhase("before_consent", "accept_withdraw"), makePhase("accepted", "accept_withdraw"), makePhase("after_withdrawal", "accept_withdraw")] },
    ],
  } as unknown as PublicAuditCaptureDeterministicFactsV2;
}

function networkEvent(input: {
  branch: "reject" | "accept_withdraw"; sequence: number;
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
  checkpoint: "initial" | "after_action" | "after_reload";
  hostname: string; statusCode: number; observedAt: string; documentSequence: number; headers?: boolean;
}): PublicAuditCaptureNetworkFactV2 {
  return {
    branch: input.branch, sequence: input.sequence, documentSequence: input.documentSequence,
    connectionSequence: 1, phaseAtStart: input.phase, checkpoint: input.checkpoint,
    responsePhase: input.phase, hostname: input.hostname, scheme: "https", method: "GET", resourceType: "document",
    isMainDocument: true, outcome: "completed", statusCode: input.statusCode, redirect: null,
    securityHeaders: input.headers ? {
      hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true,
    } : null,
    observedAt: input.observedAt,
  };
}
