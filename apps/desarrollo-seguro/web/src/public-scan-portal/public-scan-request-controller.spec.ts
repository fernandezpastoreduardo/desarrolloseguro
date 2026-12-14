import { describe, expect, it, vi } from "vitest";
import { createPublicScanRequestController, type PublicScanRequestContext } from "./public-scan-request-controller.js";
import type { AnalysisRequestResult, DomainStatus } from "./public-scan-contract.js";

const STATUS: DomainStatus = {
  hostname: "example.com",
  enrollment: "on_demand",
  state: "not_scanned",
  failureCode: null,
  activeJobId: null,
  lastReport: null,
  checkedAt: "2026-11-29T00:00:00.000Z",
};
const URL = "https://example.com/jobs?source=public";
const ACCEPTED: AnalysisRequestResult = {
  hostname: STATUS.hostname,
  targetUrl: URL,
  state: "queued",
  jobId: "123e4567-e89b-42d3-a456-426614174123",
};

function context(overrides: Partial<PublicScanRequestContext> = {}): PublicScanRequestContext {
  return {
    status: STATUS,
    targetUrl: URL,
    authorizationConfirmed: true,
    portalState: "ready",
    ...overrides,
  };
}

describe("public scan request controller", () => {
  it("ignores requests missing status, URL, authorization, or permitted portal state", async () => {
    const submit = vi.fn().mockResolvedValue(ACCEPTED);
    const controller = createPublicScanRequestController(submit);
    const callbacks = { isTargetCurrent: () => true, onStarted: vi.fn() };

    await expect(controller.request(context({ status: null }), callbacks)).resolves.toEqual({ kind: "ignored" });
    await expect(controller.request(context({ targetUrl: "" }), callbacks)).resolves.toEqual({ kind: "ignored" });
    await expect(controller.request(context({ authorizationConfirmed: false }), callbacks)).resolves.toEqual({ kind: "ignored" });
    await expect(controller.request(context({ portalState: "loading" }), callbacks)).resolves.toEqual({ kind: "ignored" });
    expect(submit).not.toHaveBeenCalled();
    expect(callbacks.onStarted).not.toHaveBeenCalled();
  });

  it("submits the exact target after starting the UI lifecycle", async () => {
    const order: string[] = [];
    const submit = vi.fn(async (hostname: string, targetUrl: string) => {
      order.push("submit");
      expect(hostname).toBe(STATUS.hostname);
      expect(targetUrl).toBe(URL);
      return ACCEPTED;
    });
    const controller = createPublicScanRequestController(submit);
    const result = await controller.request(context(), {
      isTargetCurrent: () => true,
      onStarted: () => order.push("started"),
    });

    expect(result).toEqual({ kind: "accepted", response: ACCEPTED });
    expect(order).toEqual(["started", "submit"]);
  });

  it("deduplicates an in-flight request for the same hostname and exact URL", async () => {
    let resolveRequest!: (result: AnalysisRequestResult) => void;
    const submit = vi.fn(() => new Promise<AnalysisRequestResult>((resolve) => { resolveRequest = resolve; }));
    const controller = createPublicScanRequestController(submit);
    const callbacks = { isTargetCurrent: () => true, onStarted: vi.fn() };

    const first = controller.request(context(), callbacks);
    await expect(controller.request(context(), callbacks)).resolves.toEqual({ kind: "ignored" });
    expect(submit).toHaveBeenCalledOnce();
    resolveRequest(ACCEPTED);
    await expect(first).resolves.toEqual({ kind: "accepted", response: ACCEPTED });
  });

  it("retries automatically only for the same target, then clears that authorization on navigation", async () => {
    const submit = vi.fn().mockResolvedValue(ACCEPTED);
    const controller = createPublicScanRequestController(submit);
    const callbacks = { isTargetCurrent: () => true, onStarted: vi.fn() };

    await controller.request(context({ authorizationConfirmed: false, portalState: "loading" }), callbacks, {
      automaticallyAuthorized: true,
    });
    await expect(controller.retry(context({ authorizationConfirmed: false, portalState: "ready" }), callbacks))
      .resolves.toEqual({ kind: "accepted", response: ACCEPTED });
    await controller.clearAutomaticRetryAuthorization();
    await expect(controller.retry(context({ authorizationConfirmed: false }), callbacks))
      .resolves.toEqual({ kind: "ignored" });
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("does not carry automatic retry authorization to another path or hostname", async () => {
    const submit = vi.fn().mockResolvedValue(ACCEPTED);
    const controller = createPublicScanRequestController(submit);
    const callbacks = { isTargetCurrent: () => true, onStarted: vi.fn() };

    await controller.request(context({ authorizationConfirmed: false }), callbacks, {
      automaticallyAuthorized: true,
    });
    await expect(controller.retry(context({
      authorizationConfirmed: false,
      targetUrl: "https://example.com/pricing",
    }), callbacks)).resolves.toEqual({ kind: "ignored" });
    await expect(controller.retry(context({
      status: { ...STATUS, hostname: "other.example" },
      authorizationConfirmed: false,
    }), callbacks)).resolves.toEqual({ kind: "ignored" });
    expect(submit).toHaveBeenCalledOnce();
  });

  it("releases request admission after both success and failure", async () => {
    const submit = vi.fn()
      .mockRejectedValueOnce(new Error("private server detail"))
      .mockResolvedValueOnce(ACCEPTED);
    const controller = createPublicScanRequestController(submit);
    const callbacks = { isTargetCurrent: () => true, onStarted: vi.fn() };

    await expect(controller.request(context(), callbacks)).resolves.toEqual({ kind: "failed" });
    await expect(controller.request(context(), callbacks)).resolves.toEqual({ kind: "accepted", response: ACCEPTED });
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("discards either success or failure after the user navigates to another target", async () => {
    let isCurrent = true;
    const submit = vi.fn().mockResolvedValue(ACCEPTED);
    const controller = createPublicScanRequestController(submit);
    const pending = controller.request(context(), {
      isTargetCurrent: () => isCurrent,
      onStarted: vi.fn(),
    });
    isCurrent = false;
    await expect(pending).resolves.toEqual({ kind: "stale" });
  });

  it("does not expose the submission error when its target is no longer current", async () => {
    let isCurrent = true;
    const submit = vi.fn(async () => {
      isCurrent = false;
      throw new Error("private server detail");
    });
    const controller = createPublicScanRequestController(submit);

    await expect(controller.request(context(), {
      isTargetCurrent: () => isCurrent,
      onStarted: vi.fn(),
    })).resolves.toEqual({ kind: "stale" });
  });
});
