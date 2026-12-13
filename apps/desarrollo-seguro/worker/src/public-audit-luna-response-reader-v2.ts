import { PublicAuditLunaResponsesErrorV2 } from "./public-audit-luna-responses-error-v2.js";

export async function readPublicAuditLunaResponseV2(response: Response, maxBytes: number): Promise<unknown> {
  const declaredBytes = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw new PublicAuditLunaResponsesErrorV2("response_too_large");
  }
  if (!response.body) throw new PublicAuditLunaResponsesErrorV2("response_invalid");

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
        throw new PublicAuditLunaResponsesErrorV2("response_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  let envelope: unknown;
  try {
    envelope = JSON.parse(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8")) as unknown;
  } catch {
    throw new PublicAuditLunaResponsesErrorV2("response_invalid");
  }
  return extractOutput(envelope);
}

function extractOutput(input: unknown): unknown {
  if (!isRecord(input)) throw new PublicAuditLunaResponsesErrorV2("response_invalid");
  if (input.status !== "completed") throw new PublicAuditLunaResponsesErrorV2("response_incomplete");
  if (!Array.isArray(input.output)) throw new PublicAuditLunaResponsesErrorV2("response_invalid");
  const texts: string[] = [];
  for (const item of input.output) {
    if (!isRecord(item)) throw new PublicAuditLunaResponsesErrorV2("response_invalid");
    if (typeof item.type === "string" && (item.type.endsWith("_call") || item.type.endsWith("_call_output"))) {
      throw new PublicAuditLunaResponsesErrorV2("response_invalid");
    }
    if (item.type !== "message" || item.role !== "assistant" || !Array.isArray(item.content)) continue;
    for (const content of item.content) {
      if (!isRecord(content)) throw new PublicAuditLunaResponsesErrorV2("response_invalid");
      if (content.type === "refusal") throw new PublicAuditLunaResponsesErrorV2("model_refusal");
      if (content.type === "output_text") {
        if (typeof content.text !== "string") throw new PublicAuditLunaResponsesErrorV2("response_invalid");
        texts.push(content.text);
      }
    }
  }
  if (texts.length !== 1) throw new PublicAuditLunaResponsesErrorV2("response_invalid");
  try {
    return JSON.parse(texts[0] ?? "") as unknown;
  } catch {
    throw new PublicAuditLunaResponsesErrorV2("response_invalid");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
