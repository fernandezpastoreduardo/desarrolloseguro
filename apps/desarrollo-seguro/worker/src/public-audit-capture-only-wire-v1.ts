export const PUBLIC_AUDIT_CAPTURE_ONLY_REQUEST_MAX_BYTES_V1 = 4 * 1024;
export const PUBLIC_AUDIT_CAPTURE_ONLY_READY_MAX_BYTES_V1 = 4 * 1024;
export const PUBLIC_AUDIT_CAPTURE_ONLY_RESULT_MAX_BYTES_V1 = 2 * 1024 * 1024;

/** Encodes one bounded, canonical UTF-8 JSON frame terminated by LF. */
export function encodePublicAuditCaptureOnlyJsonLineV1(value: unknown, maximumBytes: number): Buffer {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes < 2) throw new Error("public_audit_capture_only_frame_limit_invalid");
  const frame = Buffer.from(`${JSON.stringify(value)}\n`, "utf8");
  if (frame.byteLength > maximumBytes) throw new Error("public_audit_capture_only_frame_too_large");
  return frame;
}
