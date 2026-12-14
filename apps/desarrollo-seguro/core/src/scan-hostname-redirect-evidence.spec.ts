import { describe, expect, it } from "vitest";
import {
  isExactWwwAliasPair,
  validateHostnameRedirectEvidence,
} from "./scan-hostname-redirect-evidence.js";

describe("isExactWwwAliasPair", () => {
  it("accepts only a hostname and its literal www alias", () => {
    expect(isExactWwwAliasPair("www.example.net", "example.net")).toBe(true);
    expect(isExactWwwAliasPair("example.net", "www.example.net")).toBe(true);
    expect(isExactWwwAliasPair("www.example.net", "www.example.net")).toBe(false);
    expect(isExactWwwAliasPair("www.example.net", "example.org")).toBe(false);
    expect(isExactWwwAliasPair("www.sub.example.net", "sub.example.net")).toBe(true);
  });
});

describe("validateHostnameRedirectEvidence", () => {
  const invalidEvidenceCases: Array<{
    name: string;
    hostname: string;
    evidence: Record<string, boolean | number | string>;
  }> = [
    {
      name: "redirect target outside the scanned hostname pair",
      hostname: "example.net",
      evidence: {
        requestedHostname: "example.net",
        finalHostname: "attacker.example.org",
        redirectStatusCode: 301,
        redirectFromHostname: "example.net",
        redirectToHostname: "attacker.example.org",
        canonicalHostname: "attacker.example.org",
      },
    },
    {
      name: "requested hostname does not match the scanned hostname",
      hostname: "example.net",
      evidence: {
        requestedHostname: "www.example.net",
        finalHostname: "example.net",
        redirectStatusCode: 301,
        redirectFromHostname: "www.example.net",
        redirectToHostname: "example.net",
        canonicalHostname: "example.net",
      },
    },
    {
      name: "unsupported redirect status",
      hostname: "www.example.net",
      evidence: {
        requestedHostname: "www.example.net",
        finalHostname: "example.net",
        redirectStatusCode: 300,
        redirectFromHostname: "www.example.net",
        redirectToHostname: "example.net",
      },
    },
    {
      name: "temporary redirect claiming canonical hostname",
      hostname: "www.example.net",
      evidence: {
        requestedHostname: "www.example.net",
        finalHostname: "example.net",
        redirectStatusCode: 302,
        redirectFromHostname: "www.example.net",
        redirectToHostname: "example.net",
        canonicalHostname: "example.net",
      },
    },
    {
      name: "permanent redirect with a mismatched canonical hostname",
      hostname: "www.example.net",
      evidence: {
        requestedHostname: "www.example.net",
        finalHostname: "example.net",
        redirectStatusCode: 308,
        redirectFromHostname: "www.example.net",
        redirectToHostname: "example.net",
        canonicalHostname: "www.example.net",
      },
    },
  ];

  it("allows evidence without redirect identity fields", () => {
    expect(() => validateHostnameRedirectEvidence("example.net", { statusCode: 200 }))
      .not.toThrow();
  });

  it.each([301, 308])("accepts permanent exact-www redirects with canonical host (%i)", (statusCode) => {
    expect(() => validateHostnameRedirectEvidence("www.example.net", {
      requestedHostname: "www.example.net",
      finalHostname: "example.net",
      redirectStatusCode: statusCode,
      redirectFromHostname: "www.example.net",
      redirectToHostname: "example.net",
      canonicalHostname: "example.net",
    })).not.toThrow();
  });

  it.each([302, 303, 307])("accepts temporary exact-www redirects without canonical host (%i)", (statusCode) => {
    expect(() => validateHostnameRedirectEvidence("example.net", {
      requestedHostname: "example.net",
      finalHostname: "www.example.net",
      redirectStatusCode: statusCode,
      redirectFromHostname: "example.net",
      redirectToHostname: "www.example.net",
    })).not.toThrow();
  });

  it.each(invalidEvidenceCases)("rejects $name", ({ hostname, evidence }) => {
    expect(() => validateHostnameRedirectEvidence(hostname, evidence))
      .toThrow("scan_evidence_invalid");
  });
});
