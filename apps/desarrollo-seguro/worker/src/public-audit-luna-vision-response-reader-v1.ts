import {
  parsePublicAuditLunaVisionCaptureOutputsV1,
  PUBLIC_AUDIT_LUNA_VISION_MODEL_ID_V1,
  PublicAuditLunaVisionContractError,
  type PublicAuditLunaVisionCaptureOutputV1,
  type PublicAuditLunaVisionLoadV1,
} from "@desarrolloseguro/core";
import { PublicAuditLunaVisionCallFailureV1 } from "./public-audit-luna-vision-call-failure-v1.js";

/** Tope de lectura del cuerpo de respuesta (decisión del transporte: mismo valor que V1; la spec no fija otro). */
export const PUBLIC_AUDIT_LUNA_VISION_MAX_RESPONSE_BYTES_V1 = 256 * 1_024;

/**
 * Lee el sobre de Responses dentro del tope y extrae las salidas por captura de una carga. Clasifica: rechazo del
 * modelo como `refusal`; cualquier otra desviación (JSON malformado, herramienta, respuesta incompleta, modelo distinto,
 * esquema o `captureId` no válidos, tamaño excesivo) como `invalid_response`.
 */
export async function readPublicAuditLunaVisionCapturesV1(
  response: Response,
  load: PublicAuditLunaVisionLoadV1,
  maxBytes: number = PUBLIC_AUDIT_LUNA_VISION_MAX_RESPONSE_BYTES_V1,
): Promise<PublicAuditLunaVisionCaptureOutputV1[]> {
  const envelope = parseJson(await readBoundedText(response, maxBytes));
  const modelText = extractModelText(envelope);
  return parseCapturesEnvelope(parseJson(modelText), load);
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw invalidResponse();
  }
  if (!response.body) throw invalidResponse();

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw invalidResponse();
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString("utf8");
}

function extractModelText(envelope: unknown): string {
  if (!isRecord(envelope)) throw invalidResponse();
  if (envelope.model !== PUBLIC_AUDIT_LUNA_VISION_MODEL_ID_V1) throw invalidResponse();
  if (envelope.status !== "completed" || !Array.isArray(envelope.output)) throw invalidResponse();

  const textParts: string[] = [];
  for (const item of envelope.output) {
    if (!isRecord(item) || typeof item.type !== "string") throw invalidResponse();
    if (item.type.endsWith("_call") || item.type.endsWith("_call_output")) throw invalidResponse();
    if (item.type !== "message" || item.role !== "assistant" || !Array.isArray(item.content)) continue;
    for (const content of item.content) {
      if (!isRecord(content)) throw invalidResponse();
      if (content.type === "refusal") throw new PublicAuditLunaVisionCallFailureV1("refusal");
      if (content.type !== "output_text" || typeof content.text !== "string") throw invalidResponse();
      textParts.push(content.text);
    }
  }
  if (textParts.length !== 1) throw invalidResponse();
  return textParts[0] as string;
}

function parseCapturesEnvelope(parsed: unknown, load: PublicAuditLunaVisionLoadV1): PublicAuditLunaVisionCaptureOutputV1[] {
  if (!isRecord(parsed) || Object.keys(parsed).length !== 1 || !("captures" in parsed)) throw invalidResponse();
  try {
    return parsePublicAuditLunaVisionCaptureOutputsV1(parsed.captures, load);
  } catch (error) {
    if (error instanceof PublicAuditLunaVisionContractError) throw invalidResponse();
    throw error;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw invalidResponse();
  }
}

function invalidResponse(): PublicAuditLunaVisionCallFailureV1 {
  return new PublicAuditLunaVisionCallFailureV1("invalid_response");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
