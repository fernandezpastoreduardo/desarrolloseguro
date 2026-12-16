import { describe, expect, it } from "vitest";
import { readBoundedJson } from "./public-audit-v2-bounded-json.js";

const respond = (text: string) => new Response(text);

describe("readBoundedJson", () => {
  it("parses JSON within the limit", async () => {
    await expect(readBoundedJson(respond('{"a":1}'), 64)).resolves.toEqual({ a: 1 });
  });

  it("rejects bodies over the limit", async () => {
    await expect(readBoundedJson(respond(JSON.stringify({ a: "x".repeat(200) })), 64)).rejects.toThrow("public_audit_v2_response_too_large");
  });

  it("rejects empty, non-JSON and invalid UTF-8 bodies", async () => {
    await expect(readBoundedJson(new Response(null), 64)).rejects.toThrow("public_audit_v2_empty_response");
    await expect(readBoundedJson(respond("not json"), 64)).rejects.toThrow();
    await expect(readBoundedJson(new Response(new Uint8Array([0xff, 0xfe, 0x7b])), 64)).rejects.toThrow();
  });
});
