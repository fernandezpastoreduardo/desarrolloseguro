import { describe, expect, it } from "vitest";
import { hasIdentifierParam } from "./public-audit-v2-browser-urls.js";
import {
  AMBIGUOUS_IDENTIFIER_PARAM_NAMES,
  COUNTING_IDENTIFIER_PARAM_NAMES,
} from "./public-audit-v2-identifier-param-names.js";

const BASE = "https://tracker.example.org/p";

describe("hasIdentifierParam", () => {
  it("is true for a click-advertising parameter with a value", () => {
    expect(hasIdentifierParam(`${BASE}?gclid=abc`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?fbclid=1`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?msclkid=2`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?ttclid=3`)).toBe(true);
  });

  it("is true for a user or client parameter with a value", () => {
    expect(hasIdentifierParam(`${BASE}?uid=abc`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?user_id=4`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?userid=5`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?cid=6`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?clientid=7`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?client_id=8`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?_ga=GA1.2`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?visitor=9`)).toBe(true);
  });

  it("is true for a session parameter with a value", () => {
    expect(hasIdentifierParam(`${BASE}?sid=7`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?sessionid=abc`)).toBe(true);
  });

  it("is false when only ambiguous parameters are present", () => {
    expect(hasIdentifierParam(`${BASE}?id=5`)).toBe(false);
    expect(hasIdentifierParam(`${BASE}?vid=9`)).toBe(false);
    expect(hasIdentifierParam(`${BASE}?cd=1`)).toBe(false);
  });

  it("is true when an ambiguous parameter comes with a counting parameter", () => {
    expect(hasIdentifierParam(`${BASE}?id=5&uid=7`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?cd=1&gclid=abc`)).toBe(true);
  });

  it("is false for a closed-list parameter with an empty value", () => {
    expect(hasIdentifierParam(`${BASE}?gclid=`)).toBe(false);
    expect(hasIdentifierParam(`${BASE}?uid=`)).toBe(false);
    expect(hasIdentifierParam(`${BASE}?id=&uid=`)).toBe(false);
  });

  it("is false for a parameter whose value is only whitespace", () => {
    expect(hasIdentifierParam(`${BASE}?uid=%20%20`)).toBe(false);
    expect(hasIdentifierParam(`${BASE}?uid=+`)).toBe(false);
  });

  it("is true when a repeated counting parameter has one empty and one non-empty value", () => {
    expect(hasIdentifierParam(`${BASE}?uid=&uid=42`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?uid=42&uid=`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?uid=&uid=`)).toBe(false);
  });

  it("matches parameter names case-insensitively", () => {
    expect(hasIdentifierParam(`${BASE}?UID=1`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?GCLID=abc`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?UID=`)).toBe(false);
    expect(hasIdentifierParam(`${BASE}?ID=5`)).toBe(false);
  });

  it("is false without query parameters or with parameters outside the closed list", () => {
    expect(hasIdentifierParam(BASE)).toBe(false);
    expect(hasIdentifierParam(`${BASE}?utm_source=a&page=2`)).toBe(false);
    expect(hasIdentifierParam(`${BASE}?ga=1`)).toBe(false);
  });
});

describe("identifier parameter name groups", () => {
  it("keeps ambiguous names out of the counting set", () => {
    expect([...AMBIGUOUS_IDENTIFIER_PARAM_NAMES].sort()).toEqual(["cd", "id", "vid"]);
    for (const name of AMBIGUOUS_IDENTIFIER_PARAM_NAMES) {
      expect(COUNTING_IDENTIFIER_PARAM_NAMES.has(name)).toBe(false);
    }
  });

  it("counts the click, user or client and session names", () => {
    expect(COUNTING_IDENTIFIER_PARAM_NAMES.size).toBe(14);
  });
});
