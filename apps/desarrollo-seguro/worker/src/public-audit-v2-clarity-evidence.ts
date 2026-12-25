/**
 * Registro técnico de un envío abortado a Microsoft Clarity (dictamen 49 §4, spec
 * `public-audit-v2-session-replay-request-evidence.md`, tramo 4). El cuerpo solo se lee en memoria: nunca sale entero,
 * ni el contenido de la página, ni el valor de un identificador. Sale del ejecutor solo si el worker pidió la evidencia.
 */
import { createHash } from "node:crypto";
import type { BrowserContext, Page, Request } from "playwright";
import { documentedEndpointFromUrl } from "./public-audit-v2-browser-urls.js";
import { decodeClarityPayload } from "./public-audit-v2-clarity-payload.js";
import type { PublicAuditV2NoticeProbe } from "./public-audit-v2-notice-probe-types.js";

export const MAX_CLARITY_EVIDENCE_PER_LOAD = 3;
const NOTICE_RELATIONS = ["before_notice_visible", "after_notice_visible", "notice_not_measured"] as const;

export type PublicAuditV2ClarityEvidenceRecord = {
  url: string;
  method: "POST";
  requestedAt: string;
  /** Desde justo antes de la navegación, el mismo origen de tiempo que la sonda de aviso. */
  elapsedMs: number;
  bodySha256: string;
  bodyBytes: number;
  fieldNames: string[];
  ids: { user: string | null; session: string | null };
  sample: { pageUrl: string | null; title: string | null; userAgent: string | null; eventTypes: number[] } | null;
  clarityVersion: string | null;
};

export type PublicAuditV2ClarityEvidence = PublicAuditV2ClarityEvidenceRecord & {
  noticeFirstVisibleMs: number | null;
  noticeRelation: (typeof NOTICE_RELATIONS)[number];
  browserVersion: string;
  /** Eventos de entrada de confianza vistos por la página: prueba de no interacción. `null` si no se pudo leer. */
  trustedInputEvents: number | null;
};

/** Posiciones del sobre `e` de clarity-js, en orden. */
const ENVELOPE_FIELDS = ["version", "sequence", "start", "duration", "projectId", "userId", "sessionId", "pageNum",
  "upload", "end", "platform", "url"] as const;
const DIMENSION_NAMES: Record<number, string> = { 0: "UserAgent", 1: "Url", 3: "PageTitle", 9: "Language", 22: "Platform" };
const DIMENSION_EVENT = 1;

export function buildClarityEvidenceRecord(input: {
  url: string; body: Buffer; requestedAt: string; elapsedMs: number;
}): PublicAuditV2ClarityEvidenceRecord {
  const base = {
    url: cleanUrl(input.url)!, method: "POST" as const, requestedAt: input.requestedAt, elapsedMs: input.elapsedMs,
    bodySha256: createHash("sha256").update(input.body).digest("hex"), bodyBytes: input.body.length,
  };
  const payload = decodeClarityPayload(input.body);
  if (payload === null) {
    return { ...base, fieldNames: [], ids: { user: null, session: null }, sample: null, clarityVersion: null };
  }
  const envelope = payload.e as unknown[];
  const events = [...list(payload.a), ...list(payload.p)].filter(Array.isArray) as unknown[][];
  const dimensions = dimensionsOf(events);
  const fieldNames = [
    ...["e", "a", "p"].filter((key) => Object.hasOwn(payload, key)),
    ...ENVELOPE_FIELDS.filter((_, index) => envelope[index] !== undefined && envelope[index] !== null && envelope[index] !== "")
      .map((name) => `e.${name}`),
    ...[...dimensions.keys()].map((key) => `dimension.${DIMENSION_NAMES[key] ?? key}`),
  ].sort().slice(0, 40);
  const eventTypes = [...new Set(events.map((event) => event[1]).filter((type): type is number => Number.isInteger(type)))];
  return {
    ...base,
    fieldNames,
    ids: { user: hashedId(envelope[5]), session: hashedId(envelope[6]) },
    sample: {
      pageUrl: redactedUrl(cleanUrl(envelope[11]) ?? cleanUrl(dimensions.get(1))),
      title: bounded(redactedText(dimensions.get(3)), 120),
      userAgent: bounded(dimensions.get(0), 200),
      eventTypes: eventTypes.slice(0, 20),
    },
    clarityVersion: bounded(envelope[0], 32),
  };
}

function dimensionsOf(events: readonly unknown[][]): Map<number, string> {
  const dimensions = new Map<number, string>();
  for (const event of events) {
    if (event[1] !== DIMENSION_EVENT) continue;
    for (let index = 2; index + 1 < event.length; index += 2) {
      const value = list(event[index + 1]).find((item) => typeof item === "string" && item !== "");
      const key = event[index];
      if (typeof key === "number" && Number.isInteger(key) && typeof value === "string") dimensions.set(key, value);
    }
  }
  return dimensions;
}

const INPUT_COUNTER = "ds.trustedInputEvents";
const INPUT_COUNTER_SCRIPT = `(() => {
  const key = Symbol.for(${JSON.stringify(INPUT_COUNTER)});
  if (window[key] !== undefined) return;
  window[key] = 0;
  for (const type of ["pointerdown", "mousedown", "keydown", "click", "touchstart", "wheel"]) {
    window.addEventListener(type, (event) => { if (event.isTrusted) window[key] += 1; }, { capture: true, passive: true });
  }
})()`;

/** Recoge los envíos abortados de una carga hasta `finish`. No toca la petición ni la página. */
export class ClarityEvidenceRecorder {
  private readonly records: PublicAuditV2ClarityEvidenceRecord[] = [];
  private startedAt = 0;
  private closed = false;

  constructor(private readonly now: () => Date = () => new Date()) {}

  /** Llamar justo antes de la navegación: instala el contador de entradas y pone el reloj a cero. */
  async start(context: BrowserContext): Promise<void> {
    await context.addInitScript({ content: INPUT_COUNTER_SCRIPT });
    this.startedAt = this.now().getTime();
  }

  record(request: Request): void {
    if (this.closed || this.records.length >= MAX_CLARITY_EVIDENCE_PER_LOAD || request.method() !== "POST" ||
        documentedEndpointFromUrl(request.url()).documentedEndpoint === undefined) return;
    const at = this.now();
    this.records.push(buildClarityEvidenceRecord({
      url: request.url(), body: request.postDataBuffer() ?? Buffer.alloc(0), requestedAt: at.toISOString(),
      elapsedMs: Math.max(0, at.getTime() - this.startedAt),
    }));
  }

  async finish(page: Page, probe: PublicAuditV2NoticeProbe | undefined, browserVersion: string): Promise<PublicAuditV2ClarityEvidence[]> {
    this.closed = true;
    if (this.records.length === 0) return [];
    const trustedInputEvents = await countTrustedInput(page);
    const measured = probe?.status === "read";
    const firstVisible = measured ? probe.firstVisibleMs : null;
    return this.records.map((record) => ({
      ...record,
      noticeFirstVisibleMs: firstVisible,
      noticeRelation: !measured ? "notice_not_measured"
        : firstVisible === null || record.elapsedMs < firstVisible ? "before_notice_visible" : "after_notice_visible",
      browserVersion: browserVersion.slice(0, 64),
      trustedInputEvents,
    }));
  }
}

async function countTrustedInput(page: Page): Promise<number | null> {
  try {
    let total = 0;
    for (const frame of page.frames()) {
      const count = await frame.evaluate((key) => (window as unknown as Record<symbol, unknown>)[Symbol.for(key)], INPUT_COUNTER);
      if (typeof count !== "number") return null;
      total += count;
    }
    return total;
  } catch {
    // Un marco que no se deja leer: no se afirma que no hubiera entradas.
    return null;
  }
}

/** Forma cerrada y acotada de lo que cruza del ejecutor al worker. */
export function isClarityEvidence(value: unknown): value is PublicAuditV2ClarityEvidence[] {
  return Array.isArray(value) && value.length > 0 && value.length <= MAX_CLARITY_EVIDENCE_PER_LOAD && value.every(isEvidence);
}

const EVIDENCE_KEYS = ["url", "method", "requestedAt", "elapsedMs", "bodySha256", "bodyBytes", "fieldNames", "ids",
  "sample", "clarityVersion", "noticeFirstVisibleMs", "noticeRelation", "browserVersion", "trustedInputEvents"] as const;

function isEvidence(value: unknown): boolean {
  if (!hasKeys(value, EVIDENCE_KEYS)) return false;
  const { ids, sample, fieldNames } = value;
  return typeof value.url === "string" && cleanUrl(value.url) === value.url && value.method === "POST" &&
    typeof value.requestedAt === "string" && !Number.isNaN(Date.parse(value.requestedAt)) && isCount(value.elapsedMs) &&
    typeof value.bodySha256 === "string" && /^[0-9a-f]{64}$/u.test(value.bodySha256) && isCount(value.bodyBytes) &&
    Array.isArray(fieldNames) && fieldNames.length <= 40 && fieldNames.every((name) => isText(name, 40)) &&
    hasKeys(ids, ["user", "session"]) && [ids.user, ids.session].every((id) => id === null || isShortHash(id)) &&
    (sample === null || isSample(sample)) && (value.clarityVersion === null || isText(value.clarityVersion, 32)) &&
    (value.noticeFirstVisibleMs === null || isCount(value.noticeFirstVisibleMs)) &&
    NOTICE_RELATIONS.includes(value.noticeRelation as never) && typeof value.browserVersion === "string" &&
    value.browserVersion.length <= 64 && (value.trustedInputEvents === null || isCount(value.trustedInputEvents));
}

function isSample(sample: unknown): boolean {
  return hasKeys(sample, ["pageUrl", "title", "userAgent", "eventTypes"]) &&
    (sample.pageUrl === null || isText(sample.pageUrl, 200)) && (sample.title === null || isText(sample.title, 120)) &&
    (sample.userAgent === null || isText(sample.userAgent, 200)) && Array.isArray(sample.eventTypes) &&
    sample.eventTypes.length <= 20 && sample.eventTypes.every((type) => Number.isInteger(type));
}

function hasKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isCount(value: unknown): boolean {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isText(value: unknown, max: number): boolean {
  return typeof value === "string" && value !== "" && value.length <= max;
}

function isShortHash(value: unknown): boolean {
  return typeof value === "string" && /^[0-9a-f]{16}$/u.test(value);
}

function hashedId(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? createHash("sha256").update(value).digest("hex").slice(0, 16) : null;
}

/** Origen y ruta, sin consulta, fragmento ni credenciales; `null` si no es una URL web. Como mucho 200 caracteres. */
function cleanUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return `${url.origin}${url.pathname}`.slice(0, 200);
  } catch {
    return null;
  }
}

function bounded(value: unknown, max: number): string | null {
  return typeof value === "string" && value !== "" ? value.slice(0, max) : null;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Correos y códigos (tokens, identificadores) que un título o una ruta pueden llevar. */
const EMAIL = /[^\s/@]+@[^\s/@]+\.[^\s/@.]+/gu;
const CODE = /[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){2}|[A-Za-z0-9_-]{16,}/gu;

function isCode(text: string): boolean {
  if (text.startsWith("eyJ")) return true;
  // Un título o un «slug» largo son palabras unidas por guiones; un código mezcla cifras y letras en un mismo tramo.
  return text.split(/[-_.]/u).some((part) => part.length >= 12 && /\d/u.test(part) && /[A-Za-z]/u.test(part) || /\d{9,}/u.test(part));
}

function redactedText(value: string | undefined): string | undefined {
  return value?.replace(EMAIL, "[recortado]").replace(CODE, (match) => (isCode(match) ? "[recortado]" : match));
}

function redactedUrl(value: string | null): string | null {
  if (value === null) return null;
  const url = new URL(value);
  const path = url.pathname.split("/").map((segment) => {
    let decoded = segment;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      // Segmento mal codificado: se examina tal cual.
    }
    return decoded.includes("@") || (decoded.match(CODE) ?? []).some(isCode) ? "recortado" : segment;
  }).join("/");
  return `${url.origin}${path}`.slice(0, 200);
}
