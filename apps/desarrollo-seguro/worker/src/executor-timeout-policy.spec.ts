import { describe, expect, it } from "vitest";
import { getExecutorCommandTimeoutMs } from "./executor-timeout-policy.js";

describe("getExecutorCommandTimeoutMs", () => {
  it("uses the extended timeout for domain-v3", () => {
    expect(getExecutorCommandTimeoutMs("domain-v3")).toBe(158_000);
  });

  it("uses the legacy timeout for legacy profiles", () => {
    expect(getExecutorCommandTimeoutMs("domain-v2")).toBe(38_000);
  });

  it("keeps unknown profiles on the legacy fallback", () => {
    expect(getExecutorCommandTimeoutMs("unknown-profile")).toBe(38_000);
  });
});
