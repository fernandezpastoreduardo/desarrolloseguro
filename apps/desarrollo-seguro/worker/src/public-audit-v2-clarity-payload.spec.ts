import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { clarityAttemptedCategories } from "./public-audit-v2-clarity-payload.js";

const ENVELOPE = ["0.8.0", 1, 0, 100, "project", "user1", "session1", 1, 1, 0, 0, "https://example.es/page"];
/** Dimensiones: 0 agente de usuario, 1 URL, 3 título. Evento 5 (Discover): estructura de la página. */
const FULL = {
  e: ENVELOPE,
  a: [[10, 1, 0, ["Mozilla/5.0"], 1, ["https://example.es/page"], 3, ["Portada"]]],
  p: [[12, 5, 1, 0, "html"]],
};
const ALL = ["page_url", "page_title", "browser_device", "page_content", "user_session_ids"];
const gzip = (value: unknown) => gzipSync(Buffer.from(JSON.stringify(value)));

describe("clarityAttemptedCategories", () => {
  it("reads every category from a gzip body and from a plain body", () => {
    expect(clarityAttemptedCategories(gzip(FULL))).toEqual(ALL);
    expect(clarityAttemptedCategories(Buffer.from(JSON.stringify(FULL)))).toEqual(ALL);
  });

  it("names only what is present", () => {
    expect(clarityAttemptedCategories(gzip({ e: ["0.8.0", 1, 0, 0, "p", "", "", 1, 1, 0, 0, ""], a: [] }))).toEqual([]);
    expect(clarityAttemptedCategories(gzip({ e: ENVELOPE, a: [] }))).toEqual(["page_url", "user_session_ids"]);
  });

  it.each([
    ["no body", null],
    ["not JSON", Buffer.from("user=1")],
    ["truncated gzip", gzipSync(Buffer.from("{}")).subarray(0, 6)],
    ["without envelope", Buffer.from("{}")],
    ["a decompression bomb", gzipSync(Buffer.alloc(6 * 1024 * 1024, 32))],
  ])("returns null with %s", (_case, body) => {
    expect(clarityAttemptedCategories(body)).toBeNull();
  });
});
