import { normalizeHostname } from "@desarrolloseguro/core";

const MAX_REQUESTS = 400;
const MAX_COOKIE_NAMES_PER_REQUEST = 3;
const MAX_REQUEST_ID_LENGTH = 256;
const MAX_URL_LENGTH = 4_096;
const MAX_HEADERS = 200;
const MAX_HEADER_VALUE_LENGTH = 8_192;
const DEFAULT_PENDING_TIMEOUT_MS = 5_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const RESOURCE_TYPES = new Set([
  "document", "stylesheet", "image", "media", "font", "script", "texttrack",
  "xhr", "fetch", "eventsource", "websocket", "manifest", "other",
]);

export type PublicAuditNetworkPhaseV1 = "before_consent" | "rejected" | "accepted" | "withdrawn";
export type PublicAuditNetworkHeaderV1 = { name: string; value: string };

export type PublicAuditNetworkEventV1 = {
  phaseAtStart: PublicAuditNetworkPhaseV1;
  responsePhase: PublicAuditNetworkPhaseV1 | null;
  responseAtMs: number | null;
  phaseAtCompletion: PublicAuditNetworkPhaseV1 | null;
  startedAtMs: number;
  completedAtMs: number | null;
  hostname: string;
  scheme?: "http" | "https";
  method: string;
  resourceType: string;
  requestContentType: string | null;
  requestDeclaredContentLength: number | null;
  responseStatus: number | null;
  responseContentType: string | null;
  responseContentLength: number | null;
  redirectedFromHostname: string | null;
  redirectToHostname: string | null;
  redirectToScheme?: "http" | "https" | null;
  securityHeaders?: {
    hsts: boolean;
    nosniff: boolean;
    frameProtection: boolean;
    referrerPolicy: boolean;
    csp: boolean;
  } | null;
  redirectFollowed: boolean;
  blockedByAudit: boolean;
  failed: boolean;
  requestCookieNames: string[];
  responseCookieNames: string[];
};

export type PublicAuditNetworkTimelineSnapshotV1 = {
  events: PublicAuditNetworkEventV1[];
  complete: boolean;
  causeCode: "request_budget_exceeded" | "cookie_name_budget_exceeded" | "network_metadata_unavailable" | null;
};

export type PublicAuditNetworkTimelineOptionsV1 = {
  maxRequests?: number;
  pendingTimeoutMs?: number;
  now?: () => number;
};

type PublicAuditNetworkRequestInputV1 = {
  requestId: string;
  url: string;
  method: string;
  resourceType: string;
  headers?: readonly PublicAuditNetworkHeaderV1[] | Promise<readonly PublicAuditNetworkHeaderV1[]>;
  redirectedFromRequestId?: string;
};

type PublicAuditNetworkResponseInputV1 = {
  requestId: string;
  statusCode: number;
  headers: readonly PublicAuditNetworkHeaderV1[] | Promise<readonly PublicAuditNetworkHeaderV1[]>;
};

type InternalNetworkEvent = PublicAuditNetworkEventV1 & {
  requestId: string;
  redirectedFromRequestId: string | null;
  baseUrlForRedirect: string;
  requestCookieNamesFromExtraInfo: boolean;
};

/** Value-free network timeline for the isolated public capture process. */
export class PublicAuditNetworkTimelineV1 {
  private readonly startedAt: number;
  private readonly entries: InternalNetworkEvent[] = [];
  private readonly byRequestId = new Map<string, InternalNetworkEvent>();
  private readonly pending = new Set<Promise<void>>();
  private readonly now: () => number;
  private readonly maxRequests: number;
  private readonly pendingTimeoutMs: number;
  private currentPhase: PublicAuditNetworkPhaseV1 = "before_consent";
  private causeCode: PublicAuditNetworkTimelineSnapshotV1["causeCode"] = null;

  constructor(options: PublicAuditNetworkTimelineOptionsV1 = {}) {
    this.maxRequests = options.maxRequests ?? MAX_REQUESTS;
    this.pendingTimeoutMs = options.pendingTimeoutMs ?? DEFAULT_PENDING_TIMEOUT_MS;
    this.now = options.now ?? (() => performance.now());
    if (!Number.isSafeInteger(this.maxRequests) || this.maxRequests < 1 || this.maxRequests > MAX_REQUESTS ||
        !Number.isSafeInteger(this.pendingTimeoutMs) || this.pendingTimeoutMs < 1 || this.pendingTimeoutMs > 60_000 ||
        typeof this.now !== "function") throw new Error("public_audit_network_timeline_configuration_invalid");
    this.startedAt = this.readClock();
  }

  setPhase(phase: PublicAuditNetworkPhaseV1): number {
    this.currentPhase = phase;
    return this.elapsed();
  }

  recordRequest(input: PublicAuditNetworkRequestInputV1): void {
    if (this.entries.length >= this.maxRequests) {
      this.causeCode = "request_budget_exceeded";
      return;
    }
    const parsedUrl = parseHttpUrl(input.url);
    if (!isSafeRequestId(input.requestId) || !parsedUrl || typeof input.method !== "string" ||
        typeof input.resourceType !== "string" || this.byRequestId.has(input.requestId)) {
      this.markUnavailable();
      return;
    }

    let redirectedFromHostname: string | null = null;
    if (input.redirectedFromRequestId !== undefined) {
      const source = this.byRequestId.get(input.redirectedFromRequestId);
      if (source && source.responseStatus !== null && REDIRECT_STATUSES.has(source.responseStatus)) {
        redirectedFromHostname = source.hostname;
      } else {
        this.markUnavailable();
      }
    }
    const entry: InternalNetworkEvent = {
      requestId: input.requestId,
      redirectedFromRequestId: input.redirectedFromRequestId ?? null,
      baseUrlForRedirect: parsedUrl.href,
      requestCookieNamesFromExtraInfo: false,
      phaseAtStart: this.currentPhase,
      responsePhase: null,
      responseAtMs: null,
      phaseAtCompletion: null,
      startedAtMs: this.elapsed(),
      completedAtMs: null,
      hostname: parsedUrl.hostname,
      scheme: parsedUrl.scheme,
      method: normalizeMethod(input.method),
      resourceType: normalizeResourceType(input.resourceType),
      requestContentType: null,
      requestDeclaredContentLength: null,
      responseStatus: null,
      responseContentType: null,
      responseContentLength: null,
      redirectedFromHostname,
      redirectToHostname: null,
      redirectFollowed: false,
      blockedByAudit: false,
      failed: false,
      requestCookieNames: [],
      responseCookieNames: [],
    };
    this.entries.push(entry);
    this.byRequestId.set(input.requestId, entry);
    if (input.headers !== undefined) this.track(this.readRequestHeaders(entry, input.headers));
  }

  /** Replaces cookie names with the correlated CDP request-extra-info projection. */
  recordRequestCookieNames(requestId: string, names: readonly string[], complete = true): void {
    const entry = this.byRequestId.get(requestId);
    if (!entry || !Array.isArray(names) || typeof complete !== "boolean" ||
        names.some((name) => typeof name !== "string" || !isSafeCookieName(name))) {
      this.markUnavailable();
      return;
    }
    entry.requestCookieNames = [...new Set(names)].slice(0, MAX_COOKIE_NAMES_PER_REQUEST);
    entry.requestCookieNamesFromExtraInfo = true;
    if (!complete || names.length > MAX_COOKIE_NAMES_PER_REQUEST) this.causeCode = "cookie_name_budget_exceeded";
  }

  recordResponse(input: PublicAuditNetworkResponseInputV1): void {
    const entry = this.byRequestId.get(input.requestId);
    if (!entry || entry.responseStatus !== null) {
      this.markUnavailable();
      return;
    }
    entry.responsePhase = this.currentPhase;
    entry.responseAtMs = this.elapsed();
    if (!Number.isInteger(input.statusCode) || input.statusCode < 100 || input.statusCode > 599) {
      this.markUnavailable();
    } else {
      entry.responseStatus = input.statusCode;
    }
    this.track(this.readResponseHeaders(entry, input.headers));
  }

  recordCompletion(requestId: string, failed: boolean): void {
    const entry = this.byRequestId.get(requestId);
    if (!entry || entry.completedAtMs !== null) {
      this.markUnavailable();
      return;
    }
    entry.completedAtMs = this.elapsed();
    entry.phaseAtCompletion = this.currentPhase;
    entry.failed = failed;
  }

  markBlocked(requestId: string): void {
    const entry = this.byRequestId.get(requestId);
    if (entry) entry.blockedByAudit = true;
    else this.markUnavailable();
  }

  async snapshot(): Promise<PublicAuditNetworkTimelineSnapshotV1> {
    if (this.pending.size > 0) {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const timedOut = await Promise.race([
        Promise.all([...this.pending]).then(() => false),
        new Promise<boolean>((resolve) => {
          timeout = setTimeout(() => resolve(true), this.pendingTimeoutMs);
        }),
      ]);
      if (timeout) clearTimeout(timeout);
      if (timedOut) {
        this.markUnavailable();
        for (const entry of this.entries) entry.baseUrlForRedirect = "";
      }
    }
    this.linkRedirects();
    return {
      events: this.entries.map((entry) => ({
        phaseAtStart: entry.phaseAtStart,
        responsePhase: entry.responsePhase,
        responseAtMs: entry.responseAtMs,
        phaseAtCompletion: entry.phaseAtCompletion,
        startedAtMs: entry.startedAtMs,
        completedAtMs: entry.completedAtMs,
        hostname: entry.hostname,
        ...(entry.scheme ? { scheme: entry.scheme } : {}),
        method: entry.method,
        resourceType: entry.resourceType,
        requestContentType: entry.requestContentType,
        requestDeclaredContentLength: entry.requestDeclaredContentLength,
        responseStatus: entry.responseStatus,
        responseContentType: entry.responseContentType,
        responseContentLength: entry.responseContentLength,
        redirectedFromHostname: entry.redirectedFromHostname,
        redirectToHostname: entry.redirectToHostname,
        ...(entry.redirectToScheme !== undefined ? { redirectToScheme: entry.redirectToScheme } : {}),
        ...(entry.securityHeaders !== undefined ? { securityHeaders: entry.securityHeaders } : {}),
        redirectFollowed: entry.redirectFollowed,
        blockedByAudit: entry.blockedByAudit,
        failed: entry.failed,
        requestCookieNames: [...entry.requestCookieNames],
        responseCookieNames: [...entry.responseCookieNames],
      })),
      complete: this.causeCode === null,
      causeCode: this.causeCode,
    };
  }

  private async readRequestHeaders(entry: InternalNetworkEvent, headers: readonly PublicAuditNetworkHeaderV1[] | Promise<readonly PublicAuditNetworkHeaderV1[]>): Promise<void> {
    try {
      const normalized = normalizeHeaders(await headers);
      entry.requestContentType = parseContentType(firstHeader(normalized, "content-type"));
      entry.requestDeclaredContentLength = parseContentLength(firstHeader(normalized, "content-length"));
      if (!entry.requestCookieNamesFromExtraInfo) {
        const cookieResult = parseRequestCookieNames(firstHeader(normalized, "cookie"));
        entry.requestCookieNames = cookieResult.names;
        if (!cookieResult.complete) this.causeCode = "cookie_name_budget_exceeded";
      }
    } catch {
      entry.requestCookieNames = [];
      this.markUnavailable();
    }
  }

  private async readResponseHeaders(entry: InternalNetworkEvent, headers: readonly PublicAuditNetworkHeaderV1[] | Promise<readonly PublicAuditNetworkHeaderV1[]>): Promise<void> {
    try {
      const normalized = normalizeHeaders(await headers);
      entry.securityHeaders = projectSecurityHeaders(normalized);
      entry.responseContentType = parseContentType(firstHeader(normalized, "content-type"));
      entry.responseContentLength = parseContentLength(firstHeader(normalized, "content-length"));
      const cookieHeaders = normalized.filter(({ name }) => name === "set-cookie")
        .map(({ value }) => cookieNameFromSetCookie(value)).filter((name): name is string => name !== null);
      entry.responseCookieNames = cookieHeaders.slice(0, MAX_COOKIE_NAMES_PER_REQUEST);
      if (cookieHeaders.length > MAX_COOKIE_NAMES_PER_REQUEST) this.causeCode = "cookie_name_budget_exceeded";
      const location = firstHeader(normalized, "location");
      const redirect = parseRedirectTarget(entry.responseStatus, location, entry.baseUrlForRedirect);
      entry.redirectToHostname = redirect?.hostname ?? null;
      entry.redirectToScheme = redirect?.scheme ?? null;
    } catch {
      entry.responseContentType = null;
      entry.responseContentLength = null;
      entry.responseCookieNames = [];
      entry.redirectToHostname = null;
      entry.redirectToScheme = null;
      entry.securityHeaders = null;
      this.markUnavailable();
    } finally {
      entry.baseUrlForRedirect = "";
    }
  }

  private linkRedirects(): void {
    for (const entry of this.entries) {
      if (!entry.redirectedFromRequestId) continue;
      const source = this.byRequestId.get(entry.redirectedFromRequestId);
      if (!source || !source.responseStatus || !REDIRECT_STATUSES.has(source.responseStatus) ||
      source.redirectToHostname !== entry.hostname || source.redirectToScheme !== entry.scheme) {
        this.markUnavailable();
        continue;
      }
      source.redirectFollowed = true;
      entry.redirectedFromHostname = source.hostname;
    }
  }

  private track(task: Promise<void>): void {
    const pending = task.catch(() => this.markUnavailable());
    this.pending.add(pending);
    void pending.then(() => this.pending.delete(pending));
  }

  private markUnavailable(): void {
    if (this.causeCode === null) this.causeCode = "network_metadata_unavailable";
  }

  private elapsed(): number {
    return Math.max(0, Math.round(this.readClock() - this.startedAt));
  }

  private readClock(): number {
    const value = this.now();
    if (!Number.isFinite(value) || value < 0) {
      this.markUnavailable();
      return 0;
    }
    return value;
  }
}

function normalizeHeaders(headers: readonly PublicAuditNetworkHeaderV1[]): PublicAuditNetworkHeaderV1[] {
  if (!Array.isArray(headers) || headers.length > MAX_HEADERS || headers.some(({ name, value }) =>
    typeof name !== "string" || name.length < 1 || name.length > 256 || typeof value !== "string" ||
    value.length > MAX_HEADER_VALUE_LENGTH)) throw new Error("network_headers_invalid");
  return headers.map(({ name, value }) => ({ name: name.toLowerCase(), value }));
}

function parseRequestCookieNames(value: string | null): { names: string[]; complete: boolean } {
  if (!value) return { names: [], complete: true };
  const names = value.split(";").map((part) => part.split("=", 1)[0]?.trim() ?? "").filter(isSafeCookieName);
  return { names: names.slice(0, MAX_COOKIE_NAMES_PER_REQUEST), complete: names.length <= MAX_COOKIE_NAMES_PER_REQUEST };
}

function cookieNameFromSetCookie(value: string): string | null {
  const name = value.split("=", 1)[0]?.trim() ?? "";
  return isSafeCookieName(name) ? name : null;
}

function isSafeCookieName(value: string): boolean {
  return value.length > 0 && value.length <= 100 && /^[\p{L}\p{N}_.:@+-]+$/u.test(value);
}

function firstHeader(headers: readonly PublicAuditNetworkHeaderV1[], name: string): string | null {
  return headers.find((header) => header.name === name)?.value ?? null;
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

function parseRedirectTarget(status: number | null, value: string | null, baseUrl: string): { hostname: string; scheme: "http" | "https" } | null {
  if (!status || !REDIRECT_STATUSES.has(status) || !value || value.length > MAX_URL_LENGTH || !baseUrl) return null;
  try {
    const target = new URL(value, baseUrl);
    if ((target.protocol !== "http:" && target.protocol !== "https:") || target.username || target.password) return null;
    return { hostname: normalizeHostname(target.hostname), scheme: target.protocol.slice(0, -1) as "http" | "https" };
  } catch {
    return null;
  }
}

function parseHttpUrl(value: string): { hostname: string; href: string; scheme: "http" | "https" } | null {
  if (typeof value !== "string" || value.length > MAX_URL_LENGTH) return null;
  try {
    const url = new URL(value);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) return null;
    return { hostname: normalizeHostname(url.hostname), href: url.href, scheme: url.protocol.slice(0, -1) as "http" | "https" };
  } catch {
    return null;
  }
}

function projectSecurityHeaders(headers: readonly PublicAuditNetworkHeaderV1[]) {
  const csp = firstHeader(headers, "content-security-policy");
  return {
    hsts: firstHeader(headers, "strict-transport-security") !== null,
    nosniff: firstHeader(headers, "x-content-type-options")?.trim().toLowerCase() === "nosniff",
    frameProtection: firstHeader(headers, "x-frame-options") !== null ||
      csp?.split(";").some((directive) => /^\s*frame-ancestors(?:\s|$)/iu.test(directive)) === true,
    referrerPolicy: firstHeader(headers, "referrer-policy") !== null,
    csp: csp !== null,
  };
}

function normalizeMethod(value: string): string {
  const method = value.toUpperCase();
  return /^[A-Z]{1,16}$/u.test(method) ? method : "OTHER";
}

function normalizeResourceType(value: string): string {
  const type = value.toLowerCase();
  return RESOURCE_TYPES.has(type) ? type : "other";
}

function isSafeRequestId(value: string): boolean {
  return value.length > 0 && value.length <= MAX_REQUEST_ID_LENGTH && /^[A-Za-z0-9._:-]+$/u.test(value);
}
