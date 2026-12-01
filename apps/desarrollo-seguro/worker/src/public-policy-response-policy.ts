import { createHash } from "node:crypto";
import type { PublicPolicyDiscoveredDocument } from "./public-policy-document-boundary.js";
import {
  classifyProviderDocumentHtml,
  MAX_POLICY_TEXT_BYTES,
} from "./public-policy-classifier.js";
import { PUBLIC_POLICY_CRAWL_LIMITS } from "./public-policy-crawl-budget.js";
import type { PublicPolicyLink } from "./public-policy-link-extractor.js";

export type PublicPolicyFetchFailureCode =
  | "auditor_error"
  | "budget_exhausted"
  | "cross_host_redirect"
  | "dns_failure"
  | "egress_denied"
  | "redirect_limit_exceeded"
  | "request_timeout"
  | "response_too_large"
  | "tls_failure"
  | "unsupported_content_type";

export type PublicPolicyDocumentResponse = {
  statusCode?: number;
  contentType: string;
  html: string;
  requestsCount: number;
  bytesCount: number;
  redirectCount: number;
  failureCode?: PublicPolicyFetchFailureCode;
};

export type PublicPolicyExplicitDocumentReceipt = {
  receipt: Pick<PublicPolicyDiscoveredDocument, "fetchStatus" | "sha256" | "failureCode" | "documentedFacts">;
  requestsCount: number;
  bytesCount: number;
};

export type PublicPolicySiteResponseDecision =
  | { kind: "inspectable" }
  | { kind: "access_denied" }
  | { kind: "unavailable" }
  | { kind: "failure"; failureCode: PublicPolicyFetchFailureCode; budgetExhausted: boolean; stopCrawl: boolean };

const SAFE_FAILURE_CODES = new Set<PublicPolicyFetchFailureCode>([
  "auditor_error",
  "budget_exhausted",
  "cross_host_redirect",
  "dns_failure",
  "egress_denied",
  "redirect_limit_exceeded",
  "request_timeout",
  "response_too_large",
  "tls_failure",
  "unsupported_content_type",
]);
const ACCESS_DENIED_STATUSES = new Set([401, 403, 429, 451]);
const UNAVAILABLE_STATUSES = new Set([404, 410]);
const RESPONSE_KEYS = new Set([
  "statusCode", "contentType", "html", "requestsCount", "bytesCount", "redirectCount", "failureCode",
]);

export function isValidPublicPolicyDocumentResponse(input: unknown): input is PublicPolicyDocumentResponse {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const candidate = input as Record<string, unknown>;
  if (Object.keys(candidate).some((key) => !RESPONSE_KEYS.has(key))) return false;
  const validStatusCode = Number.isSafeInteger(candidate.statusCode) &&
    (candidate.statusCode as number) >= 100 && (candidate.statusCode as number) <= 599;
  const validFailureCode = typeof candidate.failureCode === "string" &&
    SAFE_FAILURE_CODES.has(candidate.failureCode as PublicPolicyFetchFailureCode);
  return (validStatusCode || candidate.statusCode === undefined && validFailureCode) &&
    typeof candidate.contentType === "string" && candidate.contentType.length <= 128 &&
    typeof candidate.html === "string" &&
    isBoundedCount(candidate.requestsCount, PUBLIC_POLICY_CRAWL_LIMITS.requests) &&
    isBoundedCount(candidate.bytesCount, PUBLIC_POLICY_CRAWL_LIMITS.bytes) &&
    isBoundedCount(candidate.redirectCount, PUBLIC_POLICY_CRAWL_LIMITS.redirectsPerDocument + 1) &&
    (candidate.failureCode === undefined || validFailureCode);
}

export function isAccessDeniedPublicPolicyStatus(statusCode: number): boolean {
  return ACCESS_DENIED_STATUSES.has(statusCode);
}

export function isUnavailablePublicPolicyStatus(statusCode: number): boolean {
  return UNAVAILABLE_STATUSES.has(statusCode);
}

export function classifyPublicPolicySiteResponse(
  response: PublicPolicyDocumentResponse,
  input: { timedOutByCrawler: boolean },
): PublicPolicySiteResponseDecision {
  if (response.bytesCount > PUBLIC_POLICY_CRAWL_LIMITS.documentBytes) {
    return { kind: "failure", failureCode: "response_too_large", budgetExhausted: false, stopCrawl: true };
  }
  if (response.redirectCount > PUBLIC_POLICY_CRAWL_LIMITS.redirectsPerDocument) {
    return { kind: "failure", failureCode: "redirect_limit_exceeded", budgetExhausted: true, stopCrawl: true };
  }
  if (response.failureCode) {
    const budgetExhausted = response.failureCode === "budget_exhausted" ||
      response.failureCode === "response_too_large" ||
      response.failureCode === "redirect_limit_exceeded" ||
      response.failureCode === "request_timeout" && input.timedOutByCrawler;
    return { kind: "failure", failureCode: response.failureCode, budgetExhausted, stopCrawl: false };
  }
  if (response.statusCode === undefined) {
    return { kind: "failure", failureCode: "auditor_error", budgetExhausted: false, stopCrawl: false };
  }
  if (isAccessDeniedPublicPolicyStatus(response.statusCode)) return { kind: "access_denied" };
  if (isUnavailablePublicPolicyStatus(response.statusCode) || response.statusCode < 200 || response.statusCode >= 300) {
    return { kind: "unavailable" };
  }
  if (response.contentType.split(";", 1)[0]?.trim().toLowerCase() !== "text/html") {
    return { kind: "failure", failureCode: "unsupported_content_type", budgetExhausted: false, stopCrawl: false };
  }
  if (Buffer.byteLength(response.html, "utf8") > PUBLIC_POLICY_CRAWL_LIMITS.documentBytes) {
    return { kind: "failure", failureCode: "response_too_large", budgetExhausted: false, stopCrawl: false };
  }
  return { kind: "inspectable" };
}

export function classifyPublicPolicyExplicitDocumentReceipt(
  responseInput: unknown,
  documentRole: PublicPolicyLink["documentRole"],
): PublicPolicyExplicitDocumentReceipt {
  if (!isValidPublicPolicyDocumentResponse(responseInput)) {
    return {
      receipt: { fetchStatus: "failed", sha256: null, failureCode: "auditor_error" },
      requestsCount: 0,
      bytesCount: 0,
    };
  }
  const response = responseInput;
  const counts = { requestsCount: response.requestsCount, bytesCount: response.bytesCount };
  if (response.failureCode) {
    return {
      receipt: { fetchStatus: "failed", sha256: null, failureCode: response.failureCode },
      ...counts,
    };
  }
  if (response.statusCode === undefined) {
    return { receipt: { fetchStatus: "failed", sha256: null, failureCode: "auditor_error" }, ...counts };
  }
  if (response.redirectCount > PUBLIC_POLICY_CRAWL_LIMITS.redirectsPerDocument) {
    return { receipt: { fetchStatus: "failed", sha256: null, failureCode: "redirect_limit_exceeded" }, ...counts };
  }
  if (response.statusCode < 200 || response.statusCode >= 300) {
    return { receipt: { fetchStatus: "unavailable", sha256: null }, ...counts };
  }
  if (response.contentType.split(";", 1)[0]?.trim().toLowerCase() !== "text/html") {
    return { receipt: { fetchStatus: "failed", sha256: null, failureCode: "unsupported_content_type" }, ...counts };
  }
  if (response.bytesCount > PUBLIC_POLICY_CRAWL_LIMITS.documentBytes ||
      Buffer.byteLength(response.html, "utf8") > PUBLIC_POLICY_CRAWL_LIMITS.documentBytes) {
    return { receipt: { fetchStatus: "failed", sha256: null, failureCode: "response_too_large" }, ...counts };
  }
  let documentedFacts: ReturnType<typeof classifyProviderDocumentHtml> = [];
  if (documentRole === "provider_document") {
    if (Buffer.byteLength(response.html, "utf8") > MAX_POLICY_TEXT_BYTES) {
      return {
        receipt: { fetchStatus: "failed", sha256: null, failureCode: "response_too_large" },
        ...counts,
      };
    }
    try {
      documentedFacts = classifyProviderDocumentHtml(response.html);
    } catch {
      return {
        receipt: { fetchStatus: "failed", sha256: null, failureCode: "auditor_error" },
        ...counts,
      };
    }
  }
  return {
    receipt: {
      fetchStatus: "fetched",
      sha256: createHash("sha256").update(response.html, "utf8").digest("hex"),
      ...(documentedFacts.length > 0 ? { documentedFacts } : {}),
    },
    ...counts,
  };
}

function isBoundedCount(value: unknown, maximum: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= maximum;
}
