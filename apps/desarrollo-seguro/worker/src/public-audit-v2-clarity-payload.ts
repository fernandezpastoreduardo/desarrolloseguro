/**
 * Categorías que el cuerpo de un envío de Microsoft Clarity intentaba transmitir (dictamen 49). El cuerpo solo se lee
 * en memoria: salen nombres de categoría, nunca valores. Formato (microsoft/clarity, `upload.ts`, `envelope.ts` y
 * `encode.ts`): JSON, normalmente comprimido con gzip, con el sobre `e` y los eventos `a` y `p`.
 */
import { gunzipSync } from "node:zlib";
import type { PublicAuditAttemptedCategoryV1 } from "@desarrolloseguro/core";

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_DECODED_BYTES = 5 * 1024 * 1024;
/** Posiciones del sobre `e`. */
const ENVELOPE_USER_ID = 5;
const ENVELOPE_SESSION_ID = 6;
const ENVELOPE_URL = 11;
/** Tipos de evento: `Dimension`, `Discover` y `Mutation`; claves de dimensión: agente de usuario, URL y título. */
const DIMENSION_EVENT = 1;
const STRUCTURE_EVENTS: readonly unknown[] = [5, 6];
const USER_AGENT_DIMENSION = 0;
const URL_DIMENSION = 1;
const TITLE_DIMENSION = 3;

/** `null`: el cuerpo no se pudo leer o no es un envío de Clarity (no se afirma nada de su contenido). */
export function clarityAttemptedCategories(body: Buffer | null): PublicAuditAttemptedCategoryV1[] | null {
  const payload = decodeClarityPayload(body);
  if (payload === null) return null;
  const envelope = payload.e as unknown[];
  const events = [...list(payload.a), ...list(payload.p)].filter(Array.isArray) as unknown[][];
  const dimensions = new Set<unknown>();
  for (const event of events) {
    if (event[1] !== DIMENSION_EVENT) continue;
    for (let index = 2; index + 1 < event.length; index += 2) {
      if (list(event[index + 1]).some(isText)) dimensions.add(event[index]);
    }
  }
  const found: [PublicAuditAttemptedCategoryV1, boolean][] = [
    ["page_url", isText(envelope[ENVELOPE_URL]) || dimensions.has(URL_DIMENSION)],
    ["page_title", dimensions.has(TITLE_DIMENSION)],
    ["browser_device", dimensions.has(USER_AGENT_DIMENSION)],
    ["page_content", events.some((event) => STRUCTURE_EVENTS.includes(event[1]))],
    ["user_session_ids", isText(envelope[ENVELOPE_USER_ID]) && isText(envelope[ENVELOPE_SESSION_ID])],
  ];
  return found.filter(([, present]) => present).map(([category]) => category);
}

export function decodeClarityPayload(body: Buffer | null): { e: unknown; a?: unknown; p?: unknown } | null {
  if (body === null || body.length === 0 || body.length > MAX_BODY_BYTES) return null;
  try {
    const gzip = body[0] === 0x1f && body[1] === 0x8b;
    const text = (gzip ? gunzipSync(body, { maxOutputLength: MAX_DECODED_BYTES }) : body).toString("utf8");
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null || !("e" in value) || !Array.isArray(value.e)) return null;
    return value;
  } catch {
    // Cuerpo ilegible: es el resultado «no evaluado» del dictamen, no un error del análisis.
    return null;
  }
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isText(value: unknown): boolean {
  return typeof value === "string" && value !== "";
}
