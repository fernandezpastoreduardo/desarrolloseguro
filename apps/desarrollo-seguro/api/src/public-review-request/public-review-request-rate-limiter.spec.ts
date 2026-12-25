import { describe, expect, it } from "vitest";
import {
  PUBLIC_REVIEW_REQUEST_LIMIT,
  PUBLIC_REVIEW_REQUEST_WINDOW_MS,
  PublicReviewRequestRateLimiter,
} from "./public-review-request-rate-limiter.js";

describe("PublicReviewRequestRateLimiter", () => {
  it("allows up to the limit per client inside one window", () => {
    const limiter = new PublicReviewRequestRateLimiter();
    const start = 1_000_000;
    for (let index = 0; index < PUBLIC_REVIEW_REQUEST_LIMIT; index += 1) {
      expect(limiter.consume("198.51.100.7", start).allowed).toBe(true);
    }
    const denied = limiter.consume("198.51.100.7", start + 1000);
    expect(denied).toEqual({ allowed: false, retryAfterSeconds: expect.any(Number) });
    expect(denied.allowed === false && denied.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("counts each client separately", () => {
    const limiter = new PublicReviewRequestRateLimiter();
    for (let index = 0; index < PUBLIC_REVIEW_REQUEST_LIMIT; index += 1) {
      limiter.consume("198.51.100.7", 0);
    }
    expect(limiter.consume("198.51.100.8", 0).allowed).toBe(true);
  });

  it("opens a new window once the previous one has elapsed", () => {
    const limiter = new PublicReviewRequestRateLimiter();
    for (let index = 0; index < PUBLIC_REVIEW_REQUEST_LIMIT; index += 1) {
      limiter.consume("198.51.100.7", 0);
    }
    expect(limiter.consume("198.51.100.7", 1000).allowed).toBe(false);
    expect(
      limiter.consume("198.51.100.7", PUBLIC_REVIEW_REQUEST_WINDOW_MS).allowed,
    ).toBe(true);
  });

  it("keeps the limit at one hour and five requests", () => {
    expect(PUBLIC_REVIEW_REQUEST_WINDOW_MS).toBe(60 * 60 * 1000);
    expect(PUBLIC_REVIEW_REQUEST_LIMIT).toBe(5);
  });
});
