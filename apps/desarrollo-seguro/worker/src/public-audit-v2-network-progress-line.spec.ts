import { describe, expect, it } from "vitest";
import {
  createNetworkPhaseWriter,
  parsePublicAuditV2NetworkProgressLine,
  serializePublicAuditV2NetworkProgressLine,
  type PublicAuditV2NetworkPhaseEvent,
} from "./public-audit-v2-network-progress-line.js";

const REQUEST_ID = "5f0f3c0e-7f7b-4a57-9d2e-0c5f1b6a9e11";

describe("public audit V2 network progress lines", () => {
  it("serializes exactly the protocol version, the request and the phase, with no observed data", () => {
    const line = serializePublicAuditV2NetworkProgressLine(REQUEST_ID, { stage: "navigation", code: "started" });

    expect(line.endsWith("\n")).toBe(true);
    expect(JSON.parse(line)).toEqual({
      protocolVersion: 1,
      requestId: REQUEST_ID,
      progress: { stage: "navigation", code: "started" },
    });
  });

  it("parses every allowed event back into the same phase", () => {
    const events: PublicAuditV2NetworkPhaseEvent[] = [
      { stage: "target_resolution", code: "completed" },
      { stage: "target_resolution", code: "partial" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "completed" },
      { stage: "navigation", code: "partial" },
      { stage: "navigation", code: "failed" },
    ];
    for (const event of events) {
      expect(parsePublicAuditV2NetworkProgressLine(serializePublicAuditV2NetworkProgressLine(REQUEST_ID, event), REQUEST_ID)).toEqual(event);
    }
  });

  it("rejects phases and codes outside the network vocabulary", () => {
    const invalid = [
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "failed" },
      { stage: "navigation", code: "unavailable" },
      { stage: "capture", code: "completed" },
      { stage: "deterministic_checks", code: "started" },
    ];
    for (const progress of invalid) {
      const text = JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, progress });
      expect(() => parsePublicAuditV2NetworkProgressLine(text, REQUEST_ID)).toThrow("public_audit_v2_browser_output_invalid");
    }
  });

  it("rejects a line of another request, a wrong version, extra keys and non-object shapes", () => {
    const valid = { protocolVersion: 1, requestId: REQUEST_ID, progress: { stage: "navigation", code: "started" } };
    const invalid = [
      { ...valid, requestId: "9b2e7c41-0000-4000-8000-000000000000" },
      { ...valid, protocolVersion: 2 },
      { ...valid, hostname: "sample.example.net" },
      { ...valid, progress: { stage: "navigation", code: "started", extra: true } },
    ];
    for (const value of invalid) {
      expect(() => parsePublicAuditV2NetworkProgressLine(JSON.stringify(value), REQUEST_ID)).toThrow();
    }
    expect(() => parsePublicAuditV2NetworkProgressLine("not json", REQUEST_ID)).toThrow();
    expect(() => parsePublicAuditV2NetworkProgressLine("[]", REQUEST_ID)).toThrow();
    expect(() => parsePublicAuditV2NetworkProgressLine("null", REQUEST_ID)).toThrow();
  });

  it("writes lines only when the request asks for network progress", () => {
    const written: string[] = [];
    expect(createNetworkPhaseWriter({ requestId: REQUEST_ID }, (line) => written.push(line))).toBeUndefined();

    const writer = createNetworkPhaseWriter({ requestId: REQUEST_ID, networkProgress: true }, (line) => written.push(line));
    writer?.({ stage: "target_resolution", code: "completed" });

    expect(written).toEqual([serializePublicAuditV2NetworkProgressLine(REQUEST_ID, { stage: "target_resolution", code: "completed" })]);
  });
});
