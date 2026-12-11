import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aggregatePublicAuditCaptureSessionBranchResultsV1,
  createPublicAuditCaptureSessionBranchResultV1,
} from "./public-audit-capture-session-facts-v1.js";
import { PublicAuditCaptureRendezvousRegistryV1 } from "./public-audit-capture-rendezvous-registry-v1.js";
import { createPublicAuditCaptureOnlyResultRendezvousV1 } from "./public-audit-capture-only-result-rendezvous-v1.js";

const ANALYSIS_ID = "123e4567-e89b-42d3-a456-426614174030";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174031";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174032";

const registries: PublicAuditCaptureRendezvousRegistryV1[] = [];

afterEach(async () => {
  await Promise.all(registries.splice(0).map((registry) => registry.abort(ANALYSIS_ID, REQUEST_ID)));
});

describe("public audit capture-only result rendezvous v1", () => {
  it("reserves and marks the exact request, then delivers one validated aggregate", async () => {
    const registry = createRegistry();
    const registration = vi.spyOn(registry, "register");
    const signal = new AbortController().signal;
    const rendezvous = createPublicAuditCaptureOnlyResultRendezvousV1({
      request: request(),
      signal,
      rendezvousRegistry: registry,
    });
    const bridge = registry.acceptBridge(ANALYSIS_ID, "example.org");
    const pending = rendezvous.session.waitForResult(signal);
    const result = captureResult();

    expect(registration).toHaveBeenCalledOnce();
    expect(registration.mock.results[0]?.value?.getContext()).toMatchObject({
      analysisId: ANALYSIS_ID,
      hostname: "example.org",
      genericRequestId: REQUEST_ID,
      genericRequestComplete: true,
    });
    const resolveCapture = rendezvous.resolveCaptureResult(result);
    const closeSession = rendezvous.session.close();
    await Promise.all([resolveCapture, closeSession]);

    await expect(pending).resolves.toEqual(result);
    expect(bridge?.signal.aborted).toBe(false);
  });

  it("rejects a second aggregate without aborting an already delivered result", async () => {
    const registry = createRegistry();
    const signal = new AbortController().signal;
    const rendezvous = createPublicAuditCaptureOnlyResultRendezvousV1({
      request: request(),
      signal,
      rendezvousRegistry: registry,
    });
    const bridge = registry.acceptBridge(ANALYSIS_ID, "example.org");
    await rendezvous.resolveCaptureResult(captureResult());

    await expect(rendezvous.resolveCaptureResult(captureResult()))
      .rejects.toThrow("public_audit_capture_result_rendezvous_duplicate");
    await rendezvous.session.close();
    expect(bridge?.signal.aborted).toBe(false);
  });

  it("rejects a crossed aggregate and aborts its bridge rendezvous", async () => {
    const registry = createRegistry();
    const signal = new AbortController().signal;
    const rendezvous = createPublicAuditCaptureOnlyResultRendezvousV1({
      request: request(),
      signal,
      rendezvousRegistry: registry,
    });
    const bridge = registry.acceptBridge(ANALYSIS_ID, "example.org");
    const pending = rendezvous.session.waitForResult(signal);
    const crossed = { ...captureResult(), requestId: "123e4567-e89b-42d3-a456-426614174099" };

    await expect(rendezvous.resolveCaptureResult(crossed))
      .rejects.toThrow("public_audit_capture_result_rendezvous_crossed");
    await expect(pending).rejects.toThrow("public_audit_capture_result_rendezvous_crossed");
    expect(bridge?.signal.aborted).toBe(true);
  });

  it("rejects a result delivered after close as tardy", async () => {
    const registry = createRegistry();
    const signal = new AbortController().signal;
    const rendezvous = createPublicAuditCaptureOnlyResultRendezvousV1({
      request: request(),
      signal,
      rendezvousRegistry: registry,
    });
    const bridge = registry.acceptBridge(ANALYSIS_ID, "example.org");

    await rendezvous.session.close();
    await expect(rendezvous.resolveCaptureResult(captureResult()))
      .rejects.toThrow("public_audit_capture_result_rendezvous_late");
    expect(bridge?.signal.aborted).toBe(true);
  });

  it("aborts the rendezvous when the request is cancelled", async () => {
    const registry = createRegistry();
    const controller = new AbortController();
    const rendezvous = createPublicAuditCaptureOnlyResultRendezvousV1({
      request: request(),
      signal: controller.signal,
      rendezvousRegistry: registry,
    });
    const bridge = registry.acceptBridge(ANALYSIS_ID, "example.org");
    const pending = rendezvous.session.waitForResult(controller.signal);

    controller.abort();

    await expect(pending).rejects.toThrow("public_audit_capture_result_rendezvous_cancelled");
    await rendezvous.session.close();
    expect(bridge?.signal.aborted).toBe(true);
  });

  it("rejects a callback arriving at or after the request deadline", async () => {
    const registry = createRegistry();
    const signal = new AbortController().signal;
    let now = Date.now();
    const rendezvous = createPublicAuditCaptureOnlyResultRendezvousV1({
      request: request(now + 60_000),
      signal,
      rendezvousRegistry: registry,
      now: () => now,
    });
    const bridge = registry.acceptBridge(ANALYSIS_ID, "example.org");
    now += 60_000;

    await expect(rendezvous.resolveCaptureResult(captureResult()))
      .rejects.toThrow("public_audit_capture_result_rendezvous_late");
    expect(bridge?.signal.aborted).toBe(true);
  });
});

function createRegistry(): PublicAuditCaptureRendezvousRegistryV1 {
  const registry = new PublicAuditCaptureRendezvousRegistryV1();
  registries.push(registry);
  return registry;
}

function request(deadlineAt = Date.now() + 60_000) {
  return {
    protocolVersion: 1,
    kind: "public_audit_capture",
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    requestedHostname: "example.org",
    targetUrl: "https://example.org/",
    deadlineAt,
  };
}

function captureResult() {
  const identity = { analysisId: ANALYSIS_ID, runId: RUN_ID, requestId: REQUEST_ID, hostname: "example.org" };
  return aggregatePublicAuditCaptureSessionBranchResultsV1([
    createPublicAuditCaptureSessionBranchResultV1(identity, "reject", []),
    createPublicAuditCaptureSessionBranchResultV1(identity, "accept_withdraw", []),
  ]);
}
