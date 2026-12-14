import { MAX_PUBLIC_PAGE_RESPONSE_BYTES } from "./public-page-response-budget.js";

export const PUBLIC_POLICY_CRAWL_LIMITS = Object.freeze({
  durationMs: 120_000,
  requests: 300,
  bytes: 20 * 1024 * 1024,
  pages: 30,
  documentBytes: MAX_PUBLIC_PAGE_RESPONSE_BYTES,
  redirectsPerDocument: 3,
});

export type PublicPolicyCrawlBudgetInput = {
  durationMs: number;
  requests: number;
  bytes: number;
};

export type PublicPolicyCrawlBudget = {
  durationMs: number;
  requests: number;
  bytes: number;
  pages: number;
};

export function normalizePublicPolicyCrawlBudget(
  input: PublicPolicyCrawlBudgetInput | undefined,
): PublicPolicyCrawlBudget {
  if (input === undefined) {
    return {
      durationMs: PUBLIC_POLICY_CRAWL_LIMITS.durationMs,
      requests: PUBLIC_POLICY_CRAWL_LIMITS.requests,
      bytes: PUBLIC_POLICY_CRAWL_LIMITS.bytes,
      pages: PUBLIC_POLICY_CRAWL_LIMITS.pages,
    };
  }
  if (
    !Number.isSafeInteger(input.durationMs) || input.durationMs < 0 ||
    !Number.isSafeInteger(input.requests) || input.requests < 0 ||
    !Number.isSafeInteger(input.bytes) || input.bytes < 0
  ) throw new Error("public_policy_budget_invalid");
  return {
    durationMs: Math.min(input.durationMs, PUBLIC_POLICY_CRAWL_LIMITS.durationMs),
    requests: Math.min(input.requests, PUBLIC_POLICY_CRAWL_LIMITS.requests),
    bytes: Math.min(input.bytes, PUBLIC_POLICY_CRAWL_LIMITS.bytes),
    pages: PUBLIC_POLICY_CRAWL_LIMITS.pages,
  };
}

export function isPublicPolicyCrawlAdmissionExhausted(input: {
  fetchAttempts: number;
  requestsCount: number;
  bytesCount: number;
  budget: PublicPolicyCrawlBudget;
}): boolean {
  return input.fetchAttempts >= Math.min(PUBLIC_POLICY_CRAWL_LIMITS.pages, input.budget.pages) ||
    input.requestsCount >= Math.min(PUBLIC_POLICY_CRAWL_LIMITS.requests, input.budget.requests) ||
    input.bytesCount >= Math.min(PUBLIC_POLICY_CRAWL_LIMITS.bytes, input.budget.bytes);
}

export function getPublicPolicyFetchTimeoutMs(input: {
  startedAtMs: number;
  currentAtMs: number;
  budget: PublicPolicyCrawlBudget;
}): number {
  const elapsedMs = Math.max(0, input.currentAtMs - input.startedAtMs);
  return Math.min(input.budget.durationMs, PUBLIC_POLICY_CRAWL_LIMITS.durationMs) - elapsedMs;
}

export function hasExceededPublicPolicyCrawlBudget(input: {
  requestsCount: number;
  bytesCount: number;
  pagesInspected?: number;
}, budget: PublicPolicyCrawlBudget): boolean {
  return input.requestsCount > PUBLIC_POLICY_CRAWL_LIMITS.requests ||
    input.bytesCount > PUBLIC_POLICY_CRAWL_LIMITS.bytes ||
    input.pagesInspected !== undefined && input.pagesInspected > PUBLIC_POLICY_CRAWL_LIMITS.pages ||
    input.requestsCount > budget.requests ||
    input.bytesCount > budget.bytes ||
    input.pagesInspected !== undefined && input.pagesInspected > budget.pages;
}

export function hasReachedPublicPolicyPageLimit(linksCount: number, pagesInspected: number): boolean {
  return linksCount >= PUBLIC_POLICY_CRAWL_LIMITS.pages &&
    pagesInspected >= PUBLIC_POLICY_CRAWL_LIMITS.pages;
}
