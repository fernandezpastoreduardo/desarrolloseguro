import { describe, expect, it } from "vitest";
import {
  getPublicPolicyFetchTimeoutMs,
  hasExceededPublicPolicyCrawlBudget,
  hasReachedPublicPolicyPageLimit,
  isPublicPolicyCrawlAdmissionExhausted,
  normalizePublicPolicyCrawlBudget,
  PUBLIC_POLICY_CRAWL_LIMITS,
} from "./public-policy-crawl-budget.js";

describe("public policy crawl budget", () => {
  it("uses defaults when absent and clamps supplied values while keeping the page cap fixed", () => {
    expect(normalizePublicPolicyCrawlBudget(undefined)).toEqual({
      durationMs: 120_000,
      requests: 300,
      bytes: 20 * 1024 * 1024,
      pages: 30,
    });
    expect(normalizePublicPolicyCrawlBudget({ durationMs: 500_000, requests: 900, bytes: 99_000_000 })).toEqual({
      durationMs: PUBLIC_POLICY_CRAWL_LIMITS.durationMs,
      requests: PUBLIC_POLICY_CRAWL_LIMITS.requests,
      bytes: PUBLIC_POLICY_CRAWL_LIMITS.bytes,
      pages: PUBLIC_POLICY_CRAWL_LIMITS.pages,
    });
    expect(normalizePublicPolicyCrawlBudget({ durationMs: 0, requests: 0, bytes: 0 })).toEqual({
      durationMs: 0, requests: 0, bytes: 0, pages: 30,
    });
  });

  it.each([
    { durationMs: -1, requests: 1, bytes: 1 },
    { durationMs: 1.5, requests: 1, bytes: 1 },
    { durationMs: 1, requests: -1, bytes: 1 },
    { durationMs: 1, requests: 1, bytes: Number.NaN },
    { durationMs: Number.POSITIVE_INFINITY, requests: 1, bytes: 1 },
  ])("rejects invalid budgets %#", (budget) => {
    expect(() => normalizePublicPolicyCrawlBudget(budget)).toThrow("public_policy_budget_invalid");
  });

  it("admits values immediately below each cap and exhausts at the inclusive pre-fetch boundary", () => {
    const budget = normalizePublicPolicyCrawlBudget({ durationMs: 1_000, requests: 2, bytes: 100 });
    expect(isPublicPolicyCrawlAdmissionExhausted({ fetchAttempts: 1, requestsCount: 1, bytesCount: 99, budget })).toBe(false);
    expect(isPublicPolicyCrawlAdmissionExhausted({ fetchAttempts: 30, requestsCount: 0, bytesCount: 0, budget })).toBe(true);
    expect(isPublicPolicyCrawlAdmissionExhausted({ fetchAttempts: 0, requestsCount: 2, bytesCount: 0, budget })).toBe(true);
    expect(isPublicPolicyCrawlAdmissionExhausted({ fetchAttempts: 0, requestsCount: 0, bytesCount: 100, budget })).toBe(true);
  });

  it("uses strict greater-than for post-response exhaustion and supports both counted phases", () => {
    const budget = normalizePublicPolicyCrawlBudget({ durationMs: 1_000, requests: 2, bytes: 100 });
    expect(hasExceededPublicPolicyCrawlBudget({ requestsCount: 2, bytesCount: 100, pagesInspected: 30 }, budget)).toBe(false);
    expect(hasExceededPublicPolicyCrawlBudget({ requestsCount: 3, bytesCount: 0 }, budget)).toBe(true);
    expect(hasExceededPublicPolicyCrawlBudget({ requestsCount: 0, bytesCount: 101 }, budget)).toBe(true);
    expect(hasExceededPublicPolicyCrawlBudget({ requestsCount: 0, bytesCount: 0, pagesInspected: 31 }, budget)).toBe(true);
  });

  it("computes the remaining timeout at exact, below, and backward-clock boundaries", () => {
    const budget = normalizePublicPolicyCrawlBudget({ durationMs: 1_000, requests: 2, bytes: 100 });
    expect(getPublicPolicyFetchTimeoutMs({ startedAtMs: 100, currentAtMs: 100, budget })).toBe(1_000);
    expect(getPublicPolicyFetchTimeoutMs({ startedAtMs: 100, currentAtMs: 1_099, budget })).toBe(1);
    expect(getPublicPolicyFetchTimeoutMs({ startedAtMs: 100, currentAtMs: 1_100, budget })).toBe(0);
    expect(getPublicPolicyFetchTimeoutMs({ startedAtMs: 100, currentAtMs: 99, budget })).toBe(1_000);
  });

  it("requires both the link and inspected-page caps for the terminal page-limit signal", () => {
    expect(hasReachedPublicPolicyPageLimit(30, 30)).toBe(true);
    expect(hasReachedPublicPolicyPageLimit(30, 29)).toBe(false);
    expect(hasReachedPublicPolicyPageLimit(29, 30)).toBe(false);
  });
});
