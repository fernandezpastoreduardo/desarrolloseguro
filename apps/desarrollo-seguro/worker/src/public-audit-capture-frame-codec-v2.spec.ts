import { describe, expect, it, vi } from "vitest";
import {
  createPublicAuditCaptureFrameDecoderV2,
  encodePublicAuditCaptureFrameV2,
  type PublicAuditCaptureFrameHeaderV2,
  type PublicAuditCaptureFrameV2,
} from "./public-audit-capture-frame-codec-v2.js";

const IDENTITY = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
};
const ATTRIBUTION = { branch: "reject", phase: "before_consent", checkpoint: "initial" } as const;
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const SOURCES = [
  "network", "dns", "tls", "headers", "navigation", "payload", "cookie", "storage", "websocket", "beacon",
  "iframe", "deferred_script", "form", "consent",
] as const;
const CAUSES = [
  "capture_observation_incomplete", "capture_timeout", "capture_protocol_failed", "capture_budget_exceeded",
  "dns_metadata_unavailable", "dns_observation_limit_exceeded", "dns_resolution_blocked", "tls_metadata_unavailable",
  "tls_validation_failed", "http_metadata_unavailable", "redirect_metadata_inconsistent", "headers_metadata_unavailable",
  "required_evidence_missing", "observer_result_invalid", "capture_cleanup_failed",
] as const;
const TERMINAL_CAUSES = [
  "capture_protocol_failed", "capture_budget_exceeded", "capture_timeout", "capture_observation_incomplete",
  "capture_cleanup_failed",
] as const;
const CONSENT_ACTION_CAUSES = [
  "consent_capture_unavailable", "consent_capture_budget_exceeded", "consent_capture_image_invalid",
  "consent_capture_ax_limit", "consent_prompt_candidate_limit", "consent_prompt_control_limit",
  "consent_prompt_name_limit", "consent_prompt_bytes_limit", "consent_prompt_control_character",
  "consent_decision_unavailable", "consent_decision_unconfirmed", "consent_decision_invalid",
  "consent_control_stale", "consent_control_not_actionable", "consent_action_cancelled",
  "consent_action_timeout", "consent_action_outcome_uncertain", "capture_budget_exceeded",
  "capture_timeout", "capture_observation_incomplete",
] as const;
const CHECKPOINTS = [
  { branch: "reject", phase: "before_consent", checkpoint: "initial" },
  { branch: "reject", phase: "rejected", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_reload" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_reload" },
] as const;

describe("public audit capture frame codec v2", () => {
  it("round-trips every kind with its exact metadata and payload policy", () => {
    for (const frame of validFrames()) {
      const encoded = encodePublicAuditCaptureFrameV2(frame);
      const decoded = readSingle(encoded);
      expectFrameEqual(decoded, frame);
      expect(encoded.readUInt32BE(0)).toBe(Buffer.byteLength(JSON.stringify(headerOf(frame)), "utf8"));
    }
  });

  it("round-trips every approved fact source, counts source, and incomplete cause", () => {
    for (const source of SOURCES) {
      const fact = validFrame("checkpoint_fact", { source, factSequence: 1 }, Buffer.from("{}", "utf8"));
      expectFrameEqual(readSingle(encodePublicAuditCaptureFrameV2(fact)), fact);
    }
    for (const causeCode of CAUSES) {
      const complete = validFrame("checkpoint_complete", {
        status: "incomplete", causeCode, counts: sourceCounts(), sourceCoverage: sourceCoverage(),
      });
      expectFrameEqual(readSingle(encodePublicAuditCaptureFrameV2(complete)), complete);
    }
    for (const causeCode of TERMINAL_CAUSES) {
      for (const kind of ["abort", "error"] as const) {
        const terminal = validFrame(kind, { causeCode }, new Uint8Array(), null);
        expectFrameEqual(readSingle(encodePublicAuditCaptureFrameV2(terminal)), terminal);
      }
    }
  });

  it("round-trips consent action outcomes and rejects invalid result/cause pairs", () => {
    const kind = "consent_action_result" as PublicAuditCaptureFrameV2["kind"];
    const promptId = IDENTITY.requestId;
    const applied = validFrame(kind, {
      promptId, requiredIntent: "reject_all", outcome: "applied", causeCode: null,
    });
    expectFrameEqual(readSingle(encodePublicAuditCaptureFrameV2(applied)), applied);

    for (const requiredIntent of ["accept_all", "withdraw"] as const) {
      const action = validFrame(kind, { promptId, requiredIntent, outcome: "applied", causeCode: null });
      expectFrameEqual(readSingle(encodePublicAuditCaptureFrameV2(action)), action);
    }

    for (const causeCode of CONSENT_ACTION_CAUSES) {
      const notApplied = validFrame(kind, {
        promptId, requiredIntent: "reject_optional", outcome: "not_applied", causeCode,
      });
      expectFrameEqual(readSingle(encodePublicAuditCaptureFrameV2(notApplied)), notApplied);
    }
    for (const metadata of [
      { promptId, requiredIntent: "accept_all", outcome: "applied", causeCode: "capture_timeout" },
      { promptId, requiredIntent: "reject_all", outcome: "uncertain", causeCode: null },
      { promptId, requiredIntent: "reject_all", outcome: "not_applied", causeCode: "free_form_error" },
      { promptId, requiredIntent: "reject_all", outcome: "applied", causeCode: "capture_timeout" },
      { promptId: "not-a-uuid", requiredIntent: "reject_all", outcome: "applied", causeCode: null },
    ]) {
      expect(() => encodePublicAuditCaptureFrameV2(validFrame(kind, metadata)))
        .toThrow("public_audit_capture_frame_v2_invalid");
    }
    expect(() => encodePublicAuditCaptureFrameV2(validFrame(kind, {
      promptId, requiredIntent: "reject_all", outcome: "applied", causeCode: null,
    }, Buffer.from("{}")))).toThrow("public_audit_capture_frame_v2_invalid");
  });

  it("accepts all seven attributions and binds checkpoint index to attribution", () => {
    CHECKPOINTS.forEach((attribution, checkpointIndex) => {
      const checkpoint = validFrame("capture_checkpoint", { checkpointIndex }, new Uint8Array(), attribution);
      expectFrameEqual(readSingle(encodePublicAuditCaptureFrameV2(checkpoint)), checkpoint);
    });
    const wrongIndex = validFrame("capture_checkpoint", { checkpointIndex: 1 });
    expect(() => encodePublicAuditCaptureFrameV2(wrongIndex)).toThrow("public_audit_capture_frame_v2_invalid");
    const invalidSchedule = validFrame("checkpoint_fact", { source: "navigation", factSequence: 1 }, Buffer.from("{}"), {
      branch: "reject", phase: "accepted", checkpoint: "after_action",
    } as PublicAuditCaptureFrameV2["attribution"]);
    expect(() => encodePublicAuditCaptureFrameV2(invalidSchedule)).toThrow("public_audit_capture_frame_v2_invalid");
  });

  it("rejects unknown fact sources, count keys, and terminal causes", () => {
    const invalidFact = validFrame("checkpoint_fact", { source: "raw_payload", factSequence: 1 }, Buffer.from("{}"));
    expect(() => encodePublicAuditCaptureFrameV2(invalidFact)).toThrow("public_audit_capture_frame_v2_invalid");
    const invalidCounts = validFrame("checkpoint_complete", {
      status: "complete", causeCode: null, counts: { ...sourceCounts(), undeclared: 0 },
    });
    expect(() => encodePublicAuditCaptureFrameV2(invalidCounts)).toThrow("public_audit_capture_frame_v2_invalid");
    const invalidCause = validFrame("abort", { causeCode: "arbitrary_error_text" }, new Uint8Array(), null);
    expect(() => encodePublicAuditCaptureFrameV2(invalidCause)).toThrow("public_audit_capture_frame_v2_invalid");
  });

  it("requires exact source coverage and coherent complete status", () => {
    const base = { status: "complete", causeCode: null, counts: sourceCounts(), sourceCoverage: sourceCoverage() };
    expect(() => encodePublicAuditCaptureFrameV2(validFrame("checkpoint_complete", {
      ...base, sourceCoverage: { ...sourceCoverage(), unknown: { status: "complete", causeCode: null } },
    }))).toThrow("public_audit_capture_frame_v2_invalid");
    expect(() => encodePublicAuditCaptureFrameV2(validFrame("checkpoint_complete", {
      ...base, sourceCoverage: { ...sourceCoverage(), dns: { status: "incomplete", causeCode: null } },
    }))).toThrow("public_audit_capture_frame_v2_invalid");
    expect(() => encodePublicAuditCaptureFrameV2(validFrame("checkpoint_complete", {
      ...base, sourceCoverage: { ...sourceCoverage(), dns: { status: "incomplete", causeCode: "not_allowlisted" } },
    }))).toThrow("public_audit_capture_frame_v2_invalid");
    expect(() => encodePublicAuditCaptureFrameV2(validFrame("checkpoint_complete", {
      ...base, sourceCoverage: { ...sourceCoverage(), dns: { status: "incomplete", causeCode: "capture_observation_incomplete" } },
    }))).toThrow("public_audit_capture_frame_v2_invalid");
    expectFrameEqual(readSingle(encodePublicAuditCaptureFrameV2(validFrame("checkpoint_complete", {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
      sourceCoverage: { ...sourceCoverage(), dns: { status: "incomplete", causeCode: "capture_observation_incomplete" } },
    }))), validFrame("checkpoint_complete", {
      status: "incomplete", causeCode: "capture_observation_incomplete", counts: sourceCounts(),
      sourceCoverage: { ...sourceCoverage(), dns: { status: "incomplete", causeCode: "capture_observation_incomplete" } },
    }));
  });

  it("requires a boolean image-availability signal on consent prompts", () => {
    const base = {
      promptId: IDENTITY.requestId, requiredIntent: "reject_all", width: 1, height: 1, controlCount: 0,
    };
    expect(() => encodePublicAuditCaptureFrameV2(validFrame("consent_prompt", base, Buffer.from('{"controls":[]}'))))
      .toThrow("public_audit_capture_frame_v2_invalid");
    expect(() => encodePublicAuditCaptureFrameV2(validFrame("consent_prompt", { ...base, imageAvailable: "false" }, Buffer.from('{"controls":[]}'))))
      .toThrow("public_audit_capture_frame_v2_invalid");
    for (const imageAvailable of [false, true]) {
      const prompt = validFrame("consent_prompt", { ...base, imageAvailable }, Buffer.from('{"controls":[]}'));
      expectFrameEqual(readSingle(encodePublicAuditCaptureFrameV2(prompt)), prompt);
    }
  });

  it("decodes a prefix, header, and payload split at arbitrary byte boundaries", () => {
    const frame = validFrames().find(({ kind }) => kind === "consent_prompt")!;
    const wire = encodePublicAuditCaptureFrameV2(frame);
    const decoder = createPublicAuditCaptureFrameDecoderV2({ authorize: () => true });
    let decodedFrame: PublicAuditCaptureFrameV2 | null = null;

    for (let index = 0; index < wire.length; index += 1) {
      const result = decoder.push(wire.subarray(index, index + 1));
      decodedFrame = result.frame;
      if (index < wire.length - 1) expect(result.frame).toBeNull();
    }

    expect(decodedFrame).not.toBeNull();
    expectFrameEqual(decodedFrame!, frame);
    decoder.finish();
  });

  it("returns trailing bytes as a view and processes only one frame per call", () => {
    const [first, second] = validFrames();
    const firstWire = encodePublicAuditCaptureFrameV2(first!);
    const secondWire = encodePublicAuditCaptureFrameV2(second!);
    const combined = Buffer.concat([firstWire, secondWire]);
    const decoder = createPublicAuditCaptureFrameDecoderV2({ authorize: () => true });

    const one = decoder.push(combined);
    expectFrameEqual(one.frame!, first!);
    expect(one.consumedBytes).toBe(firstWire.length);
    expect(one.remainder).toHaveLength(secondWire.length);
    expect(one.remainder.buffer).toBe(combined.buffer);

    const two = decoder.push(one.remainder);
    expectFrameEqual(two.frame!, second!);
    expect(two.remainder).toHaveLength(0);
    decoder.finish();
  });

  it("authorizes the complete validated header before retaining payload bytes", () => {
    const frame = validFrames().find(({ kind }) => kind === "checkpoint_fact")!;
    const wire = encodePublicAuditCaptureFrameV2(frame);
    const authorize = vi.fn(() => false);
    const decoder = createPublicAuditCaptureFrameDecoderV2({ authorize });

    expect(() => decoder.push(wire)).toThrow("public_audit_capture_frame_v2_invalid");
    expect(authorize).toHaveBeenCalledOnce();
    expect(authorize).toHaveBeenCalledWith(expect.objectContaining({ kind: "checkpoint_fact", payloadBytes: frame.payloadBytes }),
      wire.readUInt32BE(0));
    decoder.finish();
  });

  it("reports the actual UTF-8 header wire length, including harmless JSON whitespace", () => {
    const frame = validFrames().find(({ kind }) => kind === "checkpoint_fact")!;
    const wire = encodePublicAuditCaptureFrameV2(frame);
    const compactHeaderLength = wire.readUInt32BE(0);
    const header = wire.subarray(4, 4 + compactHeaderLength).toString("utf8");
    const spacedHeader = Buffer.from(header.replace(/,/gu, ", "), "utf8");
    const spacedWire = Buffer.concat([
      Buffer.from([spacedHeader.byteLength >>> 24, spacedHeader.byteLength >>> 16,
        spacedHeader.byteLength >>> 8, spacedHeader.byteLength]),
      spacedHeader,
      wire.subarray(4 + compactHeaderLength),
    ]);
    const authorize = vi.fn(() => false);
    const decoder = createPublicAuditCaptureFrameDecoderV2({ authorize });

    expect(() => decoder.push(spacedWire)).toThrow("public_audit_capture_frame_v2_invalid");
    expect(authorize).toHaveBeenCalledWith(expect.objectContaining({ kind: "checkpoint_fact" }), spacedHeader.byteLength);
  });

  it("accepts EOF only between frames and rejects truncated prefix, header, or payload", () => {
    const wire = encodePublicAuditCaptureFrameV2(validFrames().find(({ kind }) => kind === "consent_image")!);
    for (const truncated of [wire.subarray(0, 2), wire.subarray(0, 7), wire.subarray(0, wire.length - 1)]) {
      const decoder = createPublicAuditCaptureFrameDecoderV2({ authorize: () => true });
      decoder.push(truncated);
      expect(() => decoder.finish()).toThrow("public_audit_capture_frame_v2_invalid");
    }
    createPublicAuditCaptureFrameDecoderV2({ authorize: () => true }).finish();
  });

  it("rejects invalid header lengths, schema keys, IDs, attribution, and payload lengths", () => {
    const valid = validFrames()[0]!;
    for (const length of [0, 4_097, 0xffff_ffff]) {
      const prefix = Buffer.alloc(4);
      prefix.writeUInt32BE(length);
      expect(() => createPublicAuditCaptureFrameDecoderV2({ authorize: () => true }).push(prefix))
        .toThrow("public_audit_capture_frame_v2_invalid");
    }

    const invalidFrames = [
      { ...valid, extra: true },
      { ...valid, identity: { ...IDENTITY, extra: "nope" } },
      { ...valid, identity: { ...IDENTITY, runId: IDENTITY.analysisId } },
      { ...valid, attribution: { ...ATTRIBUTION, extra: true } },
      { ...valid, metadata: { ...valid.metadata, extra: true } },
      { ...valid, payloadBytes: valid.payloadBytes + 1 },
      { ...valid, kind: "start", attribution: ATTRIBUTION },
      { ...valid, kind: "ready", attribution: null, payloadBytes: 1, payload: Uint8Array.of(1) },
      { ...valid, kind: "consent_image", metadata: { promptId: IDENTITY.requestId, mediaType: "image/jpeg" }, payload: PNG,
        payloadBytes: PNG.byteLength },
    ];
    for (const candidate of invalidFrames) {
      expect(() => encodePublicAuditCaptureFrameV2(candidate as PublicAuditCaptureFrameV2))
        .toThrow("public_audit_capture_frame_v2_invalid");
    }
  });

  it("rejects invalid UTF-8, duplicate JSON keys, malformed JSON, and incorrect PNG signature", () => {
    const frame = validFrames()[0]!;
    const header = headerOf(frame);
    const canonical = JSON.stringify(header);
    const duplicate = canonical.replace('"protocolVersion":2,', '"protocolVersion":2,"protocolVersion":2,');
    for (const wire of [
      wireFromText(duplicate, new Uint8Array()),
      wireFromBytes(Uint8Array.of(0xff), new Uint8Array()),
      wireFromText("{", new Uint8Array()),
    ]) {
      expect(() => createPublicAuditCaptureFrameDecoderV2({ authorize: () => true }).push(wire))
        .toThrow("public_audit_capture_frame_v2_invalid");
    }

    const imageHeader = headerOf(validFrames().find(({ kind }) => kind === "consent_image")!);
    const invalidImageHeader = { ...imageHeader, payloadBytes: 8 };
    expect(() => createPublicAuditCaptureFrameDecoderV2({ authorize: () => true })
      .push(wireFromText(JSON.stringify(invalidImageHeader), Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]))))
      .toThrow("public_audit_capture_frame_v2_invalid");

    const jsonHeader = headerOf(validFrames().find(({ kind }) => kind === "consent_prompt")!);
    const duplicatePayload = Buffer.from('{"controls":[],"controls":[]}', "utf8");
    const changedJsonHeader = { ...jsonHeader, payloadBytes: duplicatePayload.byteLength };
    expect(() => createPublicAuditCaptureFrameDecoderV2({ authorize: () => true })
      .push(wireFromText(JSON.stringify(changedJsonHeader), duplicatePayload)))
      .toThrow("public_audit_capture_frame_v2_invalid");
  });

  it("enforces the payload and encoded-header limits before emitting a frame", () => {
    const valid = validFrames()[0]!;
    expect(() => encodePublicAuditCaptureFrameV2({
      ...valid,
      kind: "consent_prompt",
      attribution: ATTRIBUTION,
      metadata: { promptId: IDENTITY.requestId, requiredIntent: "reject_all", width: 1, height: 1, controlCount: 0, imageAvailable: true },
      payload: new Uint8Array(524_289),
      payloadBytes: 524_289,
    })).toThrow("public_audit_capture_frame_v2_invalid");

    expect(() => encodePublicAuditCaptureFrameV2({
      ...valid,
      kind: "start",
      attribution: null,
      metadata: {
        requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 1,
        proxyUrl: "x".repeat(5_000), profileVersion: "public-audit-v1", branch: "reject",
      },
    } as PublicAuditCaptureFrameV2)).toThrow("public_audit_capture_frame_v2_invalid");
    const oversizedUrl = {
      ...valid,
      metadata: {
        requestedHostname: "example.org", targetUrl: "x".repeat(2_049), deadlineAt: 1,
        proxyUrl: "http://proxy.internal:8080", profileVersion: "public-audit-v1", branch: "reject",
      },
    } as PublicAuditCaptureFrameV2;
    expect(() => encodePublicAuditCaptureFrameV2(oversizedUrl)).toThrow("public_audit_capture_frame_v2_invalid");
  });

  it("accepts exact maximum header, URL, and payload sizes", () => {
    const urlPrefix = "https://example.org/";
    const baseStart = validFrames()[0]!;
    const maxUrlStart = {
      ...baseStart,
      metadata: {
        ...baseStart.metadata,
        targetUrl: `${urlPrefix}${"x".repeat(2_048 - Buffer.byteLength(urlPrefix, "utf8"))}`,
      },
    };
    const currentHeaderLength = encodePublicAuditCaptureFrameV2(maxUrlStart).readUInt32BE(0);
    const currentProxy = String(baseStart.metadata.proxyUrl);
    const maxHeaderStart = {
      ...maxUrlStart,
      metadata: {
        ...maxUrlStart.metadata,
        proxyUrl: `${currentProxy}${"x".repeat(4_096 - currentHeaderLength)}`,
      },
    };
    expect(encodePublicAuditCaptureFrameV2(maxHeaderStart).readUInt32BE(0)).toBe(4_096);

    const maxPng = new Uint8Array(524_288);
    maxPng.set(PNG.subarray(0, 8));
    const image = validFrame("consent_image", { promptId: IDENTITY.requestId, mediaType: "image/png" }, maxPng);
    expectFrameEqual(readSingle(encodePublicAuditCaptureFrameV2(image)), image);
  });
});

function readSingle(wire: Uint8Array): PublicAuditCaptureFrameV2 {
  const decoder = createPublicAuditCaptureFrameDecoderV2({ authorize: () => true });
  const result = decoder.push(wire);
  expect(result.remainder).toHaveLength(0);
  expect(result.frame).not.toBeNull();
  decoder.finish();
  return result.frame!;
}

function expectFrameEqual(actual: PublicAuditCaptureFrameV2, expected: PublicAuditCaptureFrameV2): void {
  expect(headerOf(actual)).toEqual(headerOf(expected));
  expect(Buffer.from(actual.payload)).toEqual(Buffer.from(expected.payload));
}

function headerOf(frame: PublicAuditCaptureFrameV2): PublicAuditCaptureFrameHeaderV2 {
  return {
    protocolVersion: frame.protocolVersion,
    kind: frame.kind,
    sequence: frame.sequence,
    payloadBytes: frame.payloadBytes,
    identity: frame.identity,
    attribution: frame.attribution,
    metadata: frame.metadata,
  };
}

function wireFromText(headerText: string, payload: Uint8Array): Buffer {
  return wireFromBytes(Buffer.from(headerText, "utf8"), payload);
}

function wireFromBytes(headerBytes: Uint8Array, payload: Uint8Array): Buffer {
  const wire = Buffer.alloc(4 + headerBytes.byteLength + payload.byteLength);
  wire.writeUInt32BE(headerBytes.byteLength, 0);
  Buffer.from(headerBytes.buffer, headerBytes.byteOffset, headerBytes.byteLength).copy(wire, 4);
  Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength).copy(wire, 4 + headerBytes.byteLength);
  return wire;
}

function validFrames(): PublicAuditCaptureFrameV2[] {
  const frame = (
    kind: PublicAuditCaptureFrameV2["kind"],
    metadata: Record<string, unknown>,
    payload: Uint8Array = new Uint8Array(),
    attribution: PublicAuditCaptureFrameV2["attribution"] = ATTRIBUTION,
  ): PublicAuditCaptureFrameV2 => ({
    protocolVersion: 2,
    kind,
    sequence: 1,
    payloadBytes: payload.byteLength,
    identity: IDENTITY,
    attribution,
    metadata,
    payload,
  });
  const json = (value: unknown) => Buffer.from(JSON.stringify(value), "utf8");
  const nullAttribution = null;
  return [
    frame("start", {
      requestedHostname: "example.org", targetUrl: "https://example.org/", deadlineAt: 1,
      proxyUrl: "http://proxy.internal:8080", profileVersion: "public-audit-v1", branch: "reject",
    }, new Uint8Array(), nullAttribution),
    frame("ready", {}, new Uint8Array(), nullAttribution),
    frame("capture_checkpoint", { checkpointIndex: 0 }),
    frame("budget_reserve", { byteLength: 64, purpose: "captured_evidence" }),
    frame("budget_grant", { requestSequence: 1, decision: "granted", causeCode: null }),
    frame("consent_prompt", {
      promptId: IDENTITY.requestId, requiredIntent: "reject_all", width: 1280, height: 800, controlCount: 1, imageAvailable: true,
    }, json({ controls: [] })),
    frame("consent_image", { promptId: IDENTITY.requestId, mediaType: "image/png" }, PNG),
    frame("consent_decision", {
      promptId: IDENTITY.requestId, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "c1",
    }),
    frame("consent_action_result", {
      promptId: IDENTITY.requestId, requiredIntent: "reject_all", outcome: "applied", causeCode: null,
    }),
    frame("checkpoint_fact", { source: "navigation", factSequence: 1 }, json({ kind: "requested_document" })),
    frame("checkpoint_complete", {
      status: "complete", causeCode: null, counts: sourceCounts(), sourceCoverage: sourceCoverage(),
    }),
    frame("close", {}, new Uint8Array(), nullAttribution),
    frame("closed", {}, new Uint8Array(), nullAttribution),
    frame("abort", { causeCode: "capture_timeout" }, new Uint8Array(), nullAttribution),
    frame("error", { causeCode: "capture_protocol_failed" }, new Uint8Array(), nullAttribution),
  ];
}

function validFrame(
  kind: PublicAuditCaptureFrameV2["kind"],
  metadata: Record<string, unknown>,
  payload: Uint8Array = new Uint8Array(),
  attribution: PublicAuditCaptureFrameV2["attribution"] = ATTRIBUTION,
): PublicAuditCaptureFrameV2 {
  return {
    protocolVersion: 2, kind, sequence: 1, payloadBytes: payload.byteLength, identity: IDENTITY,
    attribution, metadata, payload,
  };
}

function sourceCounts(): Record<(typeof SOURCES)[number], number> {
  return Object.fromEntries(SOURCES.map((source) => [source, 1])) as Record<(typeof SOURCES)[number], number>;
}

function sourceCoverage(): Record<(typeof SOURCES)[number], { status: "complete"; causeCode: null }> {
  return Object.fromEntries(SOURCES.map((source) => [source, { status: "complete", causeCode: null }])) as
    Record<(typeof SOURCES)[number], { status: "complete"; causeCode: null }>;
}
