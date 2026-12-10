import { describe, expect, it } from "vitest";
import { createPublicAuditCaptureSessionLineReaderV1 } from "./public-audit-capture-session-line-reader-v1.js";

function chunks(...values: string[]): AsyncIterable<Uint8Array> {
  return { async *[Symbol.asyncIterator]() { for (const value of values) yield Buffer.from(value); } };
}

describe("public audit capture session line reader v1", () => {
  it("joins fragmented UTF-8 frames and preserves multiple lines from one chunk", async () => {
    const reader = createPublicAuditCaptureSessionLineReaderV1(chunks('{"kind":"sta', 'rt","label":"Rechazo ✓"}\n{"kind":"close"}\n'));
    await expect(reader.receiveLine()).resolves.toBe('{"kind":"start","label":"Rechazo ✓"}');
    await expect(reader.receiveLine()).resolves.toBe('{"kind":"close"}');
  });

  it("rejects an oversized frame before returning it", async () => {
    const reader = createPublicAuditCaptureSessionLineReaderV1(chunks(`{"value":"${"x".repeat(4_100)}"}\n`));
    await expect(reader.receiveLine()).rejects.toThrow("public_audit_capture_session_input_too_large");
  });

  it("accepts at most the start and one command frame", async () => {
    const reader = createPublicAuditCaptureSessionLineReaderV1(chunks("{}\n{}\n{}\n"));
    await reader.receiveLine();
    await reader.receiveLine();
    await expect(reader.receiveLine()).rejects.toThrow("public_audit_capture_session_frame_count_exceeded");
  });

  it("rejects a partial trailing frame and reports clean EOF distinctly", async () => {
    const partial = createPublicAuditCaptureSessionLineReaderV1(chunks("{\"kind\":\"start\"}"));
    await expect(partial.receiveLine()).rejects.toThrow("public_audit_capture_session_framing_invalid");
    const empty = createPublicAuditCaptureSessionLineReaderV1(chunks());
    await expect(empty.receiveLine()).rejects.toThrow("public_audit_capture_session_child_closed");
  });
});
