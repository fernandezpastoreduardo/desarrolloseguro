import { describe, expect, it } from "vitest";
import { parseObservationProxyUrl } from "./public-audit-v2-browser-proxy.js";

describe("parseObservationProxyUrl", () => {
  it.each([
    ["http://proxy.example.test", "http://proxy.example.test"],
    ["http://proxy.example.test/", "http://proxy.example.test"],
    ["http://proxy.example.test:8080", "http://proxy.example.test:8080"],
    ["http://proxy.example.test:8080/", "http://proxy.example.test:8080"],
    ["http://PROXY.Example.Test:3128", "http://proxy.example.test:3128"],
    ["http://203.0.113.10:3128", "http://203.0.113.10:3128"],
  ])("accepts a bare http origin %s and returns the normalized server %s", (input, expected) => {
    expect(parseObservationProxyUrl(input)).toBe(expected);
  });

  it.each([
    undefined,
    null,
    42,
    {},
    "",
    "proxy.example.test:3128",
    "https://proxy.example.test:3128",
    "socks5://proxy.example.test:1080",
    "ftp://proxy.example.test",
    "http:/proxy.example.test",
    "http://",
    "http://:3128",
    "http://proxy.example.test:99999",
    "http://proxy example.test",
  ])("rejects a non-http or malformed proxy value %s", (input) => {
    expect(parseObservationProxyUrl(input)).toBeNull();
  });

  it.each([
    "http://user@proxy.example.test:3128",
    "http://user:secret@proxy.example.test:3128",
    "http://:secret@proxy.example.test:3128",
  ])("rejects embedded credentials in %s", (input) => {
    expect(parseObservationProxyUrl(input)).toBeNull();
  });

  it.each([
    "http://proxy.example.test:3128/path",
    "http://proxy.example.test:3128//",
    "http://proxy.example.test:3128/%2F",
    "http://proxy.example.test:3128/?token=x",
    "http://proxy.example.test:3128/#fragment",
  ])("rejects a path, query or fragment in %s", (input) => {
    expect(parseObservationProxyUrl(input)).toBeNull();
  });
});
