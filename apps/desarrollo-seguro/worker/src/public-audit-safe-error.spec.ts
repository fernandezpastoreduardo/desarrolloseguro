import { afterEach, describe, expect, it, vi } from "vitest";
import { safeErrorSummary, writeSafeStageError } from "./public-audit-safe-error.js";

afterEach(() => vi.restoreAllMocks());

describe("safeErrorSummary", () => {
  it("keeps a closed built-in name and a simple message", () => {
    expect(safeErrorSummary(new TypeError("Unexpected token"))).toEqual({ errorName: "TypeError", errorMessage: "Unexpected token" });
  });

  it("replaces custom names with a closed placeholder", () => {
    class ScanSecretError extends Error {
      override name = "ScanSecretError";
    }
    expect(safeErrorSummary(new ScanSecretError("boom"))).toEqual({ errorName: "CustomError", errorMessage: "boom" });
    expect(safeErrorSummary(new (class extends Error {})("plain"))).toEqual({ errorName: "Error", errorMessage: "plain" });
  });

  it.each([
    ["https://example.org/private?sid=1"],
    ["cookie sid@example.org"],
    ["Cannot read properties of undefined (reading 'x')"],
    ["x".repeat(121)],
  ])("redacts a message that is not simple text: %s", (message) => {
    const summary = safeErrorSummary(new Error(message));
    expect(summary.errorMessage).toBe("redacted");
    expect(JSON.stringify(summary)).not.toContain("example.org");
    expect(JSON.stringify(summary)).not.toContain("sid");
  });

  it("returns a fixed summary for values that are not errors", () => {
    expect(safeErrorSummary("https://example.org")).toEqual({ errorName: "NonError", errorMessage: "redacted" });
  });
});

describe("writeSafeStageError", () => {
  it("writes one JSON line with the stage and the safe summary", () => {
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    writeSafeStageError("processor", new RangeError("bad range"));
    expect(write).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(write.mock.calls[0]?.[0]))).toEqual({
      type: "public_audit_stage_error", stage: "processor", errorName: "RangeError", errorMessage: "bad range",
    });
  });

  it("never throws when the sink fails", () => {
    vi.spyOn(process.stderr, "write").mockImplementation(() => {
      throw new Error("sink closed");
    });
    expect(() => writeSafeStageError("assembly", new Error("x"))).not.toThrow();
  });
});
