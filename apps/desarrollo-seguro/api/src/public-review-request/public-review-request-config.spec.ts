import { describe, expect, it } from "vitest";
import { resolvePublicReviewRequestEnabled } from "./public-review-request-config.js";

describe("resolvePublicReviewRequestEnabled", () => {
  it("is off when the flag is absent", () => {
    expect(resolvePublicReviewRequestEnabled({})).toBe(false);
  });

  it("is off when the flag is explicitly false", () => {
    expect(
      resolvePublicReviewRequestEnabled({ DS_PUBLIC_REVIEW_REQUEST_ENABLED: "false" }),
    ).toBe(false);
  });

  it("is on only for the exact value true", () => {
    expect(
      resolvePublicReviewRequestEnabled({ DS_PUBLIC_REVIEW_REQUEST_ENABLED: "true" }),
    ).toBe(true);
  });

  it.each(["TRUE", "1", "yes", "", " true"])(
    "rejects the value %j instead of guessing",
    (value) => {
      expect(() =>
        resolvePublicReviewRequestEnabled({ DS_PUBLIC_REVIEW_REQUEST_ENABLED: value }),
      ).toThrow("public_review_request_flag_invalid");
    },
  );
});
