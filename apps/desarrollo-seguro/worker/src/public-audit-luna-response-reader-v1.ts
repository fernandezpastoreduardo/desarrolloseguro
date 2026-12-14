import { PublicAuditLunaResponsesErrorV1 } from "./public-audit-luna-responses-error-v1.js";

/** Reads the bounded Responses envelope and extracts only its JSON model output. */
export async function readPublicAuditLunaResponseV1(response: Response, maxBytes: number): Promise<unknown> {
  const responseBody = await readBoundedBody(response, maxBytes);
  const envelope = parseJson(responseBody);
  const modelText = extractModelText(envelope);
  try {
    return JSON.parse(modelText) as unknown;
  } catch {
    throw new PublicAuditLunaResponsesErrorV1("response_invalid");
  }
}

async function readBoundedBody(response: Response, maxBytes: number): Promise<string> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw new PublicAuditLunaResponsesErrorV1("response_too_large");
  }
  if (!response.body) throw new PublicAuditLunaResponsesErrorV1("response_invalid");

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw new PublicAuditLunaResponsesErrorV1("response_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw new PublicAuditLunaResponsesErrorV1("response_invalid");
  }
}

function extractModelText(input: unknown): string {
  if (!isRecord(input)) throw new PublicAuditLunaResponsesErrorV1("response_invalid");
  if (input.status !== "completed") throw new PublicAuditLunaResponsesErrorV1("response_incomplete");
  if (!Array.isArray(input.output)) throw new PublicAuditLunaResponsesErrorV1("response_invalid");

  const textParts: string[] = [];
  for (const item of input.output) {
    if (!isRecord(item)) throw new PublicAuditLunaResponsesErrorV1("response_invalid");
    if (isToolCallType(item.type)) throw new PublicAuditLunaResponsesErrorV1("response_invalid");
    if (item.type !== "message" || item.role !== "assistant" || !Array.isArray(item.content)) continue;
    for (const content of item.content) {
      if (!isRecord(content)) throw new PublicAuditLunaResponsesErrorV1("response_invalid");
      if (content.type === "refusal") throw new PublicAuditLunaResponsesErrorV1("model_refusal");
      if (content.type !== "output_text") continue;
      if (typeof content.text !== "string") throw new PublicAuditLunaResponsesErrorV1("response_invalid");
      textParts.push(content.text);
    }
  }
  if (textParts.length !== 1) throw new PublicAuditLunaResponsesErrorV1("response_invalid");
  return textParts[0] ?? "";
}

function isToolCallType(value: unknown): boolean {
  return typeof value === "string" && (value.endsWith("_call") || value.endsWith("_call_output"));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
