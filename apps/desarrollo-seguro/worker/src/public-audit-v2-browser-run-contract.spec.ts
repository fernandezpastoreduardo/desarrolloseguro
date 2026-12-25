import { describe, expect, it } from "vitest";
import {
  readPublicAuditV2BrowserRunFailureText,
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
const JOB_ID = "0b6f2a4e-1c3d-4e5f-8a9b-0c1d2e3f4a5b";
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
    pageLoad: "complete", pendingRequestCount: 0, observedAt: "2026-12-16T10:00:00.000Z",
    cookies: [{ name: "session", domain: "example.org", secure: true, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown" }],
    webStorage: [{ storageKind: "local_storage", keyName: "theme", hostname: "example.org" }],
    thirdPartyRequests: [{ hostname: "tracker.example.net", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true }],
    discardedEntries: 0, unreadEntries: 0,
    ...overrides,
  };
}

/** Resultado fallido: sin listas y con la carga y el recuento en null, como exige el contrato. */
function failedObserved(failureCode: PublicAuditV2BrowserObservation["failureCode"] = "navigation_timeout"): PublicAuditV2BrowserObservation {
  return {
    ...observed(), status: "failed", failureCode, pageLoad: null, pendingRequestCount: null,
    cookies: [], webStorage: [], thirdPartyRequests: [],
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

describe("public audit V2 browser navigation cause in the output", () => {
  const navigationFailed = (overrides: Partial<PublicAuditV2BrowserObservation>): PublicAuditV2BrowserObservation => observed({
    status: "failed", failureCode: "navigation_failed", pageLoad: null, pendingRequestCount: null,
    cookies: [], webStorage: [], thirdPartyRequests: [], ...overrides,
  });

  it("accepts a closed navigation cause on a failed navigation without response", () => {
    const line = serializePublicAuditV2BrowserRunOutput({ protocolVersion: 1, requestId: REQUEST_ID, observation: navigationFailed({ navigationCauseCode: "navigation_proxy_failed" }) }, EXPECTED);
    expect(parsePublicAuditV2BrowserRunOutputText(line, EXPECTED).observation.navigationCauseCode).toBe("navigation_proxy_failed");
  });

  it("rejects a navigation cause on an observed result or on a non-navigation failure", () => {
    const observedWithCause = { ...observed(), navigationCauseCode: "navigation_dns_failed" };
    const nonNavigation = navigationFailed({ failureCode: "browser_launch_failed", navigationCauseCode: "navigation_dns_failed" });
    for (const observation of [observedWithCause, nonNavigation]) {
      expect(() => parsePublicAuditV2BrowserRunOutput({ protocolVersion: 1, requestId: REQUEST_ID, observation }, EXPECTED))
        .toThrow(PublicAuditV2BrowserContractError);
      expect(() => parsePublicAuditV2BrowserRunOutput({ protocolVersion: 1, requestId: REQUEST_ID, observation }, EXPECTED))
        .toThrow(/observation_navigation_cause_invalid/u);
    }
  });

  it("accepts setup_timeout only on a browser_launch_failed, and rejects it on a navigation failure", () => {
    const setup = navigationFailed({ failureCode: "browser_launch_failed", navigationCauseCode: "setup_timeout" });
    expect(parsePublicAuditV2BrowserRunOutputText(
      serializePublicAuditV2BrowserRunOutput({ protocolVersion: 1, requestId: REQUEST_ID, observation: setup }, EXPECTED),
      EXPECTED,
    ).observation.navigationCauseCode).toBe("setup_timeout");
    const onNavigation = navigationFailed({ failureCode: "navigation_timeout", navigationCauseCode: "setup_timeout" });
    expect(() => parsePublicAuditV2BrowserRunOutput({ protocolVersion: 1, requestId: REQUEST_ID, observation: onNavigation }, EXPECTED))
      .toThrow(/observation_navigation_cause_invalid/u);
  });

  it("rejects a navigation cause outside the closed list, without echoing it", () => {
    const observation = { ...navigationFailed({}), navigationCauseCode: "https://example.org/secret" };
    let message = "";
    try {
      parsePublicAuditV2BrowserRunOutput({ protocolVersion: 1, requestId: REQUEST_ID, observation }, EXPECTED);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("observation_navigation_cause_invalid");
    expect(message).not.toContain("example.org");
  });
});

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

  it("accepts an optional jobId, keeps it in the canonical line, and omits it when absent", () => {
    const withJob = parsePublicAuditV2BrowserRunInput(input({ jobId: JOB_ID }));
    expect(withJob.jobId).toBe(JOB_ID);
    expect(serializePublicAuditV2BrowserRunInput(withJob)).toContain(`"jobId":"${JOB_ID}"`);
    const withoutJob = parsePublicAuditV2BrowserRunInput(input());
    expect(withoutJob).not.toHaveProperty("jobId");
    expect(serializePublicAuditV2BrowserRunInput(withoutJob)).not.toContain("jobId");
  });

  it("rejects a jobId that is not a UUID or not a string, with a closed issue", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ jobId: "trabajo-1" })))).toEqual(["job_id_invalid"]);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ jobId: 7 })))).toEqual(["job_id_invalid"]);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ jobId: null })))).toEqual(["job_id_invalid"]);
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
    const failed = failedObserved("navigation_timeout");
    expect(parsePublicAuditV2BrowserRunOutput(output(failed), EXPECTED).observation.failureCode).toBe("navigation_timeout");
  });

  it("accepts a failed observation with the no-response code and null page load fields", () => {
    expect(parsePublicAuditV2BrowserRunOutput(output(failedObserved("navigation_no_response")), EXPECTED).observation.failureCode)
      .toBe("navigation_no_response");
  });

  it("accepts a failed observation with the immediate network error code and null page load fields", () => {
    expect(parsePublicAuditV2BrowserRunOutput(output(failedObserved("navigation_failed")), EXPECTED).observation.failureCode)
      .toBe("navigation_failed");
  });

  it("accepts an incomplete page load with pending requests, and a complete one with none", () => {
    const incomplete = observed({ pageLoad: "incomplete", pendingRequestCount: 2 });
    expect(parsePublicAuditV2BrowserRunOutput(output(incomplete), EXPECTED).observation.pageLoad).toBe("incomplete");
    expect(parsePublicAuditV2BrowserRunOutput(output(observed()), EXPECTED).observation.pendingRequestCount).toBe(0);
  });

  it("rejects a page load outside the closed values and a page load on a failed result", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed({ pageLoad: "partial" as never })), EXPECTED)))
      .toEqual(["observation_page_load_invalid"]);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed({ pageLoad: null })), EXPECTED)))
      .toEqual(["observation_page_load_invalid"]);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output({ ...failedObserved(), pageLoad: "complete" }), EXPECTED)))
      .toEqual(["observation_page_load_invalid"]);
  });

  it("rejects a pending count on a failed result and a count that is not a non-negative integer on an observed one", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output({ ...failedObserved(), pendingRequestCount: 0 }), EXPECTED)))
      .toEqual(["observation_pending_request_count_invalid"]);
    for (const pendingRequestCount of [null, -1, 1.5, "2", Number.MAX_SAFE_INTEGER + 1]) {
      expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(
        output(observed({ pageLoad: "incomplete", pendingRequestCount: pendingRequestCount as never })), EXPECTED,
      ))).toEqual(["observation_pending_request_count_invalid"]);
    }
  });

  it("rejects a complete page load that still has pending requests", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed({ pendingRequestCount: 1 })), EXPECTED)))
      .toEqual(["observation_page_load_inconsistent"]);
  });

  it("rejects a result without the page load fields instead of filling them in", () => {
    const withoutPageLoad: Record<string, unknown> = { ...observed() };
    delete withoutPageLoad.pageLoad;
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(withoutPageLoad), EXPECTED))).toEqual(["observation_shape_invalid"]);
    const withoutPending: Record<string, unknown> = { ...observed() };
    delete withoutPending.pendingRequestCount;
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(withoutPending), EXPECTED))).toEqual(["observation_shape_invalid"]);
  });

  it("rejects failure codes outside the closed list", () => {
    const unknownCode = failedObserved("boom" as never);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(unknownCode), EXPECTED))).toEqual(["observation_failure_code_invalid"]);
  });

  it("rejects an observed result that carries a failure code, and a failed one without it", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed({ failureCode: "navigation_failed" })), EXPECTED)))
      .toEqual(["observation_failure_code_inconsistent"]);
    const failedWithoutCode = { ...failedObserved(), failureCode: null };
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(failedWithoutCode), EXPECTED)))
      .toEqual(["observation_failure_code_inconsistent"]);
  });

  it("rejects a failed observation that still carries observed lists", () => {
    const failed = { ...failedObserved(), cookies: observed().cookies };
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

  it("attaches the safe response shape to a non-JSON output, and only to outputs", () => {
    const shapeOf = (run: () => unknown) => {
      try {
        run();
      } catch (error) {
        return (error as { shape?: unknown }).shape;
      }
      return "no error";
    };
    expect(shapeOf(() => parsePublicAuditV2BrowserRunOutputText("[", EXPECTED))).toEqual({
      bytes: 1, lines: 1, nonJsonLines: 1, firstInvalidPosition: null, firstInvalidCharCode: null, empty: false,
    });
    expect(shapeOf(() => parsePublicAuditV2BrowserRunOutputText("", EXPECTED))).toEqual({
      bytes: 0, lines: 0, nonJsonLines: 0, firstInvalidPosition: null, firstInvalidCharCode: null, empty: true,
    });
    expect(shapeOf(() => parsePublicAuditV2BrowserRunInputText("{no json"))).toBeUndefined();
  });

  it("round-trips a full observation through the serialized line", () => {
    const line = serializePublicAuditV2BrowserRunOutput(output(), EXPECTED);
    const parsed = parsePublicAuditV2BrowserRunOutputText(line, EXPECTED);
    expect(parsed.observation).toEqual(observed());
    expect(serializePublicAuditV2BrowserRunOutput(parsed, EXPECTED)).toBe(line);
  });

  it("never serializes an invalid output", () => {
    expect(issuesOf(() => serializePublicAuditV2BrowserRunOutput(output(observed({ failureCode: "navigation_timeout" })), EXPECTED)))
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

describe("public audit V2 browser afterReject flag in the run contract", () => {
  it("defaults to absent (false) and keeps the canonical input unchanged when the flag is not sent", () => {
    const parsed = parsePublicAuditV2BrowserRunInput(input());
    expect(parsed).not.toHaveProperty("afterReject");
    expect(serializePublicAuditV2BrowserRunInput(parsed)).not.toContain("afterReject");
  });

  it("accepts afterReject true and carries it through the serialized line", () => {
    const line = serializePublicAuditV2BrowserRunInput(input({ afterReject: true }));
    expect(parsePublicAuditV2BrowserRunInputText(line).afterReject).toBe(true);
    expect(serializePublicAuditV2BrowserRunInput(parsePublicAuditV2BrowserRunInputText(line))).toBe(line);
  });

  it("accepts afterReject false as an explicit value without adding it to the canonical form", () => {
    expect(parsePublicAuditV2BrowserRunInput(input({ afterReject: false }))).not.toHaveProperty("afterReject");
  });

  it("rejects a non-boolean afterReject with a closed code, without echoing it", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ afterReject: "yes" })))).toEqual(["input_after_reject_invalid"]);
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput(input({ afterReject: 1 })))).toEqual(["input_after_reject_invalid"]);
  });

  it("still rejects unknown keys next to the optional afterReject", () => {
    expect(() => parsePublicAuditV2BrowserRunInput(input({ afterReject: true, afterRejectMode: "click" })))
      .toThrow(/input_shape_invalid/u);
  });

  it("accepts an applied afterReject in the output only when the expectation requested it", () => {
    const withStep = observed({ afterReject: { status: "control_not_found" } });
    expect(parsePublicAuditV2BrowserRunOutput(output(withStep), { ...EXPECTED, afterReject: true }).observation.afterReject)
      .toEqual({ status: "control_not_found" });
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(withStep), EXPECTED))).toEqual(["observation_after_reject_unexpected"]);
  });

  it("requires afterReject on an observed output when requested", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed()), { ...EXPECTED, afterReject: true })))
      .toEqual(["observation_after_reject_missing"]);
  });

  it("keeps a failed output without afterReject valid when requested", () => {
    expect(parsePublicAuditV2BrowserRunOutput(output(failedObserved()), { ...EXPECTED, afterReject: true }).observation.status).toBe("failed");
  });
});

describe("paso 2a: código cerrado del coordinador con la bandera de rechazo apagada", () => {
  it("accepts after_reject_disabled as a closed failure code", () => {
    const line = `${JSON.stringify({ protocolVersion: 1, failure: { codes: ["after_reject_disabled"] } })}\n`;
    expect(readPublicAuditV2BrowserRunFailureText(line)).toEqual(["after_reject_disabled"]);
  });
});

describe("run contract: medición sin cookies (C2a)", () => {
  const BASE = {
    protocolVersion: 1,
    requestId: "123e4567-e89b-42d3-a456-426614174020",
    targetUrl: "https://example.org/",
    budget: { timeoutMs: 120000, maxRequests: 1000, maxReceivedBytes: 67108864 },
  };

  it("keeps cookieless canonical: absent when false, true only when requested", () => {
    expect(parsePublicAuditV2BrowserRunInput({ ...BASE, cookieless: false })).not.toHaveProperty("cookieless");
    expect(parsePublicAuditV2BrowserRunInput({ ...BASE, cookieless: true })).toMatchObject({ cookieless: true });
  });

  it("rejects a non-boolean cookieless with its own closed code", () => {
    expect(() => parsePublicAuditV2BrowserRunInput({ ...BASE, cookieless: "yes" }))
      .toThrow(PublicAuditV2BrowserContractError);
    try {
      parsePublicAuditV2BrowserRunInput({ ...BASE, cookieless: "yes" });
    } catch (error) {
      expect((error as PublicAuditV2BrowserContractError).issues).toEqual(["input_cookieless_invalid"]);
    }
  });
});

describe("public audit V2 browser cookieless measurement after reject in the run contract", () => {
  const AFTER_STORED = { status: "measured", completedProofs: ["stored"], providers: [{ providerId: "google-analytics", proof: "stored" }] };
  const appliedWith = (cookielessIdentifier?: Record<string, unknown>) => ({
    status: "applied", observedAt: "2026-12-16T10:00:07.000Z", cookies: [], webStorage: [], thirdPartyRequests: [],
    pageLoad: "complete", pendingRequestCount: 0, ...(cookielessIdentifier === undefined ? {} : { cookielessIdentifier }),
  });
  const withBefore = (afterReject: unknown) => observed({
    cookielessIdentifier: { status: "measured", completedProofs: ["stored", "repeated"], providers: [] }, afterReject,
  } as Partial<PublicAuditV2BrowserObservation>);
  const BOTH = { expected: { ...EXPECTED, afterReject: true, cookieless: true } };

  it("round-trips an applied reading with its after-reject measurement when both were requested", () => {
    const line = serializePublicAuditV2BrowserRunOutput(output(withBefore(appliedWith(AFTER_STORED))), BOTH.expected);
    expect(JSON.parse(line).observation.afterReject.cookielessIdentifier).toEqual(AFTER_STORED);
  });

  it("rejects an applied reading without its measurement when cookieless was requested", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutputText(JSON.stringify(output(withBefore(appliedWith()))), BOTH.expected)))
      .toEqual(["after_reject_shape_invalid"]);
  });

  it("rejects the after-reject measurement when cookieless was not requested", () => {
    const line = JSON.stringify(output(observed({ afterReject: appliedWith(AFTER_STORED) } as Partial<PublicAuditV2BrowserObservation>)));
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutputText(line, { ...EXPECTED, afterReject: true })))
      .toEqual(["after_reject_shape_invalid"]);
  });
});

describe("public audit V2 browser consent stage capture in the run output contract (T2b, tarea 1)", () => {
  const CAPTURE = {
    snapshot: {
      truncation: null,
      tcfApiPresent: false,
      scopes: [{ kind: "document", nodes: [{ tag: "div", children: [{ tag: "button", labelText: "Aceptar" }] }] }],
    },
    controlNodes: [{ role: "button", text: "Aceptar", consentContainer: true, saveCategoryState: null }],
  };
  const withCapture = (value: unknown = CAPTURE) => observed({ consentStageCapture: value } as Partial<PublicAuditV2BrowserObservation>);

  it("round-trips an observed output with its consent stage capture through the serialized line", () => {
    const line = serializePublicAuditV2BrowserRunOutput(output(withCapture()), EXPECTED);
    expect(JSON.parse(line).observation.consentStageCapture).toEqual(CAPTURE);
  });

  it("keeps accepting an observed output without the capture (regression: the contract is unchanged when absent)", () => {
    const line = serializePublicAuditV2BrowserRunOutput(output(observed()), EXPECTED);
    expect(JSON.parse(line).observation).not.toHaveProperty("consentStageCapture");
    expect(parsePublicAuditV2BrowserRunOutputText(JSON.stringify(output(observed())), EXPECTED).observation.status).toBe("observed");
  });

  it("rejects the capture on a failed observation, because only an observed page has one", () => {
    const failed = { ...failedObserved("navigation_timeout"), consentStageCapture: CAPTURE };
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(failed), EXPECTED)))
      .toEqual(["observation_consent_stage_capture_unexpected"]);
  });

  it("reports an invalid capture with its closed code and without echoing its values", () => {
    const bad = { ...CAPTURE, controlNodes: [{ role: "button", text: "secreto-valor-observado", href: "https://x.example/" }] };
    const issues = issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(withCapture(bad)), EXPECTED));
    expect(issues).toEqual(["consent_stage_capture_invalid"]);
  });

  it("reports a limit violation as its own closed code", () => {
    const scopes = [{ kind: "document", nodes: Array.from({ length: 2_001 }, () => ({ tag: "div" })) }];
    const over = { ...CAPTURE, snapshot: { truncation: null, tcfApiPresent: false, scopes } };
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(withCapture(over)), EXPECTED)))
      .toEqual(["consent_stage_capture_limit_exceeded"]);
  });
});

describe("public audit V2 consent stage request in the run contract (T2b, tarea 2)", () => {
  const CAPTURE = {
    snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] },
    controlNodes: [{ role: "button", text: "Aceptar", domId: null }],
  };
  const requested = { ...EXPECTED, consentStage: true };

  it("round-trips the request flag in the input line and omits it when not requested", () => {
    const line = serializePublicAuditV2BrowserRunInput({ ...input(), consentStage: true });
    expect(JSON.parse(line).consentStage).toBe(true);
    expect(JSON.parse(serializePublicAuditV2BrowserRunInput(input()))).not.toHaveProperty("consentStage");
  });

  it("rejects a non-boolean request flag with its closed code", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput({ ...input(), consentStage: "yes" })))
      .toEqual(["input_consent_stage_invalid"]);
  });

  it("rejects the request together with the performance run", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunInput({ ...input(), consentStage: true, performance: true })))
      .toEqual(["input_performance_invalid"]);
  });

  it("requires the capture on an observed result when it was requested", () => {
    expect(issuesOf(() => parsePublicAuditV2BrowserRunOutput(output(observed()), requested)))
      .toEqual(["observation_consent_stage_capture_missing"]);
  });

  it("accepts a captured observation, and a closed read failure in place of the capture", () => {
    const captured = { ...observed(), consentStageCapture: CAPTURE };
    expect(parsePublicAuditV2BrowserRunOutput(output(captured), requested).observation.consentStageCapture).toEqual(CAPTURE);
    const failed = { ...observed(), consentStageCapture: { readFailure: "observation_read_failed" } };
    expect(parsePublicAuditV2BrowserRunOutput(output(failed), requested).observation.status).toBe("observed");
  });

  it("does not require the capture on a failed observation even when it was requested", () => {
    expect(parsePublicAuditV2BrowserRunOutput(output(failedObserved("navigation_timeout")), requested).observation.status)
      .toBe("failed");
  });

  it("keeps the output contract unchanged when the request was not made (regression)", () => {
    expect(parsePublicAuditV2BrowserRunOutput(output(observed()), EXPECTED).observation.status).toBe("observed");
  });
});


describe("public audit V2 browser observation without egress proxy statistics", () => {
  it("round-trips the mark only on an observed and incomplete load", () => {
    const marked = observed({ pageLoad: "incomplete", egressUnverified: true });
    const line = serializePublicAuditV2BrowserRunOutput(output(marked), EXPECTED);
    expect(JSON.parse(line)).toMatchObject({ observation: { egressUnverified: true, pageLoad: "incomplete" } });
    expect(issuesOf(() => serializePublicAuditV2BrowserRunOutput(output(observed({ egressUnverified: true })), EXPECTED)))
      .toEqual(["observation_shape_invalid"]);
    expect(issuesOf(() => serializePublicAuditV2BrowserRunOutput(
      output({ ...marked, egressUnverified: false }), EXPECTED))).toEqual(["observation_shape_invalid"]);
  });
});
