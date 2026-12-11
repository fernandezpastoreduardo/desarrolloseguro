export const PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_LINE_BYTES_V1 = 4 * 1024;
export const PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_FRAMES_V1 = 6;
export const PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_TOTAL_BYTES_V1 =
  PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_FRAMES_V1 *
  (PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_LINE_BYTES_V1 + 2);
const MAX_TOTAL_INPUT_BYTES = PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_TOTAL_BYTES_V1;

/** Reads the bounded start and consent-flow commands from a duplex browser process. */
export function createPublicAuditCaptureSessionLineReaderV1(
  input: AsyncIterable<Uint8Array>,
): { receiveLine(): Promise<string> } {
  const iterator = input[Symbol.asyncIterator]();
  let pending = Buffer.alloc(0);
  let totalBytes = 0;
  let frameCount = 0;
  let ended = false;
  let failed = false;

  return {
    async receiveLine() {
      if (failed) throw new Error("public_audit_capture_session_framing_invalid");
      if (frameCount >= PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_FRAMES_V1) {
        failed = true;
        throw new Error("public_audit_capture_session_frame_count_exceeded");
      }

      while (true) {
        const newline = pending.indexOf(0x0a);
        if (newline >= 0) {
          let raw = pending.subarray(0, newline);
          pending = pending.subarray(newline + 1);
          if (raw.at(-1) === 0x0d) raw = raw.subarray(0, -1);
          if (raw.byteLength === 0 || raw.byteLength > PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_LINE_BYTES_V1) {
            return fail("public_audit_capture_session_input_too_large");
          }
          const line = raw.toString("utf8");
          if (!Buffer.from(line, "utf8").equals(raw)) return fail("public_audit_capture_session_framing_invalid");
          frameCount += 1;
          return line;
        }

        if (pending.byteLength > PUBLIC_AUDIT_CAPTURE_SESSION_INPUT_MAX_LINE_BYTES_V1) {
          return fail("public_audit_capture_session_input_too_large");
        }
        if (ended) {
          if (pending.byteLength > 0) return fail("public_audit_capture_session_framing_invalid");
          throw new Error("public_audit_capture_session_child_closed");
        }

        let next: IteratorResult<Uint8Array>;
        try { next = await iterator.next(); } catch { return fail("public_audit_capture_session_input_failed"); }
        if (next.done) {
          ended = true;
          continue;
        }
        const chunk = Buffer.from(next.value);
        totalBytes += chunk.byteLength;
        if (totalBytes > MAX_TOTAL_INPUT_BYTES) return fail("public_audit_capture_session_input_too_large");
        pending = Buffer.concat([pending, chunk]);
      }
    },
  };

  function fail(code: string): never {
    failed = true;
    throw new Error(code);
  }
}
