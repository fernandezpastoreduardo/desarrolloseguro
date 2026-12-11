import { normalizeHostname } from "@desarrolloseguro/core";
import type {
  PublicAuditCaptureBridgeSessionCommandV1,
  PublicAuditCaptureBridgeSnapshotV1,
} from "./public-audit-capture-bridge-protocol-v1.js";
import type {
  PublicAuditCaptureBridgeActionOutcomeV1,
  PublicAuditCaptureBridgeSessionV1,
  PublicAuditCaptureBridgeSnapshotInputV1,
} from "./public-audit-capture-bridge-server-v1.js";
import {
  parsePublicAuditCaptureRequestV1,
  type PublicAuditCaptureRequestV1,
} from "./public-audit-capture-executor-v1.js";
import {
  parsePublicAuditCaptureSessionAcceptV1,
  parsePublicAuditCaptureSessionRejectV1,
  parsePublicAuditCaptureSessionReloadAfterAcceptV1,
  parsePublicAuditCaptureSessionReloadAfterWithdrawalV1,
  parsePublicAuditCaptureSessionSnapshotV1,
  parsePublicAuditCaptureSessionWithdrawV1,
  type PublicAuditCaptureSessionSnapshotV1,
} from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";
import { parsePublicAuditConsentUiSessionWireV1 } from "./public-audit-consent-ui-wire-v1.js";
import {
  createPublicAuditCaptureSessionBranchResultV1,
  type PublicAuditCaptureObservedSnapshotV1,
  type PublicAuditCaptureSessionFactsIdentityV1,
  type PublicAuditCaptureSessionBranchResultV1,
} from "./public-audit-capture-session-facts-v1.js";
import type { PublicAuditCaptureBranchV1 } from "./public-audit-capture-deterministic-observations-contract-v1.js";
import type { PublicAuditCaptureProxyDnsFactsResponseV1 } from "./public-audit-capture-proxy-dns-control-protocol-v1.js";

export type PublicAuditCaptureBridgeSessionAdapterV1 = Omit<PublicAuditCaptureBridgeSessionV1, "finish"> & {
  finish(causeCode?: "capture_budget_exceeded"): Promise<PublicAuditCaptureSessionBranchResultV1>;
};

export type PublicAuditCaptureBridgeSessionDriverOpenerV1 = (
  hostname: string,
  targetUrl: string,
  signal: AbortSignal,
  branch: PublicAuditCaptureBranchV1,
  maxAttempts: number,
) => Promise<PublicAuditCaptureSessionDriverV1>;

type CaptureStep =
  | "initial"
  | "ready_before_consent"
  | "rejected"
  | "accepted"
  | "ready_accepted"
  | "accepted_reload"
  | "ready_withdrawal"
  | "withdrawn"
  | "ready_after_withdrawal"
  | "withdrawal_reload"
  | "done";

/**
 * Adapts the existing consent driver to the bridge without exposing its full navigation
 * snapshot. The bridge server validates the primary analysis/run/request/snapshot envelope;
 * this adapter remaps that already-validated command to the legacy snapshot identity held in RAM.
 */
export async function openPublicAuditCaptureBridgeSessionAdapterV1(
  hostnameInput: string,
  targetUrlInput: string,
  signal: AbortSignal,
  openDriver: PublicAuditCaptureBridgeSessionDriverOpenerV1,
  identity: PublicAuditCaptureSessionFactsIdentityV1,
  branch: PublicAuditCaptureBranchV1,
  maxAttempts = 300,
  now: () => number = Date.now,
): Promise<PublicAuditCaptureBridgeSessionAdapterV1> {
  if (signal.aborted) throw new Error("request_aborted");
  let hostname: string;
  try {
    hostname = normalizeHostname(hostnameInput);
    if (hostname !== hostnameInput) throw new Error("invalid_hostname");
  } catch {
    throw new Error("public_audit_capture_bridge_session_hostname_invalid");
  }
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 300) {
    throw new Error("public_audit_capture_bridge_session_state_invalid");
  }

  const parsedTarget = parsePublicAuditCaptureRequestV1({
    protocolVersion: 1,
    requestId: identity.requestId,
    hostname,
    targetUrl: targetUrlInput,
  });
  const openedDriver = await openDriver(hostname, parsedTarget.targetUrl, signal, branch, maxAttempts);
  if (signal.aborted) {
    await openedDriver.close().catch(() => undefined);
    throw new Error("request_aborted");
  }
  let driver: PublicAuditCaptureSessionDriverV1 | undefined = openedDriver;
  let request: PublicAuditCaptureRequestV1 | undefined;
  let step: CaptureStep = "initial";
  let currentSnapshot: PublicAuditCaptureSessionSnapshotV1 | undefined;
  const capturedSnapshots: PublicAuditCaptureObservedSnapshotV1[] = [];
  let pendingSnapshot: PublicAuditCaptureSessionSnapshotV1 | undefined;
  let lastBridgeRequestId: string | undefined;
  const bridgeSnapshotIds = new Set<string>();
  let closePromise: Promise<PublicAuditCaptureProxyDnsFactsResponseV1 | undefined> | undefined;
  let finishPromise: Promise<PublicAuditCaptureSessionBranchResultV1> | undefined;

  const assertActive = () => {
    if (signal.aborted) throw new Error("request_aborted");
    if (step === "done") throw new Error("public_audit_capture_bridge_session_closed");
  };

  const requireDriver = (): PublicAuditCaptureSessionDriverV1 => {
    if (!driver) return stateInvalid();
    return driver;
  };

  const captureSnapshot = async (_captureSignal: AbortSignal): Promise<PublicAuditCaptureBridgeSnapshotInputV1> => {
    assertActive();
    if (_captureSignal.aborted) throw new Error("request_aborted");
    let rawSnapshot: unknown = pendingSnapshot;
    pendingSnapshot = undefined;
    if (rawSnapshot === undefined) switch (step) {
      case "initial":
        rawSnapshot = await requireDriver().navigate();
        break;
      case "rejected":
        rawSnapshot = await requireDriver().rejectedSnapshot();
        break;
      case "accepted":
        rawSnapshot = await requireDriver().acceptedSnapshot();
        break;
      case "accepted_reload":
        rawSnapshot = await requireDriver().reloadAfterAccept();
        break;
      case "withdrawn":
        rawSnapshot = await requireDriver().withdrawnSnapshot();
        break;
      case "withdrawal_reload":
        rawSnapshot = await requireDriver().reloadAfterWithdrawal();
        break;
      default:
        throw new Error("public_audit_capture_bridge_session_state_invalid");
    }
    assertActive();
    if (!request) {
      if (!isRecord(rawSnapshot)) throw new Error("public_audit_capture_bridge_session_state_invalid");
      request = parsePublicAuditCaptureRequestV1({
        protocolVersion: 1,
        requestId: rawSnapshot.requestId,
        hostname,
        targetUrl: parsedTarget.targetUrl,
      });
    }
    const snapshot = parsePublicAuditCaptureSessionSnapshotV1(rawSnapshot, request);
    assertExpectedSnapshotPhase(step, snapshot);
    const consentUi = parsePublicAuditConsentUiSessionWireV1(snapshot.consentUi);
    if (snapshot.navigation.status !== "complete") {
      throw new Error(snapshot.navigation.causeCode ?? "capture_observation_incomplete");
    }
    if (consentUi.status !== "complete") {
      throw new Error(consentUi.causeCode ?? "capture_observation_incomplete");
    }
    if (consentUi.screenshotBase64 === null || consentUi.viewport === null) {
      throw new Error("capture_observation_incomplete");
    }

    const png = Buffer.from(consentUi.screenshotBase64, "base64");
    if (png.byteLength === 0 || png.toString("base64") !== consentUi.screenshotBase64) {
      throw new Error("capture_observation_incomplete");
    }
    currentSnapshot = snapshot;
    capturedSnapshots.push({ snapshot, observedAt: new Date(now()).toISOString() });
    step = stepAfterCapture(step);
    return {
      phase: snapshot.phase,
      turnId: snapshot.turnId,
      viewport: consentUi.viewport,
      nodes: consentUi.nodes,
      png,
    };
  };

  const apply = async (
    commandInput: PublicAuditCaptureBridgeSessionCommandV1,
    applySignal: AbortSignal,
  ): Promise<PublicAuditCaptureBridgeActionOutcomeV1> => {
    assertActive();
    if (applySignal.aborted) throw new Error("request_aborted");
    const snapshot = currentSnapshot;
    if (!snapshot) throw new Error("public_audit_capture_bridge_session_state_invalid");
    const currentRequestId = commandInput.requestId;
    const currentBridgeSnapshotId = commandInput.snapshotId;
    if (!UUID.test(currentRequestId) || !UUID.test(currentBridgeSnapshotId) ||
        lastBridgeRequestId !== undefined && lastBridgeRequestId !== currentRequestId ||
        bridgeSnapshotIds.has(currentBridgeSnapshotId) || commandInput.turnId !== snapshot.turnId ||
        commandInput.phase !== snapshot.phase) {
      throw new Error("public_audit_capture_bridge_session_correlation_invalid");
    }

    // The bridge server has already matched its snapshotId. Rebuild the legacy envelope from
    // the retained driver snapshot so legacy parsers validate the exact capture held in RAM.
    const legacyEnvelope = {
      ...commandInput,
      requestId: requireRequest(request).requestId,
      turnId: snapshot.turnId,
      snapshotId: snapshot.snapshotId,
      phase: snapshot.phase,
    };
    const currentIdentity = {
      requestId: snapshot.requestId,
      turnId: snapshot.turnId,
      snapshotId: snapshot.snapshotId,
      phase: snapshot.phase,
    };
    const capture = parsePublicAuditConsentUiSessionWireV1(snapshot.consentUi);
    const activeDriver = requireDriver();
    let outcome: PublicAuditCaptureBridgeActionOutcomeV1;

    switch (commandInput.kind) {
      case "reject": {
        if (step !== "ready_before_consent") return stateInvalid();
        const command = parsePublicAuditCaptureSessionRejectV1(legacyEnvelope, currentIdentity);
        const result = await activeDriver.reject(command.selection, capture);
        assertApplyActive(applySignal);
        outcome = { status: result.status, causeCode: result.causeCode };
        if (result.status === "applied") {
          await activeDriver.setRejectedPhase();
          step = "rejected";
        }
        break;
      }
      case "accept": {
        if (step !== "ready_before_consent") return stateInvalid();
        const command = parsePublicAuditCaptureSessionAcceptV1(legacyEnvelope, currentIdentity);
        const result = await activeDriver.accept(command.selection, capture);
        assertApplyActive(applySignal);
        outcome = { status: result.status, causeCode: result.causeCode };
        if (result.status === "applied") {
          await activeDriver.setAcceptedPhase();
          step = "accepted";
        }
        break;
      }
      case "reload_after_accept": {
        if (step !== "ready_accepted") return stateInvalid();
        parsePublicAuditCaptureSessionReloadAfterAcceptV1(legacyEnvelope, currentIdentity);
        const reloaded = parsePublicAuditCaptureSessionSnapshotV1(await activeDriver.reloadAfterAccept(), request);
        assertApplyActive(applySignal);
        assertExpectedSnapshotPhase("accepted_reload", reloaded);
        pendingSnapshot = reloaded;
        step = "accepted_reload";
        outcome = { status: "applied", causeCode: null };
        break;
      }
      case "withdraw": {
        if (step !== "ready_withdrawal") return stateInvalid();
        const command = parsePublicAuditCaptureSessionWithdrawV1(legacyEnvelope, currentIdentity);
        const result = await activeDriver.withdraw(command.selection, capture);
        assertApplyActive(applySignal);
        outcome = { status: result.status, causeCode: result.causeCode };
        if (result.status === "applied") {
          await activeDriver.setWithdrawnPhase();
          step = "withdrawn";
        }
        break;
      }
      case "reload_after_withdrawal": {
        if (step !== "ready_after_withdrawal") return stateInvalid();
        parsePublicAuditCaptureSessionReloadAfterWithdrawalV1(legacyEnvelope, currentIdentity);
        const reloaded = parsePublicAuditCaptureSessionSnapshotV1(await activeDriver.reloadAfterWithdrawal(), request);
        assertApplyActive(applySignal);
        assertExpectedSnapshotPhase("withdrawal_reload", reloaded);
        pendingSnapshot = reloaded;
        step = "withdrawal_reload";
        outcome = { status: "applied", causeCode: null };
        break;
      }
      default:
        return stateInvalid();
    }

    assertApplyActive(applySignal);
    lastBridgeRequestId = currentRequestId;
    bridgeSnapshotIds.add(currentBridgeSnapshotId);
    return outcome;
  };

  const session: PublicAuditCaptureBridgeSessionAdapterV1 = {
    captureSnapshot,
    apply,
    finish: async (causeCode?: "capture_budget_exceeded") => {
      if (finishPromise) return finishPromise;
      if (signal.aborted || closePromise || !driver) throw new Error("public_audit_capture_bridge_session_closed");
      const currentRequest = requireRequest(request);
      if (identity.requestId !== currentRequest.requestId || identity.hostname !== hostname) {
        throw new Error("public_audit_capture_session_facts_invalid");
      }
      const retainedSnapshots = [...capturedSnapshots];
      finishPromise = (async () => {
        let terminalCauseCode = causeCode;
        let dnsResponse: PublicAuditCaptureProxyDnsFactsResponseV1 | undefined;
        try {
          dnsResponse = await closeDriver(true);
        } catch (error) {
          if (error instanceof Error && error.message === "public_audit_capture_bridge_budget_exceeded") {
            terminalCauseCode = "capture_budget_exceeded";
          } else {
            throw error;
          }
        }
        if (signal.aborted) throw new Error("request_aborted");
        return createPublicAuditCaptureSessionBranchResultV1(identity, branch, retainedSnapshots, terminalCauseCode, dnsResponse);
      })();
      await finishPromise;
      return finishPromise;
    },
    close: async () => {
      await closeDriver();
    },
  };

  function closeDriver(readDnsFacts = false): Promise<PublicAuditCaptureProxyDnsFactsResponseV1 | undefined> {
    step = "done";
    closePromise ??= (async () => {
      const driverToClose = driver;
      try {
        if (readDnsFacts && driverToClose?.closeAndReadDnsFacts) {
          return await driverToClose.closeAndReadDnsFacts();
        }
        await driverToClose?.close();
        return undefined;
      } finally {
        currentSnapshot = undefined;
        pendingSnapshot = undefined;
        request = undefined;
        lastBridgeRequestId = undefined;
        bridgeSnapshotIds.clear();
        capturedSnapshots.length = 0;
        driver = undefined;
      }
    })();
    return closePromise;
  }
  signal.addEventListener("abort", () => { void session.close().catch(() => undefined); }, { once: true });
  return session;
}

function assertExpectedSnapshotPhase(step: CaptureStep, snapshot: PublicAuditCaptureSessionSnapshotV1): void {
  const expected: Partial<Record<CaptureStep, { phase: PublicAuditCaptureBridgeSnapshotV1["phase"]; turnId: number }>> = {
    initial: { phase: "before_consent", turnId: 1 },
    rejected: { phase: "rejected", turnId: 2 },
    accepted: { phase: "accepted", turnId: 2 },
    accepted_reload: { phase: "accepted", turnId: 3 },
    withdrawn: { phase: "after_withdrawal", turnId: 4 },
    withdrawal_reload: { phase: "after_withdrawal_reload", turnId: 5 },
  };
  const match = expected[step];
  if (!match || snapshot.phase !== match.phase || snapshot.turnId !== match.turnId) {
    throw new Error("public_audit_capture_bridge_session_state_invalid");
  }
}

function stepAfterCapture(step: CaptureStep): CaptureStep {
  switch (step) {
    case "initial": return "ready_before_consent";
    case "rejected": return "done";
    case "accepted": return "ready_accepted";
    case "accepted_reload": return "ready_withdrawal";
    case "withdrawn": return "ready_after_withdrawal";
    case "withdrawal_reload": return "done";
    default: return stateInvalid();
  }
}

function assertApplyActive(signal: AbortSignal): void {
  if (signal.aborted) throw new Error("request_aborted");
}

function stateInvalid(): never {
  throw new Error("public_audit_capture_bridge_session_state_invalid");
}

function requireRequest(value: PublicAuditCaptureRequestV1 | undefined): PublicAuditCaptureRequestV1 {
  if (!value) return stateInvalid();
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
