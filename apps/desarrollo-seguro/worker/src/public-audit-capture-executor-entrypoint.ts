import {
  handlePublicAuditCaptureLineV1,
  PUBLIC_AUDIT_CAPTURE_MAX_REQUEST_BYTES_V1,
} from "./public-audit-capture-runner-v1.js";

const MAX_INPUT_BYTES = PUBLIC_AUDIT_CAPTURE_MAX_REQUEST_BYTES_V1 + 1;

async function main(): Promise<void> {
  try {
    const line = await readOneLine(process.stdin);
    const output = await handlePublicAuditCaptureLineV1(line, process.env.DS_PUBLIC_AUDIT_PROXY_URL);
    process.stdout.write(output);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const safeCode = new Set([
      "public_audit_capture_request_too_large",
      "public_audit_capture_request_invalid",
      "public_audit_capture_response_invalid",
      "public_audit_capture_response_too_large",
    ]).has(message) ? message : "public_audit_capture_failed";
    process.stderr.write(`${safeCode}\n`);
    process.exitCode = 1;
  }
}

async function readOneLine(stream: AsyncIterable<Uint8Array>): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size > MAX_INPUT_BYTES) throw new Error("public_audit_capture_request_too_large");
    chunks.push(Buffer.from(chunk));
  }
  const input = Buffer.concat(chunks).toString("utf8");
  const line = input.endsWith("\n") ? input.slice(0, -1) : input;
  if (line.includes("\n") || line.includes("\r") || Buffer.byteLength(line, "utf8") > PUBLIC_AUDIT_CAPTURE_MAX_REQUEST_BYTES_V1) {
    throw new Error("public_audit_capture_request_invalid");
  }
  return line;
}

await main();
