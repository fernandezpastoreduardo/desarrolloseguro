import { parsePublicAuditCaptureRequestV1, type PublicAuditCaptureRequestV1 } from "./public-audit-capture-executor-v1.js";
import type { PublicAuditCaptureDuplexProcessV1 } from "./public-audit-capture-duplex-process-v1.js";
import {
  parsePublicAuditCaptureSessionAcceptV1,
  parsePublicAuditCaptureSessionCloseV1,
  parsePublicAuditCaptureSessionReloadAfterAcceptV1,
  parsePublicAuditCaptureSessionReloadAfterWithdrawalV1,
  parsePublicAuditCaptureSessionRejectV1,
  parsePublicAuditCaptureSessionResultV1,
  parsePublicAuditCaptureSessionSnapshotV1,
  parsePublicAuditCaptureSessionWithdrawV1,
  parsePublicAuditCaptureSessionWithdrawalResultV1,
  parsePublicAuditCaptureSessionStartV1,
  type PublicAuditCaptureSessionSnapshotIdentityV1,
  type PublicAuditCaptureSessionSnapshotV1,
  type PublicAuditCaptureSessionResultV1,
  type PublicAuditCaptureSessionWithdrawalResultV1,
} from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";
import type { PublicAuditConsentRejectionActionResultV1 } from "./public-audit-consent-rejection-action-v1.js";
import type { PublicAuditConsentAcceptanceActionResultV1 } from "./public-audit-consent-acceptance-action-v1.js";
import type { PublicAuditConsentWithdrawalActionResultV1 } from "./public-audit-consent-withdrawal-action-v1.js";
import type { PublicAuditConsentUiSessionWireV1 } from "./public-audit-consent-ui-wire-v1.js";

const MAX_START_LINE_BYTES = 4 * 1024;

export type PublicAuditCaptureSessionDriverHostInputV1 = {
  request: PublicAuditCaptureRequestV1;
  duplex: PublicAuditCaptureDuplexProcessV1;
  signal: AbortSignal;
};

/** Adapts the existing session protocol to a bounded duplex child process. */
export async function openPublicAuditCaptureSessionDriverHostV1(
  input: PublicAuditCaptureSessionDriverHostInputV1,
): Promise<PublicAuditCaptureSessionDriverV1> {
  const request = parsePublicAuditCaptureRequestV1(input.request);
  const snapshots = new Map<string, PublicAuditCaptureSessionSnapshotV1>();
  let latestSnapshot: PublicAuditCaptureSessionSnapshotV1 | undefined;
  let actionResult: PublicAuditCaptureSessionResultV1 | undefined;
  let withdrawalResult: PublicAuditCaptureSessionWithdrawalResultV1 | undefined;
  let started = false;
  let closed = false;
  let expectedCloseTurn: number | null = null;
  let acceptedPhase = false;
  let rejectedPhase = false;
  let withdrawnPhase = false;
  let operationPending = false;
  let closePromise: Promise<void> | undefined;
  let terminatePromise: Promise<void> | undefined;

  const terminate = (): Promise<void> => {
    if (terminatePromise) return terminatePromise;
    terminatePromise = input.duplex.terminate().then(() => undefined, () => undefined);
    return terminatePromise;
  };
  const onAbort = () => { void terminate(); };
  input.signal.addEventListener("abort", onAbort, { once: true });
  if (input.signal.aborted) onAbort();

  const runOperation = async <T>(operation: () => Promise<T>): Promise<T> => {
    if (input.signal.aborted) throw new Error("request_aborted");
    if (closed || operationPending) {
      await terminate();
      throw new Error("public_audit_capture_session_state_invalid");
    }
    operationPending = true;
    try {
      return await operation();
    } catch (error) {
      await terminate();
      throw safeSessionError(error);
    } finally {
      operationPending = false;
    }
  };

  const send = async (value: unknown): Promise<void> => {
    if (input.signal.aborted) throw new Error("request_aborted");
    await input.duplex.sendLine(JSON.stringify(value));
  };
  const receive = async (): Promise<unknown> => {
    if (input.signal.aborted) throw new Error("request_aborted");
    const line = await input.duplex.receiveLine();
    if (Buffer.byteLength(line, "utf8") > 1024 * 1024) invalid();
    try {
      return JSON.parse(line) as unknown;
    } catch {
      return invalid();
    }
  };
  const readSnapshot = async (): Promise<PublicAuditCaptureSessionSnapshotV1> => {
    const snapshot = parsePublicAuditCaptureSessionSnapshotV1(await receive(), request);
    retainSnapshot(snapshot);
    return snapshot;
  };
  const retainSnapshot = (snapshot: PublicAuditCaptureSessionSnapshotV1): void => {
    if (snapshots.has(snapshot.snapshotId)) invalid();
    snapshots.set(snapshot.snapshotId, snapshot);
    latestSnapshot = snapshot;
  };
  const currentIdentity = (expectedPhase: PublicAuditCaptureSessionSnapshotV1["phase"]): PublicAuditCaptureSessionSnapshotIdentityV1 => {
    const snapshot = latestSnapshot;
    if (!snapshot || snapshot.phase !== expectedPhase || snapshots.get(snapshot.snapshotId) !== snapshot) invalidState();
    return {
      requestId: snapshot.requestId,
      turnId: snapshot.turnId,
      snapshotId: snapshot.snapshotId,
      phase: snapshot.phase === "before_consent" || snapshot.phase === "accepted" || snapshot.phase === "after_withdrawal"
        ? snapshot.phase
        : invalidState(),
    };
  };
  const assertCurrentCapture = (capture: PublicAuditConsentUiSessionWireV1, phase: string): void => {
    if (!latestSnapshot || latestSnapshot.phase !== phase || JSON.stringify(capture) !== JSON.stringify(latestSnapshot.consentUi)) {
      invalidState();
    }
  };

  const driver: PublicAuditCaptureSessionDriverV1 = {
    navigate: () => runOperation(async () => {
      if (started) invalidState();
      started = true;
      const start = parsePublicAuditCaptureSessionStartV1({ protocolVersion: 1, kind: "start", request });
      const startLine = JSON.stringify({ protocolVersion: 1, kind: "start", request: start });
      if (Buffer.byteLength(startLine, "utf8") > MAX_START_LINE_BYTES) {
        throw new Error("public_audit_capture_request_too_large");
      }
      await send(JSON.parse(startLine) as unknown);
      const snapshot = await readSnapshot();
      if (snapshot.phase !== "before_consent" || snapshot.turnId !== 1) invalid();
      expectedCloseTurn = 2;
      return snapshot;
    }),

    reject: (selection, currentCapture) => runOperation(async () => {
      assertCurrentCapture(currentCapture, "before_consent");
      if (actionResult) invalidState();
      const current = currentIdentity("before_consent");
      const command = parsePublicAuditCaptureSessionRejectV1({
        protocolVersion: 1, kind: "reject", ...current, selection,
      }, current);
      await send(command);
      actionResult = parsePublicAuditCaptureSessionResultV1(await receive(), request);
      if (actionResult.status === "applied" && actionResult.phase === "rejected" && actionResult.snapshot) {
        retainSnapshot(actionResult.snapshot);
      }
      expectedCloseTurn = null;
      return rejectionAction(actionResult);
    }),

    accept: (selection, currentCapture) => runOperation(async () => {
      assertCurrentCapture(currentCapture, "before_consent");
      if (actionResult) invalidState();
      const current = currentIdentity("before_consent");
      const command = parsePublicAuditCaptureSessionAcceptV1({
        protocolVersion: 1, kind: "accept", ...current, selection,
      }, current);
      await send(command);
      actionResult = parsePublicAuditCaptureSessionResultV1(await receive(), request);
      if (actionResult.status === "applied" && actionResult.phase === "accepted" && actionResult.snapshot) {
        retainSnapshot(actionResult.snapshot);
        expectedCloseTurn = 3;
      } else {
        expectedCloseTurn = null;
      }
      return acceptanceAction(actionResult);
    }),

    setRejectedPhase: async () => {
      if (rejectedPhase || acceptedPhase || !actionResult || actionResult.phase !== "rejected") invalidState();
      rejectedPhase = true;
    },

    rejectedSnapshot: async () => {
      if (!rejectedPhase || actionResult?.snapshot?.phase !== "rejected") invalidState();
      return actionResult.snapshot;
    },

    setAcceptedPhase: async () => {
      if (acceptedPhase || rejectedPhase || !actionResult || actionResult.phase !== "accepted") invalidState();
      acceptedPhase = true;
    },

    acceptedSnapshot: async () => {
      if (!acceptedPhase || actionResult?.snapshot?.phase !== "accepted") invalidState();
      return actionResult.snapshot;
    },

    reloadAfterAccept: () => runOperation(async () => {
      if (!acceptedPhase || latestSnapshot?.phase !== "accepted" || latestSnapshot.turnId !== 2) invalidState();
      const current = currentIdentity("accepted");
      const command = parsePublicAuditCaptureSessionReloadAfterAcceptV1({
        protocolVersion: 1, kind: "reload_after_accept", ...current,
      }, current);
      await send(command);
      const snapshot = await readSnapshot();
      if (snapshot.phase !== "accepted" || snapshot.turnId !== 3) invalid();
      expectedCloseTurn = 4;
      return snapshot;
    }),

    withdraw: (selection, currentCapture) => runOperation(async () => {
      assertCurrentCapture(currentCapture, "accepted");
      if (!acceptedPhase || withdrawnPhase || latestSnapshot?.turnId !== 3) invalidState();
      const current = currentIdentity("accepted");
      const command = parsePublicAuditCaptureSessionWithdrawV1({
        protocolVersion: 1,
        kind: "withdraw",
        requestId: current.requestId,
        turnId: 3,
        snapshotId: current.snapshotId,
        phase: "accepted",
        selection,
      }, current);
      await send(command);
      withdrawalResult = parsePublicAuditCaptureSessionWithdrawalResultV1(await receive(), request);
      if (withdrawalResult.status === "applied" && withdrawalResult.snapshot) retainSnapshot(withdrawalResult.snapshot);
      expectedCloseTurn = 5;
      return withdrawalAction(withdrawalResult);
    }),

    setWithdrawnPhase: async () => {
      if (!acceptedPhase || withdrawnPhase || withdrawalResult?.status !== "applied") invalidState();
      withdrawnPhase = true;
    },

    withdrawnSnapshot: async () => {
      if (!withdrawnPhase || withdrawalResult?.snapshot?.phase !== "after_withdrawal") invalidState();
      return withdrawalResult.snapshot;
    },

    reloadAfterWithdrawal: () => runOperation(async () => {
      if (!withdrawnPhase || latestSnapshot?.phase !== "after_withdrawal" || latestSnapshot.turnId !== 4) invalidState();
      const current = currentIdentity("after_withdrawal");
      const command = parsePublicAuditCaptureSessionReloadAfterWithdrawalV1({
        protocolVersion: 1, kind: "reload_after_withdrawal", ...current,
      }, current);
      await send(command);
      const snapshot = await readSnapshot();
      if (snapshot.phase !== "after_withdrawal_reload" || snapshot.turnId !== 5) invalid();
      expectedCloseTurn = 6;
      return snapshot;
    }),

    close: () => {
      if (closePromise) return closePromise;
      closed = true;
      closePromise = (async () => {
        input.signal.removeEventListener("abort", onAbort);
        try {
          if (input.signal.aborted) {
            await terminate();
            return;
          }
          if (terminatePromise) {
            await terminatePromise;
            return;
          }
          if (operationPending) {
            await terminate();
            return;
          }
          if (!started) {
            await terminate();
            return;
          }
          if (expectedCloseTurn !== null) {
            const command = parsePublicAuditCaptureSessionCloseV1({
              protocolVersion: 1,
              kind: "close",
              requestId: request.requestId,
              turnId: expectedCloseTurn,
            }, { requestId: request.requestId, turnId: expectedCloseTurn });
            await input.duplex.sendLine(JSON.stringify(command));
            expectedCloseTurn = null;
          }
          await input.duplex.close();
        } catch (error) {
          await terminate();
          throw safeSessionError(error);
        }
      })();
      return closePromise;
    },
  };

  return driver;
}

function rejectionAction(result: PublicAuditCaptureSessionResultV1): PublicAuditConsentRejectionActionResultV1 {
  if (result.phase === "rejected" && result.status === "applied") {
    return { status: "applied", phase: "rejected", causeCode: null };
  }
  if (result.phase !== "before_consent" || result.snapshot !== null || result.status === "applied" || result.causeCode === null) invalid();
  if (result.status === "uncertain") {
    return { status: "uncertain", phase: "before_consent", causeCode: "consent_action_outcome_uncertain" };
  }
  return {
    status: "not_applied",
    phase: "before_consent",
    causeCode: result.causeCode as Extract<PublicAuditConsentRejectionActionResultV1, { status: "not_applied" }>["causeCode"],
  };
}

function acceptanceAction(result: PublicAuditCaptureSessionResultV1): PublicAuditConsentAcceptanceActionResultV1 {
  if (result.phase === "accepted" && result.status === "applied") {
    return { status: "applied", phase: "accepted", causeCode: null };
  }
  if (result.phase !== "before_consent" || result.snapshot !== null || result.status === "applied" || result.causeCode === null) invalid();
  if (result.status === "uncertain") {
    return { status: "uncertain", phase: "before_consent", causeCode: "consent_action_outcome_uncertain" };
  }
  return {
    status: "not_applied",
    phase: "before_consent",
    causeCode: result.causeCode as Extract<PublicAuditConsentAcceptanceActionResultV1, { status: "not_applied" }>["causeCode"],
  };
}

function withdrawalAction(result: PublicAuditCaptureSessionWithdrawalResultV1): PublicAuditConsentWithdrawalActionResultV1 {
  if (result.status === "applied") return { status: "applied", causeCode: null };
  if (result.causeCode === null) invalid();
  if (result.status === "uncertain") {
    return { status: "uncertain", causeCode: "consent_action_outcome_uncertain" };
  }
  return {
    status: "not_applied",
    causeCode: result.causeCode as Extract<PublicAuditConsentWithdrawalActionResultV1, { status: "not_applied" }>["causeCode"],
  };
}

function safeSessionError(error: unknown): Error {
  if (error instanceof Error && [
    "request_aborted",
    "public_audit_capture_request_too_large",
    "public_audit_capture_request_invalid",
    "public_audit_capture_session_command_invalid",
    "public_audit_capture_session_event_invalid",
    "public_audit_capture_session_state_invalid",
    "public_audit_capture_duplex_input_invalid",
    "public_audit_capture_duplex_input_too_large",
    "public_audit_capture_duplex_write_in_progress",
    "public_audit_capture_duplex_timeout",
    "public_audit_capture_duplex_child_failed",
    "public_audit_capture_duplex_child_closed",
    "public_audit_capture_duplex_output_too_large",
    "public_audit_capture_duplex_frame_too_large",
    "public_audit_capture_duplex_frame_count_exceeded",
    "public_audit_capture_duplex_framing_invalid",
    "public_audit_capture_duplex_unread_frames",
  ].includes(error.message)) return error;
  return new Error("public_audit_capture_session_event_invalid");
}

function invalid(): never {
  throw new Error("public_audit_capture_session_event_invalid");
}

function invalidState(): never {
  throw new Error("public_audit_capture_session_state_invalid");
}
