import { authorizePrivacyTarget } from "./privacy-egress-policy.js";

const MAX_REQUESTS_PER_ANALYSIS = 400;
const MAX_REQUEST_URL_LENGTH = 2_048;
const MAX_REQUEST_HEADERS = 200;
const HTTP_METHOD = /^[A-Z]{3,10}$/u;
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,128}$/u;
const CREDENTIAL_HEADERS = new Set(["authorization", "proxy-authorization"]);

export type PublicAuditRequestDecisionV1 = {
  allowed: boolean;
  hostname: string | null;
  method: string;
  reason:
    | "allowed_read"
    | "allowed_preflight"
    | "request_budget_exceeded"
    | "target_blocked"
    | "method_blocked"
    | "request_body_blocked"
    | "credential_header_blocked"
    | "request_metadata_invalid";
};

export type PublicAuditRequestGateOptionsV1 = {
  /** May reduce the production cap for isolated tests, but cannot increase it. */
  maxRequests?: number;
};

/** Fail-closed browser request gate for the new public capture runtime. */
export class PublicAuditRequestGateV1 {
  private requestCount = 0;
  private budgetExceeded = false;
  private readonly maxRequests: number;

  constructor(options: PublicAuditRequestGateOptionsV1 = {}) {
    this.maxRequests = options.maxRequests ?? MAX_REQUESTS_PER_ANALYSIS;
    if (!Number.isSafeInteger(this.maxRequests) || this.maxRequests < 1 || this.maxRequests > MAX_REQUESTS_PER_ANALYSIS) {
      throw new Error("public_audit_request_gate_configuration_invalid");
    }
  }

  inspect(input: unknown): PublicAuditRequestDecisionV1 {
    this.requestCount += 1;
    const metadata = parseRequestMetadata(input);
    if (this.requestCount > this.maxRequests) {
      this.budgetExceeded = true;
      return decision(false, null, metadata?.method ?? "UNKNOWN", "request_budget_exceeded");
    }
    if (!metadata) return decision(false, null, "UNKNOWN", "request_metadata_invalid");

    if (metadata.hasCredentialHeader) {
      return decision(false, null, metadata.method, "credential_header_blocked");
    }
    if (metadata.hasBody) return decision(false, null, metadata.method, "request_body_blocked");

    let target;
    try {
      target = authorizePrivacyTarget(toHttpUrl(metadata.url));
    } catch {
      return decision(false, null, metadata.method, "target_blocked");
    }
    if (metadata.method !== "GET" && metadata.method !== "HEAD" && metadata.method !== "OPTIONS") {
      return decision(false, target.hostname, metadata.method, "method_blocked");
    }
    return decision(true, target.hostname, metadata.method,
      metadata.method === "OPTIONS" ? "allowed_preflight" : "allowed_read");
  }

  getRequestCount(): number {
    return this.requestCount;
  }

  hasExceededBudget(): boolean {
    return this.budgetExceeded;
  }
}

type ParsedRequestMetadata = {
  url: string;
  method: string;
  hasBody: boolean;
  hasCredentialHeader: boolean;
};

function parseRequestMetadata(input: unknown): ParsedRequestMetadata | null {
  if (!isRecord(input) || !hasAllowedKeys(input, ["url", "method", "headerNames", "hasBody", "contentLength", "transferEncoding"]) ||
      typeof input.url !== "string" || input.url.length === 0 || input.url.length > MAX_REQUEST_URL_LENGTH ||
      typeof input.method !== "string" || !HTTP_METHOD.test(input.method.toUpperCase()) ||
      input.headerNames !== undefined && (!Array.isArray(input.headerNames) || input.headerNames.length > MAX_REQUEST_HEADERS ||
        !input.headerNames.every((name) => typeof name === "string" && HEADER_NAME.test(name))) ||
      input.hasBody !== undefined && typeof input.hasBody !== "boolean" ||
      input.contentLength !== undefined && input.contentLength !== null && typeof input.contentLength !== "string" ||
      input.transferEncoding !== undefined && typeof input.transferEncoding !== "boolean") return null;

  const contentLength = input.contentLength as string | null | undefined;
  const hasDeclaredBody = contentLength !== undefined && contentLength !== null &&
    (!/^(?:0|[1-9][0-9]*)$/u.test(contentLength) || !Number.isSafeInteger(Number(contentLength)) || Number(contentLength) > 0);
  const headerNames = (input.headerNames as string[] | undefined) ?? [];
  const method = input.method.toUpperCase();
  return {
    url: input.url,
    method,
    hasBody: input.hasBody === true || hasDeclaredBody || input.transferEncoding === true,
    hasCredentialHeader: headerNames.some((name) => CREDENTIAL_HEADERS.has(name.toLowerCase())),
  };
}

function toHttpUrl(url: string): string {
  if (/^wss:\/\//iu.test(url)) return `https://${url.slice(url.indexOf(":") + 3)}`;
  if (/^ws:\/\//iu.test(url)) return `http://${url.slice(url.indexOf(":") + 3)}`;
  return url;
}

function decision(
  allowed: boolean,
  hostname: string | null,
  method: string,
  reason: PublicAuditRequestDecisionV1["reason"],
): PublicAuditRequestDecisionV1 {
  return { allowed, hostname, method, reason };
}

function hasAllowedKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
