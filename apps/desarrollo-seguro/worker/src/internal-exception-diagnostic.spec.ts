import { describe, expect, it } from "vitest";
import { captureInternalException, redactUrlQueries } from "./internal-exception-diagnostic.js";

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

describe("redacción de URLs en la telemetría de excepciones", () => {
  it("removes the query and the fragment of URLs in the message and in the stack, keeping origin and path", () => {
    const error = new Error("fetch failed https://cdn.example.net/app.js?token=secret-123#frag-456 done");
    error.stack = `Error: fetch failed https://cdn.example.net/app.js?token=secret-123#frag-456\n    at load (https://cdn.example.net/load.js?session=abc:1:2)`;
    const diagnostic = captureInternalException(error);

    expect(diagnostic.message).toBe("fetch failed https://cdn.example.net/app.js done");
    expect(diagnostic.stack).not.toContain("secret-123");
    expect(diagnostic.stack).not.toContain("frag-456");
    expect(diagnostic.stack).not.toContain("session=abc");
    expect(diagnostic.stack).toContain("https://cdn.example.net/app.js");
    // La posición que la pila pega tras la query se pierde con ella: la URL queda reducida a origen y ruta.
    expect(diagnostic.stack).toContain("at load (https://cdn.example.net/load.js");
  });

  it("redacts URLs thrown as plain strings", () => {
    expect(captureInternalException("bad https://x.example.org/p?k=v")).toEqual({
      name: "NonErrorString",
      message: "bad https://x.example.org/p",
    });
  });

  it("leaves text without URLs unchanged", () => {
    expect(redactUrlQueries("no url here: ?x=1 and #tag")).toBe("no url here: ?x=1 and #tag");
  });
});
