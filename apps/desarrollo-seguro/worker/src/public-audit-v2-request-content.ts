/**
 * Lee en memoria la consulta, el cuerpo, la cabecera `Cookie` y el host de una petición (spec
 * `public-audit-v2-before-choice-connections.md`). Salen solo clases de identificador y de dato.
 */
import { createHash } from "node:crypto";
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
  /** Las cookies y el almacenamiento se leyeron: solo entonces se puede decir que un valor no estaba guardado. */
  storageRead?: boolean;
  /** Valores de cookies de medición reconocidas por nombre en el catálogo. */
  measurementValues?: ReadonlyMap<string, "analytics" | "advertising">;
  /** Proveedor de cada uno de esos valores. */
  measurementProviders?: ReadonlyMap<string, string>;
  /** Hay cookies o claves de Matomo en el navegador: su envío ya no es «sin almacenamiento». */
  hasMeasurementStorage?: boolean;
};

export type RequestContent = Pick<PublicAuditBeforeChoiceConnectionRowV1,
  "identifiers" | "data" | "contentStatus" | "measurement" | "measurementProvider" | "otherMeasurementProviders" | "notPersisted"> & {
  /** Nombres de los campos que identifican y huellas de sus valores; nunca los valores. */
  trace: { fields: string[]; values: [PublicAuditConnectionIdentifierV1, string][] };
};

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_DECODED_BYTES = 5 * 1024 * 1024;
const MAX_FIELDS = 5_000;
const MAX_DEPTH = 8;
const MAX_NAMES = 20;
const MAX_VALUES = 40;

const named = <T extends string>(kind: T, list: string): [string, T][] => list.split(" ").map((name) => [name, kind]);
const IDENTIFIER_NAMES = new Map<string, PublicAuditConnectionIdentifierV1>([
  ...named("user", "uid user_id userid cid client_id clientid _ga visitor visitor_id visitorid anonymous_id anonymousid distinct_id fpid _fbp"),
  ...named("session", "sid sessionid session_id"),
  ...named("device", "device_id deviceid idfa gaid"),
  ...named("click", "gclid fbclid msclkid ttclid gbraid wbraid"),
]);
const DATA_NAMES = new Map<string, PublicAuditConnectionDataV1>([
  ...named("page_url", "url dl dr page_url page_location referrer page_referrer location"),
  ...named("page_title", "dt title page_title"),
  ...named("browser_device", "ua user_agent useragent sr vp ul screen viewport screen_resolution language dpr"),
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
  const names = new Set<string>();
  const values = new Map<string, [PublicAuditConnectionIdentifierV1, string]>();
  let measurement: RequestContent["measurement"];
  const measurementProviders = new Set<string>();
  const visitorValues: string[] = [];
  const appId = namesAnApplication(url);
  const found = (kind: PublicAuditConnectionIdentifierV1, name: string, value: string): void => {
    identifiers.add(kind);
    if (kind === "user" || kind === "device") visitorValues.push(value);
    if (name !== "" && names.size < MAX_NAMES) names.add(safeName(name));
    const hash = createHash("sha256").update(value).digest("hex").slice(0, 16);
    if (values.size < MAX_VALUES) values.set(`${kind} ${hash}`, [kind, hash]);
  };
  for (const [name, value] of [...fields, ...cookies]) {
    const key = name.toLowerCase();
    const trimmed = value.trim();
    const long = Array.from(trimmed).length >= MIN_IDENTIFIER_VALUE_LENGTH;
    const byName = appId && (key === "cid" || key === "client_id") || trimmed.endsWith(".apps.googleusercontent.com")
      ? undefined : IDENTIFIER_NAMES.get(key);
    if (long && byName !== undefined) found(byName, name, trimmed);
    if (long && input.storedValues.has(trimmed) && looksLikeIdentifierValue(trimmed)) found("stored_value", name, trimmed);
    measurement ??= input.measurementValues?.get(trimmed);
    const provider = input.measurementProviders?.get(trimmed);
    if (provider !== undefined) measurementProviders.add(provider);
    const kind = DATA_NAMES.get(key);
    if (kind !== undefined && trimmed !== "") data.add(kind);
  }
  if (url.hostname.split(".").some(looksLikeIdentifier)) identifiers.add("hostname");
  if (isMatomoHit(fields)) {
    for (const [name, value] of fields) {
      if (name.toLowerCase() === "_id" || name.toLowerCase() === "cid") found("user", name, value.trim());
    }
    measurement ??= "analytics";
  }

  const unread = (input.body !== null && input.body.length > 0 && bodyFields === null) || (carriesBody && input.body === null);
  const added = fields.length > 0 || cookies.length > 0;
  // Envío de Matomo sin identificador ni almacenamiento asociado: medición anónima, que no resta (dictamen 53, punto 9).
  const anonymous = identifiers.size === 0 && isMatomoEnvelope(fields) && input.hasMeasurementStorage !== true;
  const notPersisted = input.storageRead === true && visitorValues.length > 0 &&
    !visitorValues.some((value) => [...input.storedValues].some((stored) => stored.includes(value)));
  const [first, ...others] = measurementProviders;
  return {
    identifiers: PUBLIC_AUDIT_CONNECTION_IDENTIFIERS_V1.filter((kind) => identifiers.has(kind)),
    data: PUBLIC_AUDIT_CONNECTION_DATA_V1.filter((kind) => data.has(kind)),
    contentStatus: unread ? "not_decoded" : added ? "decoded" : "none",
    ...(measurement !== undefined ? { measurement } : anonymous ? { measurement: "anonymous" as const } : {}),
    ...(notPersisted ? { notPersisted: true as const } : {}),
    ...(first === undefined ? {} : { measurementProvider: first }),
    ...(others.length === 0 ? {} : { otherMeasurementProviders: others.slice(0, 8) }),
    trace: { fields: [...names].sort(), values: [...values.values()] },
  };
}

/** En el inicio de sesión de Google y en Maps, `client_id` y `cid` nombran la aplicación o el lugar, no al visitante. */
function namesAnApplication({ hostname, pathname }: URL): boolean {
  return hostname === "accounts.google.com" || /^maps\.(?:google|googleapis)\./u.test(hostname) ||
    /(?:^|\.)google\.[a-z.]+$/u.test(hostname) && pathname.startsWith("/maps");
}

/** Un nombre de campo puede ser él mismo un dato: solo se conserva si tiene forma de nombre. */
export function safeName(name: string): string {
  return /^[A-Za-z_][A-Za-z0-9_.[\]-]{0,39}$/u.test(name) && !/[0-9a-f]{16}|\d{9}/iu.test(name) ? name : "nombre no conservado";
}

/**
 * Forma de identificador: UUID, hexadecimal o cifras largas, `cifras.cifras` de medición, o una cadena sin espacios ni
 * signos de URL con letras y cifras. «accepted», una resolución, un idioma, una fecha o una URL no la tienen.
 */
export function looksLikeIdentifierValue(value: string): boolean {
  if (/^\d{6,}\.\d{9,}$/u.test(value) || /^\d{16,}$/u.test(value)) return true;
  if (!/^[A-Za-z0-9._~+=|-]{12,}$/u.test(value)) return false;
  if (/^\d+x\d+(?:x\d+)?$/u.test(value)) return false;
  return /[A-Za-z]/u.test(value) && /\d/u.test(value);
}

/**
 * Valores guardados y, además, los que van dentro de un JSON guardado (también codificado como URL): la página envía
 * el identificador suelto, no el texto entero.
 */
export function storedIdentifierLeaves(values: readonly string[]): string[] {
  const leaves: string[] = [...values];
  const visit = (value: unknown, depth: number): void => {
    if (leaves.length >= MAX_FIELDS || depth > MAX_DEPTH) return;
    if (typeof value === "string") leaves.push(value);
    else if (typeof value === "object" && value !== null) for (const child of Object.values(value)) visit(child, depth + 1);
  };
  for (const value of values) {
    try {
      const parsed = JSON.parse(value.startsWith("%7B") ? decodeURIComponent(value) : value) as unknown;
      if (typeof parsed === "object") visit(parsed, 0);
    } catch {
      // No es JSON: cuenta solo el valor entero.
    }
  }
  return leaves.filter((leaf) => leaf.length >= MIN_IDENTIFIER_VALUE_LENGTH);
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
