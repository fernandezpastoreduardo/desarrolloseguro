import type { Page, Request } from "playwright";
import { TRACKER_CAPTURE_ENABLED_BY_DEFAULT, presentTrackerQueryParams, type TrackerQueryParamName } from "./privacy-tracker-query-params.js";

const MAX_REQUESTS = 400;
const MAX_COOKIE_NAMES_PER_REQUEST = 3;

export type PrivacyRequestPhase = "before_choice" | "after_choice" | "after_reload" | "before_withdrawal" | "after_withdrawal" | "after_withdrawal_reload" | "cmp_inspection" | "after_policy_link";

export type PrivacyRequestEvidence = {
  phaseAtStart: PrivacyRequestPhase;
  responsePhase: PrivacyRequestPhase | null;
  responseAtMs: number | null;
  phaseAtCompletion: PrivacyRequestPhase | null;
  startedAtMs: number;
  completedAtMs: number | null;
  url: string;
  hostname: string;
  method: string;
  resourceType: string;
  requestContentType?: string | null;
  requestDeclaredContentLength?: number | null;
  responseStatus: number | null;
  responseContentType?: string | null;
  responseContentLength?: number | null;
  redirectedFromHostname?: string | null;
  redirectToHostname?: string | null;
  /** Solo con la captura de rastreadores activa: nombres de la lista blanca con valor no vacío (nunca valores). */
  trackerQueryParams?: TrackerQueryParamName[];
  blockedByAudit: boolean;
  failed: boolean;
  sentCookieNames: string[];
  receivedCookieNames: string[];
};

/** Stores bounded, value-free network evidence with a monotonic clock per page flow. */
export class PrivacyRequestTimeline {
  private readonly startedAt = performance.now();
  private currentPhase: PrivacyRequestPhase = "before_choice";
  private readonly entries: PrivacyRequestEvidence[] = [];
  private readonly requestEntries = new Map<Request, PrivacyRequestEvidence>();
  private readonly blockedRequests = new WeakSet<Request>();
  private readonly pending = new Set<Promise<void>>();
  private overflowed = false;
  private readonly trackerCapture: boolean;

  constructor(options: { trackerCapture?: boolean } = {}) {
    this.trackerCapture = options.trackerCapture ?? TRACKER_CAPTURE_ENABLED_BY_DEFAULT;
  }

  attach(page: Page): void {
    page.on("request", (request) => this.recordRequest(request));
    page.on("response", (response) => this.recordResponse(response.request(), response.status(), response.headersArray()));
    page.on("requestfinished", (request) => this.recordCompletion(request, false));
    page.on("requestfailed", (request) => this.recordCompletion(request, true));
  }

  setPhase(phase: PrivacyRequestPhase): number {
    this.currentPhase = phase;
    return this.elapsed();
  }

  async snapshot(): Promise<{ events: PrivacyRequestEvidence[]; complete: boolean }> {
    while (this.pending.size > 0) await Promise.all([...this.pending]);
    return { events: this.entries.map((entry) => ({ ...entry,
      sentCookieNames: [...entry.sentCookieNames], receivedCookieNames: [...entry.receivedCookieNames],
    })), complete: !this.overflowed };
  }

  elapsed(): number {
    return Math.max(0, Math.round(performance.now() - this.startedAt));
  }

  markBlocked(request: Request): void {
    this.blockedRequests.add(request);
    const entry = this.requestEntries.get(request);
    if (entry) entry.blockedByAudit = true;
  }

  private recordRequest(request: Request): void {
    if (this.entries.length >= MAX_REQUESTS) {
      this.overflowed = true;
      return;
    }
    const requestUrl = safeRequestUrl(request.url());
    if (!requestUrl) return;
    const trackerParams = this.trackerCapture ? { trackerQueryParams: presentTrackerQueryParams(request.url()) } : {};
    const entry: PrivacyRequestEvidence = {
      ...trackerParams,
      phaseAtStart: this.currentPhase,
      responsePhase: null,
      responseAtMs: null,
      phaseAtCompletion: null,
      startedAtMs: this.elapsed(),
      completedAtMs: null,
      url: requestUrl.url,
      hostname: requestUrl.hostname,
      method: safeMethod(request.method()),
      resourceType: safeToken(request.resourceType(), 30),
      requestContentType: null,
      requestDeclaredContentLength: null,
      responseStatus: null,
      responseContentType: null,
      responseContentLength: null,
      redirectedFromHostname: redirectedFromHostname(request, this.requestEntries),
      redirectToHostname: null,
      blockedByAudit: this.blockedRequests.has(request),
      failed: false,
      sentCookieNames: [],
      receivedCookieNames: [],
    };
    this.entries.push(entry);
    this.requestEntries.set(request, entry);
    this.track(this.readRequestMetadata(request, entry));
  }

  private recordCompletion(request: Request, failed: boolean): void {
    const entry = this.requestEntries.get(request);
    if (!entry || entry.completedAtMs !== null) return;
    entry.completedAtMs = this.elapsed();
    entry.phaseAtCompletion = this.currentPhase;
    entry.failed = failed;
  }

  private recordResponse(request: Request, status: number, headersPromise: Promise<Array<{ name: string; value: string }>>): void {
    const entry = this.requestEntries.get(request);
    if (!entry) return;
    entry.responsePhase = this.currentPhase;
    entry.responseAtMs = this.elapsed();
    entry.responseStatus = status;
    this.track(this.readResponseMetadata(headersPromise, entry));
  }

  private track(promise: Promise<void>): void {
    const task = promise.catch(() => undefined);
    this.pending.add(task);
    void task.then(() => this.pending.delete(task));
  }

  private async readRequestMetadata(request: Request, entry: PrivacyRequestEvidence): Promise<void> {
    try {
      const headers = await request.allHeaders();
      const result = cookieNames(headers.cookie ?? "");
      entry.sentCookieNames = result.names;
      entry.requestContentType = parseContentType(headers["content-type"] ?? null);
      entry.requestDeclaredContentLength = parseContentLength(headers["content-length"] ?? null);
      this.overflowed ||= !result.complete;
    } catch {
      entry.sentCookieNames = [];
      entry.requestContentType = null;
      entry.requestDeclaredContentLength = null;
    }
  }

  private async readResponseMetadata(headersPromise: Promise<Array<{ name: string; value: string }>>, entry: PrivacyRequestEvidence): Promise<void> {
    try {
      const headers = await headersPromise;
      const normalizedHeaders = headers.map(({ name, value }) => [name.toLowerCase(), value] as const);
      const cookieHeaders = normalizedHeaders.filter(([name]) => name === "set-cookie")
        .flatMap(([, value]) => cookieNameFromSetCookie(value));
      entry.receivedCookieNames = cookieHeaders.slice(0, MAX_COOKIE_NAMES_PER_REQUEST);
      this.overflowed ||= cookieHeaders.length > MAX_COOKIE_NAMES_PER_REQUEST;
      entry.responseContentType = parseContentType(firstHeader(normalizedHeaders, "content-type"));
      entry.responseContentLength = parseContentLength(firstHeader(normalizedHeaders, "content-length"));
      entry.redirectToHostname = parseRedirectHostname(
        entry.responseStatus,
        firstHeader(normalizedHeaders, "location"),
        entry.url,
      );
    } catch {
      entry.receivedCookieNames = [];
      entry.responseContentType = null;
      entry.responseContentLength = null;
      entry.redirectToHostname = null;
    }
  }
}

function cookieNames(header: string): { names: string[]; complete: boolean } {
  const names = header.split(";").map((part) => part.split("=", 1)[0]?.trim() ?? "")
    .filter(isSafeCookieName);
  return { names: names.slice(0, MAX_COOKIE_NAMES_PER_REQUEST), complete: names.length <= MAX_COOKIE_NAMES_PER_REQUEST };
}

function cookieNameFromSetCookie(header: string): string[] {
  const name = header.split("=", 1)[0]?.trim() ?? "";
  return isSafeCookieName(name) ? [name] : [];
}

function firstHeader(headers: readonly (readonly [string, string])[], name: string): string | null {
  return headers.find(([headerName]) => headerName === name)?.[1] ?? null;
}

function parseContentType(value: string | null): string | null {
  if (!value) return null;
  const mediaType = value.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  return /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/u.test(mediaType) ? mediaType : null;
}

function parseContentLength(value: string | null): number | null {
  if (!value || !/^\d{1,16}$/u.test(value.trim())) return null;
  const length = Number(value.trim());
  return Number.isSafeInteger(length) ? length : null;
}

function parseRedirectHostname(status: number | null, value: string | null, baseUrl: string): string | null {
  if (!status || ![301, 302, 303, 307, 308].includes(status) || !value || value.length > 2_048) return null;
  try {
    const target = new URL(value, baseUrl);
    if ((target.protocol !== "http:" && target.protocol !== "https:") || target.username || target.password) return null;
    return target.hostname.toLowerCase();
  } catch {
    return null;
  }
}

function redirectedFromHostname(request: Request, entries: ReadonlyMap<Request, PrivacyRequestEvidence>): string | null {
  const redirectedFrom = request.redirectedFrom();
  if (!redirectedFrom) return null;
  const source = entries.get(redirectedFrom);
  if (!source || !source.responseStatus || ![301, 302, 303, 307, 308].includes(source.responseStatus)) return null;
  return source.hostname;
}

function isSafeCookieName(value: string): boolean {
  return value.length <= 100 && /^[\p{L}\p{N}_.:@+-]+$/u.test(value);
}

function safeRequestUrl(input: string): { url: string; hostname: string } | null {
  try {
    const url = new URL(input);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    url.pathname = url.pathname.split("/").map((segment) => normalizePathSegment(segment)).join("/");
    return { url: `${url.origin}${url.pathname}`.slice(0, 300), hostname: url.hostname.toLowerCase() };
  } catch {
    return null;
  }
}

function normalizePathSegment(segment: string): string {
  if (segment === "") return "";
  if (segment.length > 80 || /^\d{6,}$/u.test(segment) || /^[0-9a-f]{20,}$/iu.test(segment) ||
      /^[0-9a-f]{8}-[0-9a-f-]{27,}$/iu.test(segment)) return ":redacted";
  return /^[\p{L}\p{N}_.~%-]+$/u.test(segment) ? segment : ":redacted";
}

function safeMethod(value: string): string {
  return /^[A-Z]{1,16}$/u.test(value) ? value : "OTHER";
}

function safeToken(value: string, maxLength: number): string {
  return value.length <= maxLength && /^[a-z-]+$/u.test(value) ? value : "other";
}
