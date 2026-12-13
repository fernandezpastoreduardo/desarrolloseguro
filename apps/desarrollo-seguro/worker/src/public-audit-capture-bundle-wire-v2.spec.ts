import { describe, expect, it, vi } from "vitest";
import {
  createPublicAuditCaptureBundleV2,
  type PublicAuditCaptureBundleV2,
} from "./public-audit-capture-bundle-v2.js";
import { createPublicAuditCaptureBudgetLedgerV2 } from "./public-audit-capture-budget-ledger-v2.js";
import {
  createPublicAuditCaptureBudgetArbiterV2,
  type PublicAuditBudgetGrantV2,
  type PublicAuditBudgetedChunkHeaderV2,
} from "./public-audit-capture-budget-arbiter-v2.js";
import {
  measurePublicAuditCaptureBundleJsonBytesV2,
  serializePublicAuditCaptureBundleV2,
} from "./public-audit-capture-bundle-wire-v2.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
};

describe("public audit capture bundle V2 wire", () => {
  it("sizes canonical UTF-8 bytes exactly without allocating output, then streams a valid bundle", async () => {
    const bundle = createPublicAuditCaptureBundleV2(validBundle());
    const expected = Buffer.from(JSON.stringify(bundle), "utf8");
    const allocate = vi.fn((byteLength: number) => new Uint8Array(byteLength));
    const { dependencies, retained, ledger } = transport({ allocate });

    expect(measurePublicAuditCaptureBundleJsonBytesV2(bundle)).toBe(expected.byteLength);
    expect(allocate).not.toHaveBeenCalled();
    const result = await serializePublicAuditCaptureBundleV2(bundle, dependencies);

    expect(result).toEqual({ byteLength: expected.byteLength, chunkCount: 1 });
    expect(Buffer.concat(retained.map((chunk) => Buffer.from(chunk)))).toEqual(expected);
    expect(JSON.parse(expected.toString("utf8"))).toEqual(bundle);
    expect(expected.toString("utf8")).toContain('"accept_withdraw"');
    expect(expected.toString("utf8")).toContain('"before_consent"');
    expect(expected.toString("utf8")).toContain('"capture_observation_incomplete"');
    expect(ledger.snapshot().consumedBytes).toBe(expected.byteLength * 2);
  });

  it("enforces reserve, allocate, write, receiver-retain, ack ordering", async () => {
    const events: string[] = [];
    const { dependencies } = transport({ events });

    await serializePublicAuditCaptureBundleV2(createPublicAuditCaptureBundleV2(validBundle()), dependencies);

    expect(events).toEqual(["reserve", "allocate", "write", "receiver_retain", "ack"]);
  });

  it("does not allocate or send if the coordinator denies credit", async () => {
    const allocate = vi.fn((byteLength: number) => new Uint8Array(byteLength));
    const send = vi.fn();
    const dependencies = {
      ...identity,
      createReservationId: () => uuid(1000),
      reserve: vi.fn(async (request) => ({
        protocolVersion: 2 as const,
        kind: "budget_grant" as const,
        analysisId: request.analysisId,
        runId: request.runId,
        requestId: request.requestId,
        reservationId: request.reservationId,
        chunkSequence: 1,
        grantId: null,
        decision: "rejected" as const,
        byteLength: null,
        causeCode: "capture_budget_exceeded" as const,
      })),
      allocate,
      send,
    };

    await expect(serializePublicAuditCaptureBundleV2(createPublicAuditCaptureBundleV2(validBundle()), dependencies))
      .rejects.toThrow("capture_budget_exceeded");
    expect(allocate).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects unsafe strings and unvalidated clones before requesting credit", async () => {
    const dependencies = transport();
    const escaped = validBundle();
    escaped.requestedHostname = 'bad"host.example';

    expect(() => createPublicAuditCaptureBundleV2(escaped)).toThrow("public_audit_capture_bundle_v2_invalid");
    await expect(serializePublicAuditCaptureBundleV2(validBundle(), dependencies.dependencies))
      .rejects.toThrow("public_audit_capture_bundle_v2_invalid");
    expect(dependencies.arbiter.snapshot().acceptedChunks).toBe(0);
  });

  it("rejects grants and acks with extra fields before continuing the stream", async () => {
    const validTransport = transport();
    const invalidGrant = {
      ...validTransport.dependencies,
      reserve: async (request: Parameters<typeof validTransport.dependencies.reserve>[0]) => ({
        ...await validTransport.dependencies.reserve(request),
        unexpected: true,
      } as PublicAuditBudgetGrantV2),
    };
    const allocate = vi.fn((byteLength: number) => new Uint8Array(byteLength));

    await expect(serializePublicAuditCaptureBundleV2(createPublicAuditCaptureBundleV2(validBundle()), {
      ...invalidGrant, allocate,
    })).rejects.toThrow("public_audit_capture_bundle_wire_v2_invalid");
    expect(allocate).not.toHaveBeenCalled();

    const ackTransport = transport();
    const invalidAck = {
      ...ackTransport.dependencies,
      send: async (header: Parameters<typeof ackTransport.dependencies.send>[0], payload: Uint8Array) => ({
        ...await ackTransport.dependencies.send(header, payload),
        unexpected: true,
      }),
    };
    await expect(serializePublicAuditCaptureBundleV2(createPublicAuditCaptureBundleV2(validBundle()), invalidAck))
      .rejects.toThrow("public_audit_capture_bundle_wire_v2_invalid");
  });

  it("serializes parser-maximum evidence arrays across multiple bounded chunks", async () => {
    const bundle = createPublicAuditCaptureBundleV2(maximumEvidenceBundle());
    const { dependencies, retained } = transport();
    const expected = Buffer.from(JSON.stringify(bundle), "utf8");

    const result = await serializePublicAuditCaptureBundleV2(bundle, dependencies);

    expect(result.byteLength).toBe(expected.byteLength);
    expect(result.chunkCount).toBeGreaterThan(1);
    expect(retained.every((chunk) => chunk.byteLength <= 512 * 1024)).toBe(true);
    expect(Buffer.concat(retained.map((chunk) => Buffer.from(chunk)))).toEqual(expected);
  });

  it("uses coordinator sequence after earlier capture-credit chunks", async () => {
    const bundle = createPublicAuditCaptureBundleV2(validBundle());
    const { dependencies, arbiter, sentHeaders } = transport();
    const captureGrant = await arbiter.reserve({
      protocolVersion: 2,
      kind: "budget_reserve",
      ...identity,
      reservationId: uuid(1999),
      purpose: "captured_evidence",
      scope: { kind: "checkpoint", branch: "reject", phase: "before_consent", checkpoint: "initial" },
      byteLength: 1,
    });
    await arbiter.acceptChunk({
      protocolVersion: 2,
      kind: "budgeted_chunk",
      ...identity,
      grantId: captureGrant.grantId!,
      reservationId: captureGrant.reservationId,
      chunkSequence: captureGrant.chunkSequence,
      byteLength: 1,
    }, Buffer.from("x"));

    await serializePublicAuditCaptureBundleV2(bundle, dependencies);

    expect(sentHeaders[0]?.chunkSequence).toBe(2);
  });
});

function transport(options: {
  allocate?: (byteLength: number) => Uint8Array;
  events?: string[];
} = {}) {
  const ledger = createPublicAuditCaptureBudgetLedgerV2(identity.analysisId);
  const retained: Uint8Array[] = [];
  const sentHeaders: PublicAuditBudgetedChunkHeaderV2[] = [];
  let nextId = 2000;
  const arbiter = createPublicAuditCaptureBudgetArbiterV2({
    ...identity,
    ledger,
    createId: () => uuid(nextId++),
    retainChunk: ({ payload }) => {
      options.events?.push("receiver_retain");
      retained.push(payload);
    },
    abort: vi.fn(),
  });
  const dependencies = {
    ...identity,
    createReservationId: () => uuid(nextId++),
    reserve: async (request: Parameters<typeof arbiter.reserve>[0]) => {
      options.events?.push("reserve");
      return arbiter.reserve(request);
    },
    allocate: options.allocate ?? ((byteLength: number) => {
      options.events?.push("allocate");
      return new Uint8Array(byteLength);
    }),
    send: async (header: Parameters<typeof arbiter.acceptChunk>[0], payload: Uint8Array) => {
      sentHeaders.push(header as PublicAuditBudgetedChunkHeaderV2);
      options.events?.push("write");
      const ack = await arbiter.acceptChunk(header, payload);
      options.events?.push("ack");
      return ack;
    },
  };
  return { dependencies, arbiter, ledger, retained, sentHeaders };
}

function validBundle(): PublicAuditCaptureBundleV2 {
  const phases = (branch: "reject" | "accept_withdraw") => {
    const definitions = branch === "reject"
      ? [["before_consent", ["initial"]], ["rejected", ["after_action"]]]
      : [["before_consent", ["initial"]], ["accepted", ["after_action", "after_reload"]],
        ["after_withdrawal", ["after_action", "after_reload"]]];
    return definitions.map(([phase, checkpoints]) => ({
      phase,
      checkpoints: (checkpoints as string[]).map((checkpoint) => ({
        checkpoint, status: "incomplete", observedAt: null, causeCode: "capture_timeout",
        sourceCauses: {
          network: "capture_observation_incomplete", dns: "dns_metadata_unavailable",
          tls: "tls_metadata_unavailable", headers: "headers_metadata_unavailable",
        },
      })),
      sources: { network: "incomplete", dns: "incomplete", tls: "incomplete", headers: "incomplete" },
      causes: {
        network: "capture_observation_incomplete", dns: "dns_metadata_unavailable",
        tls: "tls_metadata_unavailable", headers: "headers_metadata_unavailable",
      },
      events: [], dnsResolutions: [], tlsConnections: [],
    }));
  };
  const coverage = [
    ["reject", "before_consent", "initial"], ["reject", "rejected", "after_action"],
    ["accept_withdraw", "before_consent", "initial"], ["accept_withdraw", "accepted", "after_action"],
    ["accept_withdraw", "accepted", "after_reload"], ["accept_withdraw", "after_withdrawal", "after_action"],
    ["accept_withdraw", "after_withdrawal", "after_reload"],
  ].map(([branch, phase, checkpoint]) => ({
    branch, phase, checkpoint, status: "incomplete", causeCode: "capture_observation_incomplete",
  }));
  const deterministicFacts = {
    contractVersion: 2 as const,
    ...identity,
    requestedHostname: "example.org",
    captureComplete: false,
    captureCauseCode: "capture_timeout",
    branches: [
      { branch: "reject", phases: phases("reject") },
      { branch: "accept_withdraw", phases: phases("accept_withdraw") },
    ],
  };
  const navigationFacts = {
    contractVersion: 2 as const,
    ...identity,
    requestedHostname: "example.org",
    coverage,
    events: [],
  };
  return {
    contractVersion: 2,
    ...identity,
    requestedHostname: "example.org",
    deterministicFacts: deterministicFacts as unknown as PublicAuditCaptureBundleV2["deterministicFacts"],
    navigationFacts: navigationFacts as unknown as PublicAuditCaptureBundleV2["navigationFacts"],
  };
}

function maximumEvidenceBundle() {
  const input = validBundle();
  const at = "2026-12-10T12:00:00.000Z";
  for (const [branchIndex, branch] of input.deterministicFacts.branches.entries()) {
    const baseline = branch.phases[0]!;
    baseline.checkpoints[0] = {
      checkpoint: "initial", status: "complete", observedAt: at, causeCode: null,
      sourceCauses: { network: null, dns: null, tls: null, headers: "headers_metadata_unavailable" },
    };
    baseline.sources = { network: "complete", dns: "complete", tls: "complete", headers: "incomplete" };
    baseline.causes = {
      network: null, dns: null, tls: null, headers: "headers_metadata_unavailable",
    };
    baseline.events = Array.from({ length: 400 }, (_, index) => {
      const mainDocument = index === 0;
      return {
        branch: branch.branch,
        sequence: index + 1,
        documentSequence: mainDocument ? 1 : null,
        connectionSequence: mainDocument ? 1 : null,
        phaseAtStart: "before_consent",
        checkpoint: "initial",
        responsePhase: "before_consent",
        hostname: index === 0 ? "example.org" : longHostname(branchIndex * 400 + index),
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
        observedAt: at,
      };
    });
    baseline.dnsResolutions = Array.from({ length: 400 }, (_, index) => ({
      branch: branch.branch,
      sequence: index + 1,
      checkpoint: "initial",
      hostname: index === 0 ? "example.org" : longHostname(branchIndex * 400 + index),
      status: "resolved",
      aRecordCount: 1,
      aaaaRecordCount: 0,
      addressClass: "all_public",
      authorization: "authorized",
      observedAt: at,
    }));
    baseline.tlsConnections = Array.from({ length: 400 }, (_, index) => ({
      branch: branch.branch,
      connectionSequence: index + 1,
      hostname: index === 0 ? "example.org" : longHostname(branchIndex * 400 + index),
      observedPhase: "before_consent",
      checkpoint: "initial",
      protocol: "TLSv1.3",
      certificate: "valid",
      hostnameMatch: "match",
      observedAt: at,
    }));
  }
  return input;
}

function longHostname(index: number): string {
  const suffix = index.toString(36).padStart(6, "0");
  return `${"a".repeat(55)}${suffix}.${"b".repeat(61)}.${"c".repeat(61)}.example.org`;
}

function uuid(value: number): string {
  return `123e4567-e89b-42d3-a456-${value.toString(16).padStart(12, "0")}`;
}
