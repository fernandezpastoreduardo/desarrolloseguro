import { describe, expect, it } from "vitest";
import type { PublicAuditCaptureDnsFactV2 } from "@desarrolloseguro/core";
import {
  createPublicAuditCaptureBudgetLedgerV2,
  PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2,
} from "./public-audit-capture-budget-ledger-v2.js";
import {
  aggregatePublicAuditCaptureCheckpointsV2,
  type PublicAuditCaptureCheckpointResultV2,
} from "./public-audit-capture-checkpoints-v2.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  requestedHostname: "example.org",
};
const attributions = [
  ["reject", "before_consent", "initial"], ["reject", "rejected", "after_action"],
  ["accept_withdraw", "before_consent", "initial"], ["accept_withdraw", "accepted", "after_action"],
  ["accept_withdraw", "accepted", "after_reload"], ["accept_withdraw", "after_withdrawal", "after_action"],
  ["accept_withdraw", "after_withdrawal", "after_reload"],
] as const;

describe("aggregatePublicAuditCaptureCheckpointsV2", () => {
  it("aggregates exactly seven complete checkpoints in canonical order and validates one correlated bundle", () => {
    const ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId);
    const events: string[] = [];
    const result = aggregatePublicAuditCaptureCheckpointsV2(completeResults(), dependencies(ledger, events));

    expect(result).toMatchObject({ contractVersion: 2, ...identity });
    expect(result.deterministicFacts.captureComplete).toBe(true);
    expect(result.deterministicFacts.branches.map(({ branch }) => branch)).toEqual(["reject", "accept_withdraw"]);
    expect(result.navigationFacts.coverage.map(({ branch, phase, checkpoint }) => [branch, phase, checkpoint]))
      .toEqual(attributions);
    expect(result.navigationFacts.events).toHaveLength(7);
    expect(events.at(-1)).toBe("allocate");
    expect(events.slice(0, -1).every((event) => event === "reserve")).toBe(true);
    expect(ledger.snapshot().consumedBytes).toBe(JSON.stringify(result).length +
      JSON.stringify(result.deterministicFacts).length + JSON.stringify(result.navigationFacts).length);
  });

  it("merges multi-checkpoint phases in order and preserves checkpoint-local sequences and timestamps", () => {
    const results = completeResults();
    const first = results[3]!;
    const second = results[4]!;
    first.deterministic.dnsResolutions.push(dnsFact("after_action", at(4), 1));
    second.deterministic.dnsResolutions.push(dnsFact("after_reload", at(5), 1));
    first.deterministic.events.push(networkFact("after_action", at(4), 1));
    second.deterministic.events.push(networkFact("after_reload", at(5), 1));

    const result = aggregatePublicAuditCaptureCheckpointsV2(results, dependencies());
    const accepted = result.deterministicFacts.branches[1].phases[1]!;

    expect(accepted.checkpoints.map(({ checkpoint }) => checkpoint)).toEqual(["after_action", "after_reload"]);
    expect(accepted.dnsResolutions).toMatchObject([
      { sequence: 1, checkpoint: "after_action", observedAt: at(4) },
      { sequence: 1, checkpoint: "after_reload", observedAt: at(5) },
    ]);
    expect(accepted.events).toMatchObject([
      { sequence: 1, documentSequence: 1, connectionSequence: 1, checkpoint: "after_action" },
      { sequence: 1, documentSequence: 1, connectionSequence: 1, checkpoint: "after_reload" },
    ]);
  });

  it("preserves incomplete checkpoints, source causes, and navigation coverage without manufacturing events", () => {
    const results = incompleteResults();
    const result = aggregatePublicAuditCaptureCheckpointsV2(results, dependencies());

    expect(result.deterministicFacts.captureComplete).toBe(false);
    expect(result.deterministicFacts.branches[0].phases[0]?.checkpoints[0]).toMatchObject({
      status: "incomplete", observedAt: null, causeCode: "capture_timeout",
    });
      expect(result.deterministicFacts.branches[0].phases[0]?.checkpoints[0]?.sourceCauses.network)
        .toBe("capture_observation_incomplete");
    expect(result.navigationFacts.coverage[0]?.status).toBe("incomplete");
    expect(result.navigationFacts.events).toEqual([]);
  });

  it("rejects a seven-checkpoint bundle whose navigation events exceed the analysis-wide cap", () => {
    const results = completeResults();
    const first = results[0]!;
    const base = first.navigation.events[0]!;
    const chainedEvents = Array.from({ length: 399 }, (_, offset) => {
      const sequence = offset + 2;
      return {
        ...base,
        sequence,
        kind: "document_navigation" as const,
        responseObservedAt: base.observedAt,
        destinationStatusCode: null,
        destinationObservedAt: null,
        fromHostname: identity.requestedHostname,
        fromScheme: "https" as const,
        toHostname: identity.requestedHostname,
        toScheme: "https" as const,
        statusCode: 200,
        initiatorType: "parser" as const,
        sourceSequence: sequence - 1,
        destinationSequence: sequence,
      };
    });
    first.navigation.events = [base, ...chainedEvents];

    expect(() => aggregatePublicAuditCaptureCheckpointsV2(results, dependencies()))
      .toThrow("public_audit_capture_checkpoints_v2_invalid");
  });

  it("rejects missing, duplicate, reordered, cross-identity, extra-key, and cross-checkpoint inputs", () => {
    const base = completeResults();
    expect(() => aggregatePublicAuditCaptureCheckpointsV2(base.slice(0, 6), dependencies())).toThrow("public_audit_capture_checkpoints_v2_invalid");
    expect(() => aggregatePublicAuditCaptureCheckpointsV2([base[0], base[0], ...base.slice(2)], dependencies())).toThrow();
    const reordered = [...base];
    [reordered[0], reordered[1]] = [reordered[1]!, reordered[0]!];
    expect(() => aggregatePublicAuditCaptureCheckpointsV2(reordered, dependencies())).toThrow();
    expect(() => aggregatePublicAuditCaptureCheckpointsV2(base.map((row, index) => index === 2
      ? { ...row, runId: "123e4567-e89b-42d3-a456-426614174099" } : row), dependencies())).toThrow();
    expect(() => aggregatePublicAuditCaptureCheckpointsV2(base.map((row, index) => index === 2
      ? { ...row, unexpected: true } : row), dependencies())).toThrow();
    expect(() => aggregatePublicAuditCaptureCheckpointsV2(base.map((row, index) => index === 2
      ? { ...row, navigation: { ...row.navigation, coverage: { ...row.navigation.coverage, checkpoint: "after_reload" } } } : row), dependencies())).toThrow();
  });

  it("preserves divergent source causes at their checkpoints and summarizes the phase generically", () => {
    const results = incompleteResults();
    const first = results[3]!;
    const second = results[4]!;
    first.deterministic.checkpoint.sourceCauses.network = "http_metadata_unavailable";
    second.deterministic.checkpoint.sourceCauses.network = "redirect_metadata_inconsistent";

    const result = aggregatePublicAuditCaptureCheckpointsV2(results, dependencies());
    const accepted = result.deterministicFacts.branches[1].phases[1]!;
    expect(accepted.checkpoints.map(({ sourceCauses }) => sourceCauses.network)).toEqual([
      "http_metadata_unavailable", "redirect_metadata_inconsistent",
    ]);
    expect(accepted.causes.network).toBe("capture_observation_incomplete");
  });

  it("reserves all exact representation chunks before allocation and leaves inputs untouched on quota failure", () => {
    const results = completeResults();
    const before = JSON.stringify(results);
    const ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId);
    ledger.reserve(PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2 - 1);
    const events: string[] = [];

    expect(() => aggregatePublicAuditCaptureCheckpointsV2(results, dependencies(ledger, events)))
      .toThrow("capture_budget_exceeded");
    expect(events).toEqual(["reserve"]);
    expect(JSON.stringify(results)).toBe(before);
  });

  it("reserves a large aggregate as exact bounded chunks before output allocation", () => {
    const results = maximumEvidenceResults();
    const ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId);
    const reservations: number[] = [];
    const events: string[] = [];

    const result = aggregatePublicAuditCaptureCheckpointsV2(results, dependencies(ledger, events, reservations));
    const exactBytes = JSON.stringify(result).length + JSON.stringify(result.deterministicFacts).length +
      JSON.stringify(result.navigationFacts).length;

    expect(reservations.length).toBeGreaterThan(1);
    expect(reservations.every((byteLength) => byteLength > 0 && byteLength <= 512 * 1024)).toBe(true);
    expect(reservations.reduce((total, byteLength) => total + byteLength, 0)).toBe(exactBytes);
    expect(ledger.snapshot().consumedBytes).toBe(exactBytes);
    expect(events.at(-1)).toBe("allocate");
  });

  it("does not allocate or retain output when a later exact chunk grant fails", () => {
    const results = maximumEvidenceResults();
    const before = JSON.stringify(results);
    const ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId);
    ledger.reserve(PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2 - 512 * 1024);
    const events: string[] = [];

    expect(() => aggregatePublicAuditCaptureCheckpointsV2(results, dependencies(ledger, events)))
      .toThrow("capture_budget_exceeded");
    expect(events).toEqual(["reserve", "reserve"]);
    expect(JSON.stringify(results)).toBe(before);
  });
});

function dependencies(ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId), events: string[] = [],
  reservations: number[] = []) {
  return {
    reserve(byteLength: number) {
      events.push("reserve");
      reservations.push(byteLength);
      ledger.reserve(byteLength);
    },
    allocate<T>(factory: () => T): T {
      events.push("allocate");
      return factory();
    },
  };
}

function maximumEvidenceResults(): PublicAuditCaptureCheckpointResultV2[] {
  const results = completeResults();
  for (const index of [0, 2]) {
    const result = results[index]!;
    const observedAt = result.deterministic.checkpoint.observedAt!;
    result.deterministic.events = Array.from({ length: 400 }, (_, offset) => {
      const mainDocument = offset === 0;
      return {
        branch: result.branch,
        sequence: offset + 1,
        documentSequence: mainDocument ? 1 : null,
        connectionSequence: 1,
        phaseAtStart: result.phase,
        checkpoint: result.checkpoint,
        responsePhase: result.phase,
        hostname: identity.requestedHostname,
        scheme: "https",
        method: "GET",
        resourceType: mainDocument ? "document" : "fetch",
        isMainDocument: mainDocument,
        outcome: "completed",
        statusCode: 200,
        redirect: null,
        securityHeaders: mainDocument
          ? { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true }
          : null,
        observedAt,
      };
    }) as unknown as PublicAuditCaptureCheckpointResultV2["deterministic"]["events"];
  }
  return results;
}

function completeResults(): PublicAuditCaptureCheckpointResultV2[] {
  return attributions.map(([branch, phase, checkpoint], index) => {
    const observedAt = at(index + 1);
    return {
      contractVersion: 2,
      ...identity,
      branch,
      phase,
      checkpoint,
      deterministic: {
        checkpoint: {
          checkpoint, status: "complete", observedAt, causeCode: null,
          sourceCauses: { network: null, dns: null, tls: null, headers: null },
        },
        events: [], dnsResolutions: [], tlsConnections: [],
      },
      navigation: {
        coverage: { branch, phase, checkpoint, status: "complete", causeCode: null },
        events: [navigationEvent(branch, phase, checkpoint, observedAt)],
      },
    };
  }) as unknown as PublicAuditCaptureCheckpointResultV2[];
}

function incompleteResults(): PublicAuditCaptureCheckpointResultV2[] {
  return attributions.map(([branch, phase, checkpoint]) => ({
    contractVersion: 2,
    ...identity,
    branch,
    phase,
    checkpoint,
    deterministic: {
      checkpoint: {
        checkpoint, status: "incomplete", observedAt: null, causeCode: "capture_timeout",
        sourceCauses: {
          network: "capture_observation_incomplete", dns: "dns_metadata_unavailable",
          tls: "tls_metadata_unavailable", headers: "headers_metadata_unavailable",
        },
      },
      events: [], dnsResolutions: [], tlsConnections: [],
    },
    navigation: {
      coverage: { branch, phase, checkpoint, status: "incomplete", causeCode: "capture_observation_incomplete" },
      events: [],
    },
  })) as unknown as PublicAuditCaptureCheckpointResultV2[];
}

function navigationEvent(branch: string, phase: string, checkpoint: string, observedAt: string) {
  return {
    branch, phase, checkpoint, sequence: 1, kind: "requested_document", observedAt,
    responseObservedAt: observedAt, destinationStatusCode: null, destinationObservedAt: null,
    fromHostname: identity.requestedHostname, fromScheme: "https", toHostname: null, toScheme: null,
    statusCode: 200, initiatorType: null, sourceSequence: null, destinationSequence: null,
  };
}

function dnsFact(checkpoint: string, observedAt: string, sequence: number): PublicAuditCaptureDnsFactV2 {
  return {
    branch: "accept_withdraw", sequence, checkpoint, hostname: identity.requestedHostname,
    status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public",
    authorization: "authorized", observedAt,
  } as PublicAuditCaptureDnsFactV2;
}

function networkFact(checkpoint: "after_action" | "after_reload", observedAt: string, sequence: number) {
  return {
    branch: "accept_withdraw", sequence, documentSequence: 1, connectionSequence: 1,
    phaseAtStart: "accepted", checkpoint, responsePhase: "accepted", hostname: identity.requestedHostname,
    scheme: "https", method: "GET", resourceType: "document", isMainDocument: true, outcome: "completed", statusCode: 200,
    redirect: null, securityHeaders: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true },
    observedAt,
  } as PublicAuditCaptureCheckpointResultV2["deterministic"]["events"][number];
}

function at(seconds: number): string {
  return `2026-12-10T12:00:${String(seconds).padStart(2, "0")}.000Z`;
}
