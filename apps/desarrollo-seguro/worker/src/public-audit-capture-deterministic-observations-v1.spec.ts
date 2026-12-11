import { describe, expect, it } from "vitest";
import { projectPublicAuditCaptureDnsV1 } from "./public-audit-capture-deterministic-dns-projector-v1.js";
import { projectPublicAuditCaptureHeadersV1 } from "./public-audit-capture-deterministic-headers-projector-v1.js";
import { projectPublicAuditCaptureHttpV1 } from "./public-audit-capture-deterministic-http-projector-v1.js";
import { projectPublicAuditCaptureTlsV1 } from "./public-audit-capture-deterministic-tls-projector-v1.js";
import {
  projectPublicAuditCaptureDeterministicObservationsV1,
  type PublicAuditCaptureCheckpointFactV1,
  type PublicAuditCaptureCheckpointV1,
  type PublicAuditCaptureDeterministicFactsV1,
  type PublicAuditCaptureNetworkFactV1,
} from "./public-audit-capture-deterministic-observations-v1.js";

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174210";
const HOSTS = ["audit.example", "rejected.example", "accepted.example", "withdrawn.example"];
const PHASES = ["before_consent", "rejected", "accepted", "after_withdrawal"] as const;
const HEADER_FLAGS = { hsts: true, nosniff: true, frameProtection: false, referrerPolicy: true, csp: false };
const SOURCES = { network: "complete", dns: "complete", tls: "complete", headers: "complete" } as const;
const NO_CAUSES = { network: null, dns: null, tls: null, headers: null } as const;

function checkpointRows(phase: (typeof PHASES)[number]): PublicAuditCaptureCheckpointFactV1[] {
  if (phase === "before_consent") return ["reject", "accept_withdraw"].map((branch, index) => ({
    branch: branch as "reject" | "accept_withdraw", checkpoint: "initial", status: "complete" as const,
    observedAt: index === 0 ? "2026-12-10T12:00:00.100Z" : "2026-12-10T12:00:00.300Z", causeCode: null,
  }));
  const checkpoints: PublicAuditCaptureCheckpointV1[] = phase === "rejected" ? ["after_action"]
      : ["after_action", "after_reload"];
  const branch = phase === "rejected" ? "reject" as const : "accept_withdraw" as const;
  return checkpoints.map((checkpoint, index) => ({
    branch, checkpoint, status: "complete" as const,
    observedAt: phase === "rejected"
      ? "2026-12-10T12:00:00.400Z"
      : phase === "accepted"
        ? index === 0 ? "2026-12-10T12:00:00.500Z" : "2026-12-10T12:00:00.600Z"
        : index === 0 ? "2026-12-10T12:00:00.700Z" : "2026-12-10T12:00:00.800Z",
    causeCode: null,
  }));
}

function mainEvent(input: {
  sequence: number;
  branch?: "reject" | "accept_withdraw";
  phase: (typeof PHASES)[number];
  checkpoint?: "initial" | "after_action" | "after_reload";
  hostname: string;
  documentSequence: number;
  connectionSequence?: number | null;
  scheme?: "http" | "https";
  statusCode?: number | null;
  responsePhase?: (typeof PHASES)[number] | null;
  redirect?: { toHostname: string; toScheme: "http" | "https"; followed: boolean } | null;
  securityHeaders?: typeof HEADER_FLAGS | null;
}): PublicAuditCaptureNetworkFactV1 {
  const scheme = input.scheme ?? "https";
  return {
    sequence: input.sequence,
    branch: input.branch ?? (input.phase === "rejected" ? "reject" : "accept_withdraw"),
    documentSequence: input.documentSequence,
    connectionSequence: scheme === "https" ? input.connectionSequence ?? input.documentSequence : null,
    phaseAtStart: input.phase,
    checkpoint: input.checkpoint ?? checkpointRows(input.phase)[0]!.checkpoint,
    responsePhase: input.responsePhase === undefined ? input.phase : input.responsePhase,
    hostname: input.hostname,
    scheme,
    resourceType: "document" as const,
    isMainDocument: true,
    outcome: "completed" as const,
    statusCode: input.statusCode === undefined ? 200 : input.statusCode,
    redirect: input.redirect ?? null,
    securityHeaders: input.securityHeaders === undefined ? (scheme === "https" ? { ...HEADER_FLAGS } : null) : input.securityHeaders,
  };
}

function completeFacts(): PublicAuditCaptureDeterministicFactsV1 {
  return {
    contractVersion: 1,
    requestId: REQUEST_ID,
    requestedHostname: "audit.example",
    captureComplete: true,
    captureCauseCode: null,
    phases: PHASES.map((phase, index) => ({
      phase,
      checkpoints: checkpointRows(phase),
      sources: { ...SOURCES },
      causes: { ...NO_CAUSES },
      events: phase === "before_consent"
        ? [
            mainEvent({ sequence: 1, branch: "reject", phase, hostname: HOSTS[index]!, documentSequence: 1 }),
            mainEvent({ sequence: 2, branch: "accept_withdraw", phase, hostname: HOSTS[index]!, documentSequence: 2 }),
          ]
        : [mainEvent({ sequence: index + 2, phase, hostname: HOSTS[index]!, documentSequence: index + 2 })],
      dnsResolutions: (phase === "before_consent" ? ["reject", "accept_withdraw"] as const : [phase === "rejected" ? "reject" : "accept_withdraw"] as const)
        .map((branch, branchIndex) => ({
          branch,
          sequence: index === 0 ? branchIndex + 1 : index + 2,
          checkpoint: checkpointRows(phase).find((row) => row.branch === branch)!.checkpoint,
          hostname: HOSTS[index]!,
          status: "resolved" as const,
          aRecordCount: 1,
          aaaaRecordCount: 1,
          addressClass: "all_public" as const,
          authorization: "authorized" as const,
        })),
    })),
    tlsConnections: PHASES.flatMap((phase, index) => {
      const branches = phase === "before_consent" ? ["reject", "accept_withdraw"] as const
        : [phase === "rejected" ? "reject" : "accept_withdraw"] as const;
      return branches.map((branch, branchIndex) => ({
        branch,
        connectionSequence: index === 0 ? branchIndex + 1 : index + 2,
        hostname: HOSTS[index]!,
        observedPhase: phase,
        checkpoint: checkpointRows(phase).find((row) => row.branch === branch)!.checkpoint,
        protocol: "TLSv1.3" as const,
        certificate: "valid" as const,
        hostnameMatch: "match" as const,
      }));
    }),
  };
}

describe("public audit capture deterministic observations v1", () => {
  it("orders derived DNS and missing-field lists independently of input order", () => {
    const dnsFacts = completeFacts();
    const dnsPhase = dnsFacts.phases[0]!;
    const auditEvent = dnsPhase.events[0]!;
    dnsPhase.events = [
      { ...auditEvent, hostname: "z.example", isMainDocument: false, documentSequence: null, connectionSequence: 4, resourceType: "script", securityHeaders: null },
      { ...auditEvent, hostname: "a.example", isMainDocument: false, documentSequence: null, connectionSequence: 5, resourceType: "script", securityHeaders: null },
      auditEvent,
    ];
    dnsPhase.dnsResolutions = [];
    const unresolved = projectPublicAuditCaptureDnsV1(dnsPhase).evidence as { unresolvedDestinations: Array<{ hostname: string }> };
    expect(unresolved.unresolvedDestinations.map(({ hostname }) => hostname)).toEqual([
      "a.example", "audit.example", "z.example",
    ]);

    const missingSequenceOrder = [2, 10];
    const headerPhase = completeFacts().phases[0]!;
    headerPhase.events = missingSequenceOrder.map((sequence) => mainEvent({
      sequence, branch: sequence === 2 ? "reject" : "accept_withdraw", phase: "before_consent", hostname: "audit.example", documentSequence: sequence, securityHeaders: null,
    }));
    expect(projectPublicAuditCaptureHeadersV1(headerPhase).missingFields).toEqual([
      "events[sequence=10].securityHeaders", "events[sequence=2].securityHeaders",
    ]);

    const httpFacts = completeFacts();
    const httpPhase = httpFacts.phases[1]!;
    httpPhase.events = missingSequenceOrder.map((sequence) => mainEvent({
      sequence, phase: "rejected", hostname: "audit.example", documentSequence: sequence, statusCode: null,
    }));
    expect(projectPublicAuditCaptureHttpV1(httpPhase, [httpPhase], "audit.example").missingFields).toEqual([
      "events[sequence=10].statusCode", "events[sequence=2].statusCode",
    ]);

    const tlsFacts = completeFacts();
    const tlsPhase = tlsFacts.phases[0]!;
    tlsPhase.events = missingSequenceOrder.map((_, index) => mainEvent({
      sequence: index + 1, branch: index === 0 ? "reject" : "accept_withdraw", phase: "before_consent", hostname: index === 0 ? "z.example" : "a.example",
      connectionSequence: index === 0 ? 10 : 2,
      documentSequence: index + 1,
    }));
    tlsFacts.tlsConnections = [2, 10].map((connectionSequence) => ({
      branch: connectionSequence === 10 ? "reject" as const : "accept_withdraw" as const,
      connectionSequence, hostname: connectionSequence === 10 ? "z.example" : "a.example",
      observedPhase: "before_consent" as const,
      checkpoint: "initial" as const,
      protocol: null,
      certificate: "valid" as const,
      hostnameMatch: "match" as const,
    }));
    expect(projectPublicAuditCaptureTlsV1(tlsPhase, tlsFacts).missingFields).toEqual([
      "tlsConnections[connectionSequence=10,hostname=z.example].protocol",
      "tlsConnections[connectionSequence=2,hostname=a.example].protocol",
    ]);
  });

  it("projects complete facts in stable phase, checkpoint, and control order", () => {
    const result = projectPublicAuditCaptureDeterministicObservationsV1(completeFacts());

    expect(result).toMatchObject({
      policyVersion: "public-audit-capture-deterministic-observations-v1",
      requestId: REQUEST_ID,
      requestedHostname: "audit.example",
      coverage: { complete: true, incompletePhases: [], missingCheckpoints: [], causeCodes: [] },
    });
    expect(result.phases.map(({ phase }) => phase)).toEqual(PHASES);
    expect(result.phases[2]!.checkpoints.map(({ checkpoint }) => checkpoint)).toEqual(["after_action", "after_reload"]);
    expect(result.phases[0]!.controls.map(({ controlId }) => controlId)).toEqual(["DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HDR-01"]);
    expect(result.phases.every(({ controls }) => controls.every(({ status }) => status === "observed"))).toBe(true);
    expect(result.phases[0]!.checkpoints[0]!.observedAt).toBe("2026-12-10T12:00:00.300Z");
    expect(result.phases[0]!.controls[0]!.observedAt).toBe("2026-12-10T12:00:00.300Z");
    expect(result.phases[2]!.controls[0]!.observedAt).toBe("2026-12-10T12:00:00.600Z");
    expect(result.phases[3]!.controls[0]!.observedAt).toBe("2026-12-10T12:00:00.800Z");
    expect(result.phases[0]!.controls[0]!.evidence).toMatchObject({
      resolutions: [{ branch: "reject", checkpoint: "initial" }, { branch: "accept_withdraw", checkpoint: "initial" }],
      unresolvedDestinations: [],
    });
    expect(result.phases[0]!.controls[3]!.evidence).toEqual({
      documentResponses: [
        { documentSequence: 1, requestSequence: 1, hostname: "audit.example", scheme: "https", statusCode: 200, ...HEADER_FLAGS },
        { documentSequence: 2, requestSequence: 2, hostname: "audit.example", scheme: "https", statusCode: 200, ...HEADER_FLAGS },
      ],
    });
    expect(JSON.stringify(result)).not.toMatch(/compliant|severity|score|headerValue|cookieValue|url|ipAddress/u);
  });

  it("rejects WHATWG IPv4 address forms while accepting ordinary DNS hostnames", () => {
    const ipv4Forms = ["127.1", "0177.0.0.1", "0x7f000001", "2130706433"];

    for (const hostname of ipv4Forms) {
      const mutations: Array<(facts: PublicAuditCaptureDeterministicFactsV1) => void> = [
        (facts) => { facts.requestedHostname = hostname; },
        (facts) => { facts.phases[0]!.events[0]!.hostname = hostname; },
        (facts) => { facts.phases[0]!.dnsResolutions[0]!.hostname = hostname; },
        (facts) => { facts.tlsConnections[0]!.hostname = hostname; },
        (facts) => {
          facts.phases[0]!.events[0]!.statusCode = 301;
          facts.phases[0]!.events[0]!.redirect = { toHostname: hostname, toScheme: "https", followed: true };
        },
      ];

      for (const mutate of mutations) {
        const facts = completeFacts();
        mutate(facts);

        expect(() => projectPublicAuditCaptureDeterministicObservationsV1(facts), hostname)
          .toThrow("public_audit_capture_deterministic_facts_invalid");
      }
    }

    const legitimateNumericLabels = completeFacts();
    legitimateNumericLabels.requestedHostname = "127.example";
    legitimateNumericLabels.phases[0]!.events[0]!.hostname = "127.example";
    legitimateNumericLabels.phases[0]!.dnsResolutions[0]!.hostname = "127.example";
    legitimateNumericLabels.tlsConnections[0]!.hostname = "127.example";

    expect(() => projectPublicAuditCaptureDeterministicObservationsV1(legitimateNumericLabels)).not.toThrow();
  });

  it("projects coalesced hostnames once per TLS connection and hostname", () => {
    const facts = completeFacts();
    const before = facts.phases[0]!;
    before.events = [
      mainEvent({ sequence: 1, branch: "reject", phase: "before_consent", hostname: "audit.example", documentSequence: 1, connectionSequence: 1, statusCode: 301, redirect: { toHostname: "final.example", toScheme: "https", followed: true } }),
      mainEvent({ sequence: 2, branch: "reject", phase: "before_consent", hostname: "final.example", documentSequence: 1, connectionSequence: 1 }),
      { ...mainEvent({ sequence: 3, branch: "reject", phase: "before_consent", hostname: "cdn.example", documentSequence: 1, connectionSequence: 2 }), isMainDocument: false, documentSequence: null, resourceType: "script" as const, securityHeaders: null },
      mainEvent({ sequence: 4, branch: "accept_withdraw", phase: "before_consent", hostname: "audit.example", documentSequence: 2, connectionSequence: 3 }),
    ];
    before.dnsResolutions = ["audit.example", "final.example", "cdn.example", "audit.example"].map((hostname, index) => ({
      branch: "reject" as const, sequence: index + 1, checkpoint: "initial" as const, hostname, status: "resolved" as const,
      aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public" as const, authorization: "authorized" as const,
    }));
    before.dnsResolutions[3]!.branch = "accept_withdraw";
    facts.tlsConnections = ["audit.example", "final.example", "cdn.example"].map((hostname, index) => ({
      branch: "reject" as const,
      connectionSequence: index === 2 ? 2 : 1, hostname, observedPhase: "before_consent" as const, checkpoint: "initial" as const,
      protocol: "TLSv1.2" as const, certificate: "valid" as const, hostnameMatch: "match" as const,
    }));
    facts.tlsConnections.push({ branch: "accept_withdraw", connectionSequence: 3, hostname: "audit.example", observedPhase: "before_consent", checkpoint: "initial", protocol: "TLSv1.2", certificate: "valid", hostnameMatch: "match" });
    facts.phases[1]!.events[0]!.sequence += 2;
    facts.phases[2]!.events[0]!.sequence += 2;
    facts.phases[3]!.events[0]!.sequence += 2;
    facts.phases[1]!.events[0]!.connectionSequence = 4;
    facts.phases[2]!.events[0]!.connectionSequence = 5;
    facts.phases[3]!.events[0]!.connectionSequence = 6;
    facts.phases[1]!.dnsResolutions[0]!.sequence += 2;
    facts.phases[2]!.dnsResolutions[0]!.sequence += 2;
    facts.phases[3]!.dnsResolutions[0]!.sequence += 2;
    facts.tlsConnections.push({ branch: "reject", connectionSequence: 4, hostname: "rejected.example", observedPhase: "rejected", checkpoint: "after_action", protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" });
    facts.tlsConnections.push({ branch: "accept_withdraw", connectionSequence: 5, hostname: "accepted.example", observedPhase: "accepted", checkpoint: "after_action", protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" });
    facts.tlsConnections.push({ branch: "accept_withdraw", connectionSequence: 6, hostname: "withdrawn.example", observedPhase: "after_withdrawal", checkpoint: "after_action", protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" });
    facts.tlsConnections.sort((a, b) => a.connectionSequence - b.connectionSequence || (a.hostname < b.hostname ? -1 : a.hostname > b.hostname ? 1 : 0));

    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[0]!.controls[1]!.evidence).toMatchObject({ connections: [
      { connectionSequence: 1, hostname: "audit.example" },
      { connectionSequence: 1, hostname: "final.example" },
      { connectionSequence: 2, hostname: "cdn.example" },
      { connectionSequence: 3, hostname: "audit.example" },
    ] });
    expect(result.phases[0]!.controls[2]!.evidence).toMatchObject({ documents: [{
      responses: [
        { requestSequence: 1, hostname: "audit.example", statusCode: 301, redirect: { toHostname: "final.example", followed: true } },
        { requestSequence: 2, hostname: "final.example", statusCode: 200, redirect: null },
      ], finalHostname: "final.example",
    }, { responses: [{ requestSequence: 4, hostname: "audit.example", statusCode: 200 }] }] });
  });

  it("reuses a TLS observation from an earlier phase without inventing a new handshake", () => {
    const facts = completeFacts();
    facts.phases[0]!.events.push({ ...facts.phases[1]!.events[0]!, sequence: 3, branch: "reject", phaseAtStart: "before_consent", checkpoint: "initial", responsePhase: "before_consent", connectionSequence: 3 });
    facts.tlsConnections.find((tls) => tls.branch === "reject" && tls.observedPhase === "rejected")!.observedPhase = "before_consent";
    facts.tlsConnections.find((tls) => tls.branch === "reject" && tls.observedPhase === "before_consent" && tls.connectionSequence === 3)!.checkpoint = "initial";
    facts.tlsConnections.find((tls) => tls.branch === "reject" && tls.observedPhase === "before_consent" && tls.connectionSequence === 3)!.hostname = "rejected.example";
    facts.phases[1]!.events[0]!.sequence = 4;
    facts.phases[1]!.events[0]!.connectionSequence = 3;
    facts.phases[2]!.events[0]!.sequence = 5;
    facts.phases[3]!.events[0]!.sequence = 6;
    facts.phases[2]!.dnsResolutions[0]!.sequence += 2;
    facts.phases[3]!.dnsResolutions[0]!.sequence += 2;
    facts.tlsConnections.sort((a, b) => a.connectionSequence - b.connectionSequence || (a.hostname < b.hostname ? -1 : a.hostname > b.hostname ? 1 : 0));
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[1]!.controls[1]!.evidence).toMatchObject({ connections: [{ hostname: "rejected.example", observedPhase: "before_consent", checkpoint: "initial" }] });
  });

  it("keeps TLS 1.0 and 1.1 as observed facts without a conformance claim", () => {
    const facts = completeFacts();
    facts.tlsConnections[0]!.protocol = "TLSv1";
    facts.tlsConnections.find((tls) => tls.observedPhase === "rejected")!.protocol = "TLSv1.1";
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[0]!.controls[1]).toMatchObject({ status: "observed", evidence: { connections: [{ protocol: "TLSv1" }, { protocol: "TLSv1.3" }] } });
    expect(result.phases[1]!.controls[1]).toMatchObject({ status: "observed", evidence: { connections: [{ protocol: "TLSv1.1" }] } });
    expect(JSON.stringify(result)).not.toMatch(/compliant|secure|severity/u);
  });

  it("keeps valid evidence but marks absent TLS details and headers unknown", () => {
    const facts = completeFacts();
    facts.tlsConnections[0]!.protocol = null;
    facts.phases[0]!.events[0]!.securityHeaders = null;
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[0]!.controls[1]).toMatchObject({
      status: "unknown", causeCode: "required_evidence_missing",
      evidence: { connections: [{ protocol: null }, { protocol: "TLSv1.3" }] },
      missingFields: ["tlsConnections[connectionSequence=1,hostname=audit.example].protocol"],
    });
    expect(result.phases[0]!.controls[3]).toMatchObject({ status: "unknown", missingFields: ["events[sequence=1].securityHeaders"] });
    expect(result.coverage.complete).toBe(false);
  });

  it("marks an unobserved DNS destination unknown without probing it", () => {
    const facts = completeFacts();
    facts.phases[0]!.events.push({ ...facts.phases[0]!.events[0]!, sequence: 3, hostname: "prefetch.example", isMainDocument: false, documentSequence: null, connectionSequence: 5, resourceType: "script", securityHeaders: null });
    facts.phases[0]!.dnsResolutions = [];
    facts.phases[1]!.events[0]!.sequence = 4;
    facts.phases[2]!.events[0]!.sequence = 5;
    facts.phases[3]!.events[0]!.sequence = 6;
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[0]!.controls[0]).toMatchObject({
      status: "unknown", causeCode: "dns_metadata_unavailable",
      evidence: { resolutions: [], unresolvedDestinations: [
        { branch: "accept_withdraw", hostname: "audit.example", causeCode: "dns_metadata_unavailable" },
        { branch: "reject", hostname: "audit.example", causeCode: "dns_metadata_unavailable" },
        { branch: "reject", hostname: "prefetch.example", causeCode: "dns_metadata_unavailable" },
      ] },
    });
  });

  it("marks source-incomplete controls unknown and preserves only safe causes", () => {
    const facts = completeFacts();
    facts.phases[0]!.sources.dns = "incomplete";
    facts.phases[0]!.causes.dns = "dns_metadata_unavailable";
    facts.phases[0]!.sources.network = "incomplete";
    facts.phases[0]!.causes.network = "capture_observation_incomplete";
    facts.captureComplete = false;
    facts.captureCauseCode = "capture_observation_incomplete";
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[0]!.controls[0]).toMatchObject({ status: "unknown", causeCode: "dns_metadata_unavailable" });
    expect(result.phases[0]!.controls[2]).toMatchObject({ status: "unknown", causeCode: "capture_observation_incomplete" });
    expect(result.coverage).toMatchObject({ complete: false, incompletePhases: [...PHASES] });
    expect(result.coverage.causeCodes).toContain("dns_metadata_unavailable");
  });

  it("reports missing reload checkpoints and limits coverage", () => {
    const facts = completeFacts();
    facts.captureComplete = false;
    facts.captureCauseCode = "capture_observation_incomplete";
    facts.phases[2]!.checkpoints = facts.phases[2]!.checkpoints.filter(({ checkpoint }) => checkpoint !== "after_reload");
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[2]!.checkpoints).toMatchObject([{ checkpoint: "after_action", status: "observed" }, { checkpoint: "after_reload", status: "unknown" }]);
    expect(result.coverage.missingCheckpoints).toContainEqual({ phase: "accepted", checkpoint: "after_reload" });
    expect(result.phases[2]!.controls.every(({ status }) => status === "unknown")).toBe(true);
  });

  it("marks all phases incomplete when analysis-level capture is incomplete", () => {
    const facts = completeFacts();
    facts.captureComplete = false;
    facts.captureCauseCode = "capture_budget_exceeded";
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.coverage).toMatchObject({ complete: false, incompletePhases: [...PHASES], causeCodes: ["capture_budget_exceeded"] });
    expect(result.phases.flatMap(({ controls }) => controls).every(({ status }) => status === "observed")).toBe(true);
  });

  it("treats a fully observed empty phase as complete evidence of no applicable events", () => {
    const facts = completeFacts();
    facts.phases[1]!.events = [];
    facts.phases[1]!.dnsResolutions = [];
    facts.tlsConnections = facts.tlsConnections.filter((tls) => tls.observedPhase !== "rejected");
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[1]!.controls.every(({ status }) => status === "observed")).toBe(true);
    expect(result.phases[1]!.controls[0]!.evidence).toEqual({ resolutions: [], unresolvedDestinations: [] });
    expect(result.phases[1]!.controls[1]!.evidence).toEqual({ connections: [] });
    expect(result.phases[1]!.controls[2]!.evidence).toEqual({ documents: [] });
    expect(result.phases[1]!.controls[3]!.evidence).toEqual({ documentResponses: [] });
  });

  it("validates redirect continuity across phases and reports the crossing as unknown", () => {
    const facts = completeFacts();
    facts.phases[0]!.events[0] = mainEvent({ sequence: 1, branch: "reject", phase: "before_consent", hostname: "audit.example", documentSequence: 1, statusCode: 302, responsePhase: "rejected", redirect: { toHostname: "final.example", toScheme: "https", followed: true } });
    facts.phases[1]!.events[0] = mainEvent({ sequence: 3, branch: "reject", phase: "rejected", checkpoint: "after_action", hostname: "final.example", documentSequence: 1, connectionSequence: 5 });
    facts.phases[1]!.events[0]!.connectionSequence = 2;
    facts.phases[2]!.events[0]!.sequence = 4;
    facts.phases[3]!.events[0]!.sequence = 5;
    facts.phases[0]!.dnsResolutions[0]!.hostname = "audit.example";
    facts.phases[1]!.dnsResolutions[0]!.hostname = "final.example";
    facts.tlsConnections[0]!.hostname = "final.example";
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[0]!.controls[2]).toMatchObject({ status: "unknown", causeCode: "capture_observation_incomplete" });
    expect(result.phases[1]!.controls[2]!.evidence).toMatchObject({ documents: [{ documentSequence: 1, responses: [{ hostname: "final.example" }] }] });
    expect(result.phases[2]!.controls[2]!.status).toBe("observed");
  });

  it("fails a TLS control when facts contradict an observed hostname", () => {
    const facts = completeFacts();
    facts.tlsConnections[0]!.hostname = "unobserved.example";
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[0]!.controls[1]).toMatchObject({ status: "failed", evidence: { connections: [] }, causeCode: "observer_result_invalid" });
  });

  it("fails a redirect projection when followed targets do not continue the document", () => {
    const facts = completeFacts();
    facts.phases[0]!.events[0] = mainEvent({ sequence: 1, branch: "reject", phase: "before_consent", hostname: "audit.example", documentSequence: 1, statusCode: 302, redirect: { toHostname: "other.example", toScheme: "https", followed: true } });
    facts.phases[1]!.events[0]!.sequence = 3;
    facts.phases[2]!.events[0]!.sequence = 4;
    facts.phases[3]!.events[0]!.sequence = 5;
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[0]!.controls[2]).toMatchObject({ status: "failed", evidence: { documents: [] }, causeCode: "observer_result_invalid" });
  });

  it("fails when a redirect marked not followed has a later hop in the same document", () => {
    const facts = completeFacts();
    facts.phases[0]!.events[0] = mainEvent({ sequence: 1, branch: "reject", phase: "before_consent", hostname: "audit.example", documentSequence: 1, statusCode: 302, redirect: { toHostname: "other.example", toScheme: "https", followed: false } });
    facts.phases[0]!.events.push(mainEvent({ sequence: 3, branch: "reject", phase: "before_consent", hostname: "other.example", documentSequence: 1, connectionSequence: 5 }));
    facts.phases[1]!.events[0]!.sequence = 4;
    facts.phases[2]!.events[0]!.sequence = 5;
    facts.phases[3]!.events[0]!.sequence = 6;
    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);
    expect(result.phases[0]!.controls[2]).toMatchObject({ status: "failed", evidence: { documents: [] }, causeCode: "observer_result_invalid" });
  });

  it("fails instead of merging accepted action and reload navigations with one document sequence", () => {
    const facts = completeFacts();
    const acceptedPhase = facts.phases[2]!;
    acceptedPhase.events.push(mainEvent({
      sequence: 5,
      phase: "accepted",
      checkpoint: "after_reload",
      hostname: "accepted.example",
      documentSequence: 3,
      connectionSequence: 3,
    }));
    facts.phases[3]!.events[0]!.sequence = 6;

    const result = projectPublicAuditCaptureDeterministicObservationsV1(facts);

    expect(result.phases[2]!.controls[2]).toMatchObject({
      status: "failed",
      evidence: { documents: [] },
      causeCode: "observer_result_invalid",
    });
  });

  it("requires the requested main document in the initial checkpoint", () => {
    const noDocument = completeFacts();
    noDocument.phases[0]!.events = [];
    noDocument.tlsConnections = noDocument.tlsConnections.filter((tls) => tls.observedPhase !== "before_consent");
    const wrongRequestedHost = completeFacts();
    wrongRequestedHost.phases[0]!.events[0]!.hostname = "other.example";
    const noDocumentResult = projectPublicAuditCaptureDeterministicObservationsV1(noDocument);
    const wrongHostResult = projectPublicAuditCaptureDeterministicObservationsV1(wrongRequestedHost);
    for (const result of [noDocumentResult, wrongHostResult]) {
      expect(result.phases[0]!.controls[2]).toMatchObject({ status: "unknown", causeCode: "required_evidence_missing" });
      expect(result.coverage.complete).toBe(false);
    }
    const wrongResourceType = completeFacts();
    wrongResourceType.phases[0]!.events[0]!.resourceType = "script";
    expect(() => projectPublicAuditCaptureDeterministicObservationsV1(wrongResourceType)).toThrow("public_audit_capture_deterministic_facts_invalid");
  });

  it("rejects any main-document event whose resource type is not document", () => {
    const facts = completeFacts();
    facts.phases[2]!.events[0]!.resourceType = "script";
    expect(() => projectPublicAuditCaptureDeterministicObservationsV1(facts)).toThrow("public_audit_capture_deterministic_facts_invalid");
  });

  it("requires the requested target to be the first and only initial document navigation", () => {
    const unrelatedFirst = completeFacts();
    unrelatedFirst.phases[0]!.events.unshift(mainEvent({ sequence: 1, branch: "reject", phase: "before_consent", hostname: "other.example", documentSequence: 10 }));
    unrelatedFirst.phases[0]!.events[1]!.sequence = 2;
    unrelatedFirst.phases[0]!.events[2]!.sequence = 3;
    unrelatedFirst.phases[1]!.events[0]!.sequence = 4;
    unrelatedFirst.phases[2]!.events[0]!.sequence = 5;
    unrelatedFirst.phases[3]!.events[0]!.sequence = 6;
    const secondInitialNavigation = completeFacts();
    secondInitialNavigation.phases[0]!.events.push(mainEvent({ sequence: 3, branch: "reject", phase: "before_consent", hostname: "other.example", documentSequence: 10 }));
    secondInitialNavigation.phases[1]!.events[0]!.sequence = 4;
    secondInitialNavigation.phases[2]!.events[0]!.sequence = 5;
    secondInitialNavigation.phases[3]!.events[0]!.sequence = 6;
    const results = [unrelatedFirst, secondInitialNavigation].map(projectPublicAuditCaptureDeterministicObservationsV1);
    for (const result of results) {
      expect(result.phases[0]!.controls[2]).toMatchObject({ status: "unknown", causeCode: "required_evidence_missing" });
      expect(result.coverage.complete).toBe(false);
    }
  });

  it("rejects IPv4 literals wherever a hostname is required", () => {
    const requestedAddress = completeFacts();
    requestedAddress.requestedHostname = "198.51.100.10";
    const eventAddress = completeFacts();
    eventAddress.phases[0]!.events[0]!.hostname = "198.51.100.10";
    const dnsAddress = completeFacts();
    dnsAddress.phases[0]!.dnsResolutions[0]!.hostname = "198.51.100.10";
    const tlsAddress = completeFacts();
    tlsAddress.tlsConnections[0]!.hostname = "198.51.100.10";
    const redirectAddress = completeFacts();
    redirectAddress.phases[0]!.events[0]!.statusCode = 302;
    redirectAddress.phases[0]!.events[0]!.redirect = { toHostname: "198.51.100.10", toScheme: "https", followed: true };
    for (const facts of [requestedAddress, eventAddress, dnsAddress, tlsAddress, redirectAddress]) {
      expect(() => projectPublicAuditCaptureDeterministicObservationsV1(facts)).toThrow("public_audit_capture_deterministic_facts_invalid");
    }
  });

  it("rejects malformed, extra, noncanonical, and oversized contract inputs safely", () => {
    const valid = completeFacts();
    const cases: unknown[] = [
      { ...valid, secret: "not allowed" },
      { ...valid, requestId: "not-a-uuid" },
      { ...valid, requestedHostname: "https://audit.example/path" },
      { ...valid, phases: valid.phases.slice(1) },
      { ...valid, captureComplete: false, captureCauseCode: null },
      { ...valid, captureComplete: true, captureCauseCode: "capture_timeout" },
      (() => { const invalid = structuredClone(valid); invalid.phases[0]!.sources.dns = "incomplete"; return invalid; })(),
      (() => { const invalid = structuredClone(valid); (invalid.phases[0]!.events[0] as unknown as Record<string, unknown>).rawHeaders = { "set-cookie": "secret" }; return invalid; })(),
      (() => { const invalid = structuredClone(valid); invalid.phases[0]!.events = Array.from({ length: 401 }, (_, index) => ({ ...mainEvent({ sequence: index + 1, phase: "before_consent", hostname: "audit.example", documentSequence: 1 }) })); return invalid; })(),
      (() => { const invalid = structuredClone(valid); invalid.phases[0]!.checkpoints[0]!.causeCode = "capture_timeout"; return invalid; })(),
    ];
    for (const input of cases) expect(() => projectPublicAuditCaptureDeterministicObservationsV1(input)).toThrow("public_audit_capture_deterministic_facts_invalid");
  });

  it("rejects sequence/range errors and capture-complete facts with incomplete causes", () => {
    const nonmonotonic = completeFacts();
    nonmonotonic.phases[0]!.events[0]!.sequence = 401;
    const badDns = completeFacts();
    badDns.phases[0]!.dnsResolutions[0]!.aRecordCount = 33;
    const contradictoryCause = completeFacts();
    contradictoryCause.phases[0]!.causes.network = "capture_timeout";
    expect(() => projectPublicAuditCaptureDeterministicObservationsV1(nonmonotonic)).toThrow("public_audit_capture_deterministic_facts_invalid");
    expect(() => projectPublicAuditCaptureDeterministicObservationsV1(badDns)).toThrow("public_audit_capture_deterministic_facts_invalid");
    expect(() => projectPublicAuditCaptureDeterministicObservationsV1(contradictoryCause)).toThrow("public_audit_capture_deterministic_facts_invalid");
  });

  it("accepts a resolved DNS fact with unknown classification when answer counts are valid", () => {
    const dualStack = completeFacts();
    const fact = dualStack.phases[0]!.dnsResolutions[0]!;
    fact.aRecordCount = 1;
    fact.aaaaRecordCount = 1;
    fact.addressClass = "unknown";
    expect(() => projectPublicAuditCaptureDeterministicObservationsV1(dualStack)).not.toThrow();

    const emptyAnswers = structuredClone(dualStack);
    emptyAnswers.phases[0]!.dnsResolutions[0]!.aRecordCount = 0;
    emptyAnswers.phases[0]!.dnsResolutions[0]!.aaaaRecordCount = 0;
    expect(() => projectPublicAuditCaptureDeterministicObservationsV1(emptyAnswers))
      .toThrow("public_audit_capture_deterministic_facts_invalid");

    const unknownAuthorization = structuredClone(dualStack);
    unknownAuthorization.phases[0]!.dnsResolutions[0]!.authorization = "unknown";
    expect(() => projectPublicAuditCaptureDeterministicObservationsV1(unknownAuthorization))
      .toThrow("public_audit_capture_deterministic_facts_invalid");
  });

  it("rejects raw location, IP, cookie, payload, and error values instead of reflecting them", () => {
    const facts = completeFacts() as unknown as Record<string, unknown>;
    facts.rawLocation = "https://audit.example/?token=secret";
    const resultJson = (() => {
      try { return JSON.stringify(projectPublicAuditCaptureDeterministicObservationsV1(facts)); }
      catch (error) { return error instanceof Error ? error.message : "unknown"; }
    })();
    expect(resultJson).not.toMatch(/token|secret|audit\.example\/(?:\?|$)/u);
    expect(resultJson).toBe("public_audit_capture_deterministic_facts_invalid");
  });
});
