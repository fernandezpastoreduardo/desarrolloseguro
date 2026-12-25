import { describe, expect, it, vi } from "vitest";
import {
  PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES,
  PUBLIC_AUDIT_V2_LOAD_RETRY_DEFAULT_WAIT_MS,
  PUBLIC_AUDIT_V2_LOAD_RETRY_HUNG_WAIT_MS,
  PUBLIC_AUDIT_V2_LOAD_RETRY_MAX_WAIT_MS,
  retryDelayMs,
  runPublicAuditV2BrowserExecutor,
  type PublicAuditV2BrowserExecutorDependencies,
} from "./public-audit-v2-browser-executor-entrypoint.js";
import {
  parsePublicAuditV2BrowserRunOutputText,
  readPublicAuditV2BrowserRunFailureText,
} from "./public-audit-v2-browser-run-contract.js";
import { serializePublicAuditV2BrowserProgressLine } from "./public-audit-v2-browser-progress-line.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { ObservePublicAuditV2BeforeChoiceOptions, PublicAuditV2AfterObserve } from "./public-audit-v2-browser-observation.js";

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174000";
const TARGET_URL = "https://example.org/";
const PROXY_URL = "http://privacy-egress:3128";
const BUDGET = { timeoutMs: 120_000, maxRequests: 1000, maxReceivedBytes: 67_108_864 };

const validInput = JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET_URL, budget: BUDGET });

const observation: PublicAuditV2BrowserObservation = {
  status: "observed",
  failureCode: null,
  requestedHostname: "example.org",
  pageLoad: "complete", pendingRequestCount: 0, observedAt: "2026-12-16T10:00:00.000Z",
  cookies: [],
  webStorage: [],
  thirdPartyRequests: [],
  discardedEntries: 0, unreadEntries: 0,
};

function dependencies(overrides: Partial<PublicAuditV2BrowserExecutorDependencies> = {}) {
  const lines: string[] = [];
  const observe = vi.fn(async (options: ObservePublicAuditV2BeforeChoiceOptions) => (options ? observation : observation));
  const deps: PublicAuditV2BrowserExecutorDependencies = {
    readInput: async () => validInput,
    writeLine: (line) => lines.push(line),
    proxyUrl: PROXY_URL,
    observe,
    measurePerformance: vi.fn(async () => []),
    ...overrides,
  };
  return { deps, lines, observe };
}

describe("public audit V2 browser executor entrypoint", () => {
  it("validates the input, observes with the coordinator proxy and writes only the output contract line", async () => {
    const { deps, lines, observe } = dependencies();

    const code = await runPublicAuditV2BrowserExecutor(deps);

    expect(code).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(observe).toHaveBeenCalledTimes(1);
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({ targetUrl: TARGET_URL, proxyUrl: PROXY_URL, timeoutMs: BUDGET.timeoutMs }));
    expect(lines).toHaveLength(1);
    expect(parsePublicAuditV2BrowserRunOutputText(lines[0] as string, { requestId: REQUEST_ID, targetUrl: TARGET_URL }).observation).toEqual(observation);
  });

  it("writes a failed observation as a valid output, not as a run failure", async () => {
    const failed: PublicAuditV2BrowserObservation = {
      ...observation, status: "failed", failureCode: "navigation_timeout", pageLoad: null, pendingRequestCount: null,
      cookies: [], webStorage: [], thirdPartyRequests: [],
    };
    const { deps, lines } = dependencies({ observe: async () => failed });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(parsePublicAuditV2BrowserRunOutputText(lines[0] as string, { requestId: REQUEST_ID, targetUrl: TARGET_URL }).observation.status).toBe("failed");
  });

  it("carries the closed navigation cause from observe's internal diagnostic to the output, never a raw detail", async () => {
    const failed: PublicAuditV2BrowserObservation = {
      ...observation, status: "failed", failureCode: "navigation_failed", pageLoad: null, pendingRequestCount: null,
      cookies: [], webStorage: [], thirdPartyRequests: [],
    };
    const observe = vi.fn(async (options: Parameters<PublicAuditV2BrowserExecutorDependencies["observe"]>[0]) => {
      options.onDiagnostic?.({ stage: "observe", pageLoad: null, pendingRequestCount: null, causeCode: "navigation_dns_failed" });
      return failed;
    });
    const { deps, lines } = dependencies({ observe });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({ onDiagnostic: expect.any(Function) }));
    const output = parsePublicAuditV2BrowserRunOutputText(lines[0] as string, { requestId: REQUEST_ID, targetUrl: TARGET_URL }).observation;
    expect(output).toMatchObject({ status: "failed", failureCode: "navigation_failed", navigationCauseCode: "navigation_dns_failed" });
    expect(lines[0]).not.toContain("example.org:");
  });

  it("does not attach a navigation cause to an observed result", async () => {
    const { deps, lines } = dependencies({
      observe: async (options) => {
        options.onDiagnostic?.({ stage: "observe", pageLoad: "complete", pendingRequestCount: 0, causeCode: null });
        return observation;
      },
    });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(parsePublicAuditV2BrowserRunOutputText(lines[0] as string, { requestId: REQUEST_ID, targetUrl: TARGET_URL }).observation)
      .not.toHaveProperty("navigationCauseCode");
  });

  it("rejects input with extra keys such as a worker-supplied proxy, without observing", async () => {
    const { deps, lines, observe } = dependencies({
      readInput: async () => JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET_URL, budget: BUDGET, proxyUrl: "http://evil.example:3128" }),
    });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.inputInvalid);
    expect(observe).not.toHaveBeenCalled();
    expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual(["input_shape_invalid"]);
  });

  it("reports oversized, empty and non-JSON input with closed codes", async () => {
    for (const [input, code] of [
      ["x".repeat(4097), "input_too_large"],
      ["", "json_invalid"],
      ["{not json", "json_invalid"],
    ] as const) {
      const { deps, lines, observe } = dependencies({ readInput: async () => input });

      expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.inputInvalid);
      expect(observe).not.toHaveBeenCalled();
      expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual([code]);
    }
  });

  it("reports an unsafe target without echoing it", async () => {
    const { deps, lines } = dependencies({
      readInput: async () => JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, targetUrl: "http://127.0.0.1/secret-path", budget: BUDGET }),
    });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.inputInvalid);
    expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual(["target_url_invalid"]);
    expect(lines[0]).not.toContain("secret-path");
  });

  it("refuses to run when the proxy is missing, invalid or not http", async () => {
    for (const [proxyUrl, code] of [
      [undefined, "proxy_missing"],
      ["", "proxy_missing"],
      ["https://privacy-egress:3128", "proxy_invalid"],
      ["http://user:pass@privacy-egress:3128", "proxy_invalid"],
    ] as const) {
      const { deps, lines, observe } = dependencies({ proxyUrl });

      expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
      expect(observe).not.toHaveBeenCalled();
      expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual([code]);
    }
  });

  it("rejects budgets below the V1 maxima instead of silently ignoring them", async () => {
    const { deps, lines, observe } = dependencies({
      readInput: async () => JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET_URL, budget: { ...BUDGET, maxRequests: 10 } }),
    });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
    expect(observe).not.toHaveBeenCalled();
    expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual(["budget_unsupported"]);
  });

  it.each([
    ["a Chromium timeout", Object.assign(new Error("Timeout 30000ms exceeded."), { name: "TimeoutError" }), "chromium_timeout"],
    ["a closed browser target", Object.assign(new Error("Target page, context or browser has been closed"), { name: "TargetClosedError" }), "chromium_target_closed"],
    ["a Chromium network error", new Error("net::ERR_NAME_NOT_RESOLVED at https://example.org/?token=1"), "chromium_network_error"],
  ])("reports %s with its closed code and no message text", async (_label, error, code) => {
    const { deps, lines } = dependencies({ observe: async () => { throw error; } });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
    expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual([code]);
    expect(lines[0]).not.toContain("token");
    expect(lines[0]).not.toContain("example.org");
  });

  it("reports an unexpected observation error as a runtime failure with no output line", async () => {
    const { deps, lines } = dependencies({ observe: async () => { throw new Error("https://example.org/private?token=1"); } });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
    expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual(["runtime_failed"]);
    expect(lines[0]).not.toContain("token");
  });

  it("refuses to emit an observation whose hostname does not match the requested target", async () => {
    const { deps, lines } = dependencies({
      observe: async () => ({ ...observation, requestedHostname: "other.example" }),
    });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
    expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual(["output_hostname_mismatch"]);
  });

  it("turns a stdin read error into a runtime failure", async () => {
    const { deps, lines, observe } = dependencies({ readInput: async () => { throw new Error("EPIPE"); } });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
    expect(observe).not.toHaveBeenCalled();
    expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual(["runtime_failed"]);
  });
});

describe("public audit V2 browser executor afterReject step wiring", () => {
  const inputWithAfterReject = JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET_URL, budget: BUDGET, afterReject: true });
  const afterStep: PublicAuditV2AfterObserve = async () => ({ status: "control_not_found" });

  it("does not create a step and does not pass one when the flag is absent", async () => {
    const createAfterObserve = vi.fn(() => afterStep);
    const { deps, observe } = dependencies({ createAfterObserve });
    await runPublicAuditV2BrowserExecutor(deps);
    expect(createAfterObserve).not.toHaveBeenCalled();
    expect(observe.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ afterObserve: undefined }));
  });

  it("fails closed with a closed code when afterReject is requested and no step factory is wired", async () => {
    const { deps, lines, observe } = dependencies({ readInput: async () => inputWithAfterReject });
    const code = await runPublicAuditV2BrowserExecutor(deps);
    expect(code).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
    expect(observe).not.toHaveBeenCalled();
    expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual(["after_reject_unsupported"]);
  });

  it("passes the requested flag and the factory's step to observe, and writes the afterReject block", async () => {
    const createAfterObserve = vi.fn(() => afterStep);
    const observeWithStep = vi.fn(async (options: { afterObserve?: PublicAuditV2AfterObserve }) => {
      expect(options.afterObserve).toBe(afterStep);
      return { ...observation, afterReject: { status: "control_not_found" as const } };
    });
    const { deps, lines } = dependencies({ readInput: async () => inputWithAfterReject, createAfterObserve, observe: observeWithStep });
    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(createAfterObserve).toHaveBeenCalledWith(expect.objectContaining({ afterReject: true, targetUrl: TARGET_URL }));
    expect(parsePublicAuditV2BrowserRunOutputText(lines[0] as string, { requestId: REQUEST_ID, targetUrl: TARGET_URL, afterReject: true }).observation.afterReject)
      .toEqual({ status: "control_not_found" });
  });

  it("reports a requested but missing afterReject block as a runtime failure with its closed code", async () => {
    const { deps, lines } = dependencies({ readInput: async () => inputWithAfterReject, createAfterObserve: () => afterStep });
    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
    expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual(["observation_after_reject_missing"]);
  });
});

describe("paso 2a: la fábrica de producción del ejecutor", () => {
  it("creates a reject step that the executor accepts as createAfterObserve", async () => {
    const { createPublicAuditV2RejectAfterObserve } = await import("./public-audit-v2-consent-reject-step.js");
    const createAfterObserve = vi.fn(() => createPublicAuditV2RejectAfterObserve());
    const { deps, lines } = dependencies({
      readInput: async () => JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET_URL, budget: BUDGET, afterReject: true }),
      createAfterObserve,
      observe: async (options) => {
        expect(typeof options.afterObserve).toBe("function");
        return { ...observation, afterReject: { status: "control_not_found" as const } };
      },
    });
    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(createAfterObserve).toHaveBeenCalledOnce();
    expect(lines).toHaveLength(1);
  });
});

describe("C2a: medición sin cookies en el ejecutor", () => {
  const inputWithCookieless = JSON.stringify({ protocolVersion: 1, requestId: REQUEST_ID, targetUrl: TARGET_URL, budget: BUDGET, cookieless: true });
  const measured = { status: "measured" as const, completedProofs: ["stored", "repeated"] as ["stored", "repeated"], providers: [{ providerId: "hotjar", proof: "stored" as const }] };

  it("does not pass a cookieless option when the input does not request it", async () => {
    const { deps, observe } = dependencies();
    await runPublicAuditV2BrowserExecutor(deps);
    expect(observe.mock.calls[0]?.[0]).not.toHaveProperty("cookieless");
  });

  it("passes the catalog to observe when cookieless is requested, and writes the categorical result", async () => {
    const catalog = { classifier: {} as never, catalogVersion: "test-catalog" };
    const observeWithMeasurement = vi.fn(async (options: ObservePublicAuditV2BeforeChoiceOptions) => {
      expect(options.cookieless?.catalog).toBe(catalog);
      return { ...observation, cookielessIdentifier: measured };
    });
    const { deps, lines } = dependencies({ readInput: async () => inputWithCookieless, observe: observeWithMeasurement, catalog });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(parsePublicAuditV2BrowserRunOutputText(lines[0] as string, { requestId: REQUEST_ID, targetUrl: TARGET_URL, cookieless: true }).observation.cookielessIdentifier)
      .toEqual(measured);
  });

  it("reports a requested but missing cookielessIdentifier as a runtime failure with its closed code", async () => {
    const { deps, lines } = dependencies({ readInput: async () => inputWithCookieless });
    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
    expect(readPublicAuditV2BrowserRunFailureText(lines[0] as string)).toEqual(["observation_cookieless_missing"]);
  });
});

describe("public audit V2 browser executor entrypoint: progreso en curso (E-2)", () => {
  it("writes the phase lines before the final line, on the progress channel only, with the request id", async () => {
    const progress: string[] = [];
    const observe = vi.fn(async (options: ObservePublicAuditV2BeforeChoiceOptions) => {
      options.onPhase?.({ stage: "capture", code: "completed" });
      options.onPhase?.({ stage: "consent", code: "started" });
      return observation;
    });
    const { deps, lines } = dependencies({ observe, writeProgressLine: (line) => progress.push(line) });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);

    expect(progress.map((line) => JSON.parse(line) as unknown)).toEqual([
      { protocolVersion: 1, requestId: REQUEST_ID, progress: { stage: "capture", code: "completed" } },
      { protocolVersion: 1, requestId: REQUEST_ID, progress: { stage: "consent", code: "started" } },
    ]);
    expect(lines).toHaveLength(1);
    expect(parsePublicAuditV2BrowserRunOutputText(lines[0] as string, { requestId: REQUEST_ID, targetUrl: TARGET_URL }).observation).toEqual(observation);
  });

  it("without a progress channel the observation gets no phase callback and the output does not change", async () => {
    const observe = vi.fn(async (options: ObservePublicAuditV2BeforeChoiceOptions) => {
      expect(options.onPhase).toBeUndefined();
      return observation;
    });
    const { deps, lines } = dependencies({ observe });

    expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(lines).toHaveLength(1);
  });

  describe("one bounded retry when the site answers 429 or 503", () => {
    const incompleteBy = (statusCode: number, retryAfterSeconds?: number) => ({
      stage: "observe" as const, pageLoad: "incomplete" as const, pendingRequestCount: 0, causeCode: null,
      loadDetail: { statusCode, ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }), loadOutcome: "loaded", quiet: "complete", elapsedMs: 3000, pending: [] },
    });

    it("waits and observes a second time, keeping the second observation", async () => {
      const sleep = vi.fn(async () => undefined);
      let calls = 0;
      const { deps, lines } = dependencies({
        sleep,
        observe: async (options) => {
          calls += 1;
          if (calls === 1) { options.onDiagnostic?.(incompleteBy(429)); return { ...observation, pageLoad: "incomplete" }; }
          options.onDiagnostic?.({ stage: "observe", pageLoad: "complete", pendingRequestCount: 0, causeCode: null });
          return observation;
        },
      });

      expect(await runPublicAuditV2BrowserExecutor(deps)).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
      expect(calls).toBe(2);
      expect(sleep).toHaveBeenCalledWith(PUBLIC_AUDIT_V2_LOAD_RETRY_DEFAULT_WAIT_MS);
      expect(parsePublicAuditV2BrowserRunOutputText(lines[0] as string, { requestId: REQUEST_ID, targetUrl: TARGET_URL }).observation).toEqual(observation);
    });

    it("retries only once even if the site keeps refusing", async () => {
      const sleep = vi.fn(async () => undefined);
      let calls = 0;
      const { deps } = dependencies({
        sleep,
        observe: async (options) => { calls += 1; options.onDiagnostic?.(incompleteBy(503)); return { ...observation, pageLoad: "incomplete" }; },
      });

      await runPublicAuditV2BrowserExecutor(deps);
      expect(calls).toBe(2);
      expect(sleep).toHaveBeenCalledTimes(1);
    });

    it("does not retry other statuses nor a load that is merely slow", async () => {
      for (const diagnostic of [incompleteBy(404), incompleteBy(500), { ...incompleteBy(200), loadDetail: undefined }]) {
        const sleep = vi.fn(async () => undefined);
        let calls = 0;
        const { deps } = dependencies({ sleep, observe: async (options) => { calls += 1; options.onDiagnostic?.(diagnostic); return observation; } });
        await runPublicAuditV2BrowserExecutor(deps);
        expect(calls).toBe(1);
        expect(sleep).not.toHaveBeenCalled();
      }
    });

    it("retries once, after a short wait, when a third party hung, and keeps the second observation", async () => {
      const sleep = vi.fn(async () => undefined);
      let calls = 0;
      const hung = { ...incompleteBy(200), loadDetail: { ...incompleteBy(200).loadDetail, hungThirdParty: true as const } };
      const { deps } = dependencies({
        sleep,
        observe: async (options) => { calls += 1; options.onDiagnostic?.(hung); return { ...observation, pageLoad: "incomplete" }; },
      });
      await runPublicAuditV2BrowserExecutor(deps);
      expect(calls).toBe(2);
      expect(sleep).toHaveBeenCalledWith(PUBLIC_AUDIT_V2_LOAD_RETRY_HUNG_WAIT_MS);
    });

    it("writes each progress phase once across the retry, so the worker does not reject the whole observation", async () => {
      const written: string[] = [];
      const { deps } = dependencies({
        sleep: async () => undefined,
        writeProgressLine: (line: string) => { written.push(line); },
        observe: async (options) => {
          options.onDiagnostic?.(incompleteBy(429, 0));
          options.onPhase?.({ stage: "capture", code: "completed" });
          options.onPhase?.({ stage: "consent", code: "started" });
          return { ...observation, pageLoad: "incomplete" };
        },
      });

      await runPublicAuditV2BrowserExecutor(deps);

      expect(written).toEqual([
        serializePublicAuditV2BrowserProgressLine(REQUEST_ID, { stage: "capture", code: "completed" }),
        serializePublicAuditV2BrowserProgressLine(REQUEST_ID, { stage: "consent", code: "started" }),
      ]);
    });

    it("honours Retry-After up to a cap", () => {
      expect(retryDelayMs([incompleteBy(429, 3)])).toBe(3000);
      expect(retryDelayMs([incompleteBy(429, 600)])).toBe(PUBLIC_AUDIT_V2_LOAD_RETRY_MAX_WAIT_MS);
      expect(retryDelayMs([])).toBeNull();
    });
  });
});
