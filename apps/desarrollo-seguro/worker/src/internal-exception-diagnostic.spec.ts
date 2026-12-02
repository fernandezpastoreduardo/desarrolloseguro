import { describe, expect, it } from "vitest";
import { captureInternalException } from "./internal-exception-diagnostic.js";

describe("captureInternalException", () => {
  it("retains bounded nested exception details and native error codes", () => {
    const root = Object.assign(new Error("socket reset"), { code: "ECONNRESET" });
    const error = new Error("request failed", { cause: root });

    expect(captureInternalException(error)).toMatchObject({
      name: "Error",
      message: "request failed",
      cause: { message: "socket reset", code: "ECONNRESET" },
    });
  });

  it("does not serialize arbitrary thrown objects", () => {
    expect(captureInternalException({ secret: "payload" })).toEqual({
      name: "NonErrorValue",
      message: "object",
    });
  });

  it("bounds messages, stacks and cause depth", () => {
    let error = new Error("leaf");
    for (let index = 0; index < 8; index += 1) error = new Error("nested", { cause: error });
    const diagnostic = captureInternalException(Object.assign(error, { message: "x".repeat(2_000) }));

    expect(diagnostic.message).toHaveLength(1_201);
    let depth = 0;
    let current: typeof diagnostic | undefined = diagnostic;
    while (current?.cause) {
      depth += 1;
      current = current.cause;
    }
    expect(depth).toBeLessThanOrEqual(4);
  });
});
