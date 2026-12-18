import { describe, expect, it } from "vitest";
import { hasIdentifierParam, IDENTIFIER_PARAM_NAMES } from "./public-audit-v2-browser-urls.js";

const BASE = "https://tracker.example.org/p";

describe("hasIdentifierParam", () => {
  it("is true only when a closed-list parameter carries a non-empty value", () => {
    expect(hasIdentifierParam(`${BASE}?uid=abc`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?fbclid=1`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?cd=1`)).toBe(true);
  });

  it("is false for a closed-list parameter with an empty value", () => {
    expect(hasIdentifierParam(`${BASE}?id=`)).toBe(false);
    expect(hasIdentifierParam(`${BASE}?gclid=`)).toBe(false);
  });

  it("is false for a closed-list parameter whose value is only whitespace", () => {
    expect(hasIdentifierParam(`${BASE}?id=%20%20`)).toBe(false);
    expect(hasIdentifierParam(`${BASE}?uid=+`)).toBe(false);
  });

  it("is true when a repeated parameter has one empty and one non-empty value", () => {
    expect(hasIdentifierParam(`${BASE}?id=&id=42`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?id=42&id=`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?id=&id=`)).toBe(false);
  });

  it("matches parameter names case-insensitively", () => {
    expect(hasIdentifierParam(`${BASE}?UID=1`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?GCLID=abc`)).toBe(true);
    expect(hasIdentifierParam(`${BASE}?UID=`)).toBe(false);
  });

  it("is false without query parameters or with parameters outside the closed list", () => {
    expect(hasIdentifierParam(BASE)).toBe(false);
    expect(hasIdentifierParam(`${BASE}?utm_source=a&page=2`)).toBe(false);
    expect(IDENTIFIER_PARAM_NAMES.has("ga")).toBe(false);
  });
});
