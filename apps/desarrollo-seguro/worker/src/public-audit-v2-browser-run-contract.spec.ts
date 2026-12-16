import { describe, expect, it } from "vitest";
import {
  parsePublicAuditV2BrowserRunInput,
  parsePublicAuditV2BrowserRunInputText,
  parsePublicAuditV2BrowserRunOutput,
  parsePublicAuditV2BrowserRunOutputText,
  PublicAuditV2BrowserContractError,
  PUBLIC_AUDIT_V2_BROWSER_RUN_INPUT_MAX_BYTES,
  PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES,
  serializePublicAuditV2BrowserRunInput,
  serializePublicAuditV2BrowserRunOutput,
} from "./public-audit-v2-browser-run-contract.js";
import {
  MAX_COOKIES,
  MAX_STORAGE_KEYS,
  MAX_THIRD_PARTY_REQUESTS,
  type PublicAuditV2BrowserObservation,
} from "./public-audit-v2-browser-observation-types.js";

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174000";
const TARGET = "https://example.org/";
const BUDGET = { timeoutMs: 120_000, maxRequests: 1_000, maxReceivedBytes: 64 * 1024 * 1024 };
const MIB = 1024 * 1024;

function input(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET, budget: { ...BUDGET }, ...overrides };
}

function observed(overrides: Partial<PublicAuditV2BrowserObservation> = {}): PublicAuditV2BrowserObservation {
  return {
    status: "observed",
    failureCode: null,
    requestedHostname: "example.org",
    observedAt: "2026-12-16T10:00:00.000Z",
    cookies: [{ name: "session", domain: "example.org", secure: true, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown" }],
    webStorage: [{ storageKind: "local_storage", keyName: "theme", hostname: "example.org" }],
    thirdPartyRequests: [{ hostname: "tracker.example.net", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true }],
    discardedEntries: 0,
    ...overrides,
  };
}

function output(observation: unknown = observed(), overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { protocolVersion: 1, requestId: REQUEST_ID, observation, ...overrides };
}

const EXPECTED = { requestId: REQUEST_ID, targetUrl: TARGET };

function issuesOf(run: () => unknown): string[] {
  try {
    run();
  } catch (error) {
    if (error instanceof PublicAuditV2BrowserContractError) return [...error.issues];
    throw error;
  }
  throw new Error("expected a PublicAuditV2BrowserContractError");
}

describe("public audit V2 browser run input contract", () => {
  it("accepts a public https target and canonicalizes it like V1", () => {
    const parsed = parsePublicAuditV2BrowserRunInput(input({ targetUrl: "https://Example.ORG/ruta?x=1#fragmento" }));
    expect(parsed).toEqual({ protocolVersion: 1, requestId: REQUEST_ID, targetUrl: "https://example.org/ruta?x=1", budget: BUDGET });
  });

  it("accepts budgets at the V1 limits and small positive budgets", () => {
    expect(parsePublicAuditV2BrowserRunInput(input({ budget: { timeoutMs: 1, maxRequests: 1, maxReceivedBytes: 1 } })).budget)
      .toEqual({ timeoutMs: 1, maxRequests: 1, maxReceivedBytes: 1 });
    expect(parsePublicAuditV2BrowserRunInput(input()).budget).toEqual(BUDGET);
  });

  it("rejects a proxyUrl field, which only the coordinator may set", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ proxyUrl: "http://proxy:3128" }))))
      .toEqual(["input_shape_invalid"]);
  });

  it("rejects unknown fields inside the budget", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ budget: { ...BUDGET, extra: 1 } }))))
      .toEqual(["budget_shape_invalid"]);
  });

  it("rejects a missing budget field instead of filling a default", () => {
    const partial: Partial<typeof BUDGET> = { ...BUDGET };
    delete partial.maxRequests;
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ budget: partial }))))
      .toEqual(["budget_shape_invalid"]);
  });

  it("rejects budgets above the V1 limits", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ budget: { ...BUDGET, timeoutMs: 120_001 } }))))
      .toEqual(["budget_timeout_out_of_range"]);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ budget: { ...BUDGET, maxRequests: 1_001 } }))))
      .toEqual(["budget_requests_out_of_range"]);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ budget: { ...BUDGET, maxReceivedBytes: 64 * MIB + 1 } }))))
      .toEqual(["budget_bytes_out_of_range"]);
  });

  it("rejects zero, negative, fractional and non-numeric budgets", () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2, "1000", null]) {
      expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ budget: { ...BUDGET, maxRequests: bad } }))))
        .toEqual(["budget_requests_out_of_range"]);
    }
  });

  it("reports every invalid budget field in one run", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ budget: { timeoutMs: 0, maxRequests: 2_000, maxReceivedBytes: 1 } }))))
      .toEqual(["budget_timeout_out_of_range", "budget_requests_out_of_range"]);
  });

  it("rejects URLs that are not public https targets", () => {
    const rejected = [
      "http://example.org/",
      "https://127.0.0.1/",
      "https://169.254.169.254/latest",
      "https://localhost/",
      "https://intranet/",
      "https://user:pass@example.org/",
      "https://example.org:8443/",
      "https://[::1]/",
      "https://example.local/",
      "https://example.org/ con-espacio",
      "",
      " https://example.org/",
      42,
    ];
    for (const targetUrl of rejected) {
      expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ targetUrl })))).toEqual(["target_url_invalid"]);
    }
  });

  it("does not echo the rejected URL in the error message", () => {
    const secret = "https://example.org/?token=supersecreto-123&x=1 mal";
    try {
      parsePublicAuditV2BrowserRunInput(input({ targetUrl: secret }));
      throw new Error("expected rejection");
    } catch (error) {
      expect(String(error)).not.toContain("supersecreto");
      expect(String(error)).toContain("target_url_invalid");
    }
  });

  it("rejects a wrong protocol version or requestId", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ protocolVersion: 2 })))).toEqual(["protocol_version_invalid"]);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ requestId: "no-es-uuid" })))).toEqual(["request_id_invalid"]);
  });

  it("rejects text above the input size limit and malformed JSON", () => {
    const oversized = JSON.stringify(input()) + " ".repeat(PUBLIC_AUDIT_V2_BROWSER_RUN_INPUT_MAX_BYTES);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInputText(oversized))).toEqual(["input_too_large"]);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInputText("{no json"))).toEqual(["json_invalid"]);
  });

  it("round-trips through the serialized line", () => {
    const parsed = parsePublicAuditV2BrowserRunInput(input({ targetUrl: "https://Example.org/a" }));
    const line = serializePublicAuditV2BrowserRunInput(parsed);
    expect(line.endsWith("\n")).toBe(true);
    expect(parsePublicAuditV2BrowserRunInputText(line)).toEqual(parsed);
    expect(serializePublicAuditV2BrowserRunInput(parsePublicAuditV2BrowserRunInputText(line))).toBe(line);
  });
});

describe("public audit V2 browser run output contract", () => {
  it("accepts a successful observation for the requested host", () => {
    expect(parsePublicAuditV2BrowserRunOutput(output(), EXPECTED).observation.status).toBe("observed");
  });

  it("accepts a failed observation with a closed failure code and empty lists", () => {
    const failed = observed({ status: "failed", failureCode: "navigation_timeout", cookies: [], webStorage: [], thirdPartyRequests: [] });
    expect(parsePublicAuditV2BrowserRunOutput(output(failed), EXPECTED).observation.failureCode).toBe("navigation_timeout");
  });

  it("rejects failure codes outside the closed list", () => {
    const unknownCode = observed({ status: "failed", failureCode: "boom" as never, cookies: [], webStorage: [], thirdPartyRequests: [] });
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(unknownCode), EXPECTED))).toEqual(["observation_failure_code_invalid"]);
  });

  it("rejects an observed result that carries a failure code, and a failed one without it", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed({ failureCode: "navigation_failed" })), EXPECTED)))
      .toEqual(["observation_failure_code_inconsistent"]);
    const failedWithoutCode = observed({ status: "failed", cookies: [], webStorage: [], thirdPartyRequests: [] });
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(failedWithoutCode), EXPECTED)))
      .toEqual(["observation_failure_code_inconsistent"]);
  });

  it("rejects a failed observation that still carries observed lists", () => {
    const failed = observed({ status: "failed", failureCode: "navigation_failed" });
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(failed), EXPECTED))).toEqual(["observation_failed_lists_not_empty"]);
  });

  it("rejects unknown fields in the observation and in its entries", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output({ ...observed(), rawBody: "<html>" }), EXPECTED)))
      .toEqual(["observation_shape_invalid"]);
    const cookieWithValue = { ...observed().cookies[0], value: "secreto" };
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed({ cookies: [cookieWithValue as never] })), EXPECTED)))
      .toEqual(["cookies_entry_invalid"]);
  });

  it("rejects unknown fields at the envelope level", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed(), { debug: true }), EXPECTED)))
      .toEqual(["output_shape_invalid"]);
  });

  it("rejects an invalid timestamp, an invalid discarded count and invalid status codes", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed({ observedAt: "ayer" })), EXPECTED)))
      .toEqual(["observation_observed_at_invalid"]);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed({ discardedEntries: -1 })), EXPECTED)))
      .toEqual(["observation_discarded_entries_invalid"]);
    const badStatus = { ...observed().thirdPartyRequests[0], statusCode: 700 };
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed({ thirdPartyRequests: [badStatus as never] })), EXPECTED)))
      .toEqual(["third_party_requests_entry_invalid"]);
  });

  it("rejects lists above the observation limits", () => {
    const cookie = observed().cookies[0];
    const tooMany = Array.from({ length: 401 }, () => ({ ...cookie }));
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed({ cookies: tooMany })), EXPECTED)))
      .toEqual(["cookies_limit_exceeded"]);
  });

  it("rejects a correlation id that does not match the request", () => {
    const other = "123e4567-e89b-42d3-a456-426614174999";
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed(), { requestId: other }), EXPECTED)))
      .toEqual(["output_request_id_mismatch"]);
  });

  it("rejects an observation for a different hostname than the target", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed({ requestedHostname: "otro.example.org" })), EXPECTED)))
      .toEqual(["output_hostname_mismatch"]);
  });

  it("rejects text above the output size limit and malformed JSON", () => {
    const oversized = JSON.stringify(output()) + " ".repeat(PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutputText(oversized, EXPECTED))).toEqual(["output_too_large"]);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutputText("[", EXPECTED))).toEqual(["json_invalid"]);
  });

  it("round-trips a full observation through the serialized line", () => {
    const line = serializePublicAuditV2BrowserRunOutput(output(), EXPECTED);
    const parsed = parsePublicAuditV2BrowserRunOutputText(line, EXPECTED);
    expect(parsed.observation).toEqual(observed());
    expect(serializePublicAuditV2BrowserRunOutput(parsed, EXPECTED)).toBe(line);
  });

  it("never serializes an invalid output", () => {
    expect(issuesOf(() => serializePublicAuditV2BrowserRunOutput(output(observed({ failureCode: "navigation_failed" })), EXPECTED)))
      .toEqual(["observation_failure_code_inconsistent"]);
  });

  it("fits the largest output the validator admits: 400 entries per list with 256-character names and 253-character hostnames", () => {
    // Medición de W6 (tamaño real del peor caso válido): 626 114 bytes con ASCII, 831 K con comillas (escapadas),
    // 1 240 514 con caracteres de 4 bytes y 1 650 114 con sustitutos aislados (cada uno escapado como \uXXXX).
    // Con el tope anterior de 1 MiB, los dos últimos casos se rechazaban como output_too_large.
    const hostname = ["a".repeat(63), "b".repeat(63), "c".repeat(63), "d".repeat(57), "com"].join(".");
    const largest = (unit: string): PublicAuditV2BrowserObservation => {
      const name = unit.repeat(256);
      return observed({
        requestedHostname: hostname,
        cookies: Array.from({ length: MAX_COOKIES }, () => ({
          name, domain: hostname, secure: true, httpOnly: true, sameSite: "strict" as const, session: false, setBy: "unknown" as const,
        })),
        webStorage: Array.from({ length: MAX_STORAGE_KEYS }, () => ({ storageKind: "indexed_db" as const, keyName: name, hostname })),
        thirdPartyRequests: Array.from({ length: MAX_THIRD_PARTY_REQUESTS }, () => ({
          hostname, resourceType: "x".repeat(32), statusCode: 599, outcome: "pending" as const, hasIdentifierParam: true,
        })),
      });
    };
    const expected = { requestId: REQUEST_ID, targetUrl: `https://${hostname}/` };
    const sizes = ["a", "\u{1F600}", "\uD800"].map((unit) => {
      const line = serializePublicAuditV2BrowserRunOutput(output(largest(unit)), expected);
      expect(parsePublicAuditV2BrowserRunOutputText(line, expected).observation.cookies).toHaveLength(MAX_COOKIES);
      return Buffer.byteLength(line, "utf8");
    });
    expect(sizes.every((size) => size <= PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES)).toBe(true);
    expect(sizes[2]).toBeGreaterThan(MIB);
  });
});
