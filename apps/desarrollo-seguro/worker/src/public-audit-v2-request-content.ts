/**
 * Lee en memoria la consulta, el cuerpo, la cabecera `Cookie` y el host de una petición (spec
 * `public-audit-v2-before-choice-connections.md`). Salen solo clases de identificador y de dato.
 */
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import {
  PUBLIC_AUDIT_CONNECTION_DATA_V1,
  PUBLIC_AUDIT_CONNECTION_IDENTIFIERS_V1,
  type PublicAuditBeforeChoiceConnectionRowV1,
  type PublicAuditConnectionDataV1,
  type PublicAuditConnectionIdentifierV1,
} from "@desarrolloseguro/core/public-audit-before-choice-connections-v1";
import { MIN_IDENTIFIER_VALUE_LENGTH } from "./public-audit-v2-identifier-fingerprints.js";

export type RequestContentInput = {
  url: string;
  method: string;
  body: Buffer | null;
  contentType: string | null;
  contentEncoding: string | null;
  cookieHeader: string | null;
  /** Valores de cookies y claves guardadas en el navegador; solo en memoria. */
  storedValues: ReadonlySet<string>;
  /** Valores de cookies de medición reconocidas por nombre en el catálogo. */
  measurementValues?: ReadonlyMap<string, "analytics" | "advertising">;
};

export type RequestContent = Pick<PublicAuditBeforeChoiceConnectionRowV1, "identifiers" | "data" | "contentStatus" | "measurement">;

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_DECODED_BYTES = 5 * 1024 * 1024;
const MAX_FIELDS = 5_000;
const MAX_DEPTH = 8;

const names = <T extends string>(kind: T, list: string): [string, T][] => list.split(" ").map((name) => [name, kind]);
const IDENTIFIER_NAMES = new Map<string, PublicAuditConnectionIdentifierV1>([
  ...names("user", "uid user_id userid cid client_id clientid _ga visitor visitor_id visitorid anonymous_id anonymousid distinct_id fpid _fbp"),
  ...names("session", "sid sessionid session_id"),
  ...names("device", "device_id deviceid idfa gaid"),
  ...names("click", "gclid fbclid msclkid ttclid gbraid wbraid"),
]);
const DATA_NAMES = new Map<string, PublicAuditConnectionDataV1>([
  ...names("page_url", "url dl dr page_url page_location referrer page_referrer location"),
  ...names("page_title", "dt title page_title"),
  ...names("browser_device", "ua user_agent useragent sr vp ul screen viewport screen_resolution language dpr"),
]);

type Field = readonly [name: string, value: string];

export function readRequestContent(input: RequestContentInput): RequestContent {
  const url = new URL(input.url);
  const fields: Field[] = [...url.searchParams];
  const method = input.method.toUpperCase();
  const carriesBody = method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && method !== "WEBSOCKET";
  const bodyFields = input.body === null || input.body.length === 0 ? null : readBody(input);
  if (bodyFields !== null) fields.push(...bodyFields);
  const cookies: Field[] = (input.cookieHeader ?? "").split(";").flatMap((part) => {
    const at = part.indexOf("=");
    return at < 0 ? [] : [["", part.slice(at + 1).trim()] as const];
  });

  const identifiers = new Set<PublicAuditConnectionIdentifierV1>();
  const data = new Set<PublicAuditConnectionDataV1>();
  let measurement: RequestContent["measurement"];
  for (const [name, value] of [...fields, ...cookies]) {
    const key = name.toLowerCase();
    const trimmed = value.trim();
    const long = Array.from(trimmed).length >= MIN_IDENTIFIER_VALUE_LENGTH;
    const byName = IDENTIFIER_NAMES.get(key);
    if (long && byName !== undefined) identifiers.add(byName);
    if (long && input.storedValues.has(trimmed)) identifiers.add("stored_value");
    measurement ??= input.measurementValues?.get(trimmed);
    const kind = DATA_NAMES.get(key);
    if (kind !== undefined && trimmed !== "") data.add(kind);
  }
  if (url.hostname.split(".").some(looksLikeIdentifier)) identifiers.add("hostname");
  if (isMatomoHit(fields)) {
    identifiers.add("user");
    measurement ??= "analytics";
  }

  const unread = (input.body !== null && input.body.length > 0 && bodyFields === null) || (carriesBody && input.body === null);
  const added = fields.length > 0 || cookies.length > 0;
  // Envío de Matomo sin identificador de ninguna clase: medición anónima, que no resta (dictamen 52).
  const anonymous = identifiers.size === 0 && isMatomoEnvelope(fields);
  return {
    identifiers: PUBLIC_AUDIT_CONNECTION_IDENTIFIERS_V1.filter((kind) => identifiers.has(kind)),
    data: PUBLIC_AUDIT_CONNECTION_DATA_V1.filter((kind) => data.has(kind)),
    contentStatus: unread ? "not_decoded" : added ? "decoded" : "none",
    ...(measurement !== undefined ? { measurement } : anonymous ? { measurement: "anonymous" as const } : {}),
  };
}

function isMatomoEnvelope(fields: readonly Field[]): boolean {
  const values = new Map(fields.map(([name, value]) => [name.toLowerCase(), value]));
  return values.has("idsite") && values.get("rec") === "1";
}

/**
 * Envío de la API de seguimiento de Matomo (https://developer.matomo.org/api-reference/tracking-api): `idsite`, `rec=1` y
 * un identificador de visitante de 16 caracteres hexadecimales. Acredita medición aunque no haya cookie.
 */
function isMatomoHit(fields: readonly Field[]): boolean {
  if (!isMatomoEnvelope(fields)) return false;
  const values = new Map(fields.map(([name, value]) => [name.toLowerCase(), value]));
  return [values.get("_id"), values.get("cid")].some((value) => value !== undefined && /^[0-9a-f]{16}$/iu.test(value));
}

/** UUID o cadena hexadecimal larga con letras y cifras. */
function looksLikeIdentifier(label: string): boolean {
  const compact = label.replace(/-/gu, "");
  return compact.length >= 16 && /^[0-9a-f]+$/u.test(compact) && /\d/u.test(compact) && /[a-f]/u.test(compact);
}

/** `null`: no se pudo leer el cuerpo. */
function readBody({ body, contentType, contentEncoding }: RequestContentInput): Field[] | null {
  if (body === null || body.length > MAX_BODY_BYTES) return null;
  try {
    const bytes = decompress(body, contentEncoding?.toLowerCase() ?? null);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const boundary = /^multipart\/form-data;.*boundary="?([^";]+)/iu.exec(contentType ?? "")?.[1];
    if (boundary !== undefined) return multipart(text, boundary);
    return jsonFields(text) ?? urlencodedFields(text);
  } catch {
    // Cuerpo ilegible: es el resultado «no descodificado», no un error del análisis.
    return null;
  }
}

function decompress(body: Buffer, encoding: string | null): Buffer {
  const limit = { maxOutputLength: MAX_DECODED_BYTES };
  if (encoding === "br") return brotliDecompressSync(body, limit);
  if (encoding === "deflate" || (body[0] === 0x78 && body[1] === 0x9c)) return inflateSync(body, limit);
  if (body[0] === 0x1f && body[1] === 0x8b) return gunzipSync(body, limit);
  return body;
}

function jsonFields(text: string): Field[] | null {
  const parse = (value: string): unknown => {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return undefined;
    }
  };
  const whole = parse(text);
  const values = typeof whole === "object" && whole !== null
    ? [whole]
    : text.split("\n").filter((line) => line.trim() !== "").map(parse);
  if (values.length === 0 || values.some((value) => typeof value !== "object" || value === null)) return null;
  const fields: Field[] = [];
  for (const value of values) walk("", value, 0, fields);
  return fields;
}

function walk(name: string, value: unknown, depth: number, fields: Field[]): void {
  if (fields.length >= MAX_FIELDS || depth > MAX_DEPTH) throw new Error("request_content_limit");
  if (typeof value === "object" && value !== null) {
    for (const [key, child] of Object.entries(value)) walk(Array.isArray(value) ? name : key, child, depth + 1, fields);
  } else if (typeof value === "string" || typeof value === "number") {
    fields.push([name, String(value)]);
  }
}

/** Pares `nombre=valor`, también una consulta por línea. Un texto sin ningún `=` útil no tiene forma reconocible. */
function urlencodedFields(text: string): Field[] | null {
  const lines = text.split(/\r?\n/u).filter((line) => line !== "");
  if (lines.length === 0 || lines.some((line) => !/^[^\s=&]+=[^\s]*$/u.test(line))) return null;
  return lines.flatMap((line) => [...new URLSearchParams(line)].flatMap(([name, value]): Field[] => {
    const nested = value.startsWith("{") || value.startsWith("[") ? jsonFields(value) : null;
    return nested === null ? [[name, value]] : [[name, ""], ...nested];
  }));
}

function multipart(text: string, boundary: string): Field[] | null {
  const fields: Field[] = [];
  for (const part of text.split(`--${boundary}`)) {
    const name = /content-disposition:[^\r\n]*?;\s*name="([^"]*)"/iu.exec(part)?.[1];
    const start = part.indexOf("\r\n\r\n");
    if (name !== undefined && start >= 0) fields.push([name, part.slice(start + 4).replace(/\r\n$/u, "")]);
  }
  return fields.length === 0 ? null : fields;
}
