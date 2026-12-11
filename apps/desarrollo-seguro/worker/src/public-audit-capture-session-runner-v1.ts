import type { PublicAuditCaptureRequestV1 } from "./public-audit-capture-executor-v1.js";
import {
  parsePublicAuditCaptureSessionCloseV1,
  parsePublicAuditCaptureSessionAcceptV1,
  parsePublicAuditCaptureSessionReloadAfterAcceptV1,
  parsePublicAuditCaptureSessionWithdrawV1,
  parsePublicAuditCaptureSessionWithdrawalResultV1,
  parsePublicAuditCaptureSessionReloadAfterWithdrawalV1,
  parsePublicAuditCaptureSessionRejectV1,
  parsePublicAuditCaptureSessionSnapshotV1,
  parsePublicAuditCaptureSessionStartV1,
  type PublicAuditCaptureSessionRejectionSelectionV1,
  type PublicAuditCaptureSessionAcceptanceSelectionV1,
  type PublicAuditCaptureSessionWithdrawalSelectionV1,
  type PublicAuditCaptureSessionSnapshotV1,
} from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditConsentRejectionActionResultV1 } from "./public-audit-consent-rejection-action-v1.js";
import type { PublicAuditConsentAcceptanceActionResultV1 } from "./public-audit-consent-acceptance-action-v1.js";
import type { PublicAuditConsentWithdrawalActionResultV1 } from "./public-audit-consent-withdrawal-action-v1.js";
import type { PublicAuditConsentUiSessionWireV1 } from "./public-audit-consent-ui-wire-v1.js";
import type { PublicAuditCaptureProxyDnsFactsResponseV1 } from "./public-audit-capture-proxy-dns-control-protocol-v1.js";

const MAX_START_LINE_BYTES = 4 * 1024;

export type PublicAuditCaptureSessionDriverV1 = {
  navigate(): Promise<PublicAuditCaptureSessionSnapshotV1>;
  reject(
    selection: PublicAuditCaptureSessionRejectionSelectionV1,
    currentCapture: PublicAuditConsentUiSessionWireV1,
  ): Promise<PublicAuditConsentRejectionActionResultV1>;
  accept(
    selection: PublicAuditCaptureSessionAcceptanceSelectionV1,
    currentCapture: PublicAuditConsentUiSessionWireV1,
  ): Promise<PublicAuditConsentAcceptanceActionResultV1>;
  setRejectedPhase(): Promise<void>;
  rejectedSnapshot(): Promise<PublicAuditCaptureSessionSnapshotV1>;
  setAcceptedPhase(): Promise<void>;
  acceptedSnapshot(): Promise<PublicAuditCaptureSessionSnapshotV1>;
  reloadAfterAccept(): Promise<PublicAuditCaptureSessionSnapshotV1>;
  withdraw(selection: PublicAuditCaptureSessionWithdrawalSelectionV1, currentCapture: PublicAuditConsentUiSessionWireV1): Promise<PublicAuditConsentWithdrawalActionResultV1>;
  setWithdrawnPhase(): Promise<void>;
  withdrawnSnapshot(): Promise<PublicAuditCaptureSessionSnapshotV1>;
  reloadAfterWithdrawal(): Promise<PublicAuditCaptureSessionSnapshotV1>;
  closeAndReadDnsFacts?(): Promise<PublicAuditCaptureProxyDnsFactsResponseV1 | undefined>;
  close(): Promise<void>;
};

export type PublicAuditCaptureSessionRunnerResultV1 =
  | { status: "closed" }
  | { status: "rejected"; causeCode: null }
  | { status: "accepted"; causeCode: null }
  | { status: "accepted_reloaded"; causeCode: null }
  | { status: "withdrawal_applied"; causeCode: null }
  | { status: "withdrawal_reloaded"; causeCode: null }
  | { status: "withdrawal_reload_uncertain"; causeCode: string }
  | { status: "withdrawal_not_applied"; causeCode: string }
  | { status: "withdrawal_uncertain"; causeCode: string }
  | { status: "not_applied"; causeCode: string }
  | { status: "uncertain"; causeCode: string };

/** Orchestrates the browser protocol; the host supplies the isolated browser driver and transport. */
export async function runPublicAuditCaptureSessionProtocolV1(options: {
  startLine: string;
  receiveLine: () => Promise<string>;
  sendLine: (line: string) => Promise<void>;
  openDriver: (request: PublicAuditCaptureRequestV1, signal: AbortSignal) => Promise<PublicAuditCaptureSessionDriverV1>;
  signal: AbortSignal;
}): Promise<PublicAuditCaptureSessionRunnerResultV1> {
  if (options.signal.aborted) throw new Error("request_aborted");
  if (Buffer.byteLength(options.startLine, "utf8") > MAX_START_LINE_BYTES) {
    throw new Error("public_audit_capture_request_too_large");
  }
  let startInput: unknown;
  try { startInput = JSON.parse(options.startLine) as unknown; } catch { invalid(); }
  const request = parsePublicAuditCaptureSessionStartV1(startInput);
  const driver = await options.openDriver(request, options.signal);
  let result: PublicAuditCaptureSessionRunnerResultV1 | undefined;
  let operationFailure: unknown;
  try {
    result = await runSessionTurns(options, request, driver);
  } catch (error) {
    operationFailure = error;
  }
  let cleanupFailure: unknown;
  try { await driver.close(); } catch (error) { cleanupFailure = error; }
  if (cleanupFailure) throw new Error("public_audit_capture_session_cleanup_failed", { cause: cleanupFailure });
  if (operationFailure) throw operationFailure;
  if (!result) invalid();
  return result;
}

async function runSessionTurns(
  options: {
    receiveLine: () => Promise<string>;
    sendLine: (line: string) => Promise<void>;
    signal: AbortSignal;
  },
  request: PublicAuditCaptureRequestV1,
  driver: PublicAuditCaptureSessionDriverV1,
): Promise<PublicAuditCaptureSessionRunnerResultV1> {
  const baseline = parsePublicAuditCaptureSessionSnapshotV1(await driver.navigate(), request);
  if (baseline.phase !== "before_consent") invalid();
  await options.sendLine(JSON.stringify(baseline));
  if (options.signal.aborted) throw new Error("request_aborted");

  const commandInput = parseCommandJson(await options.receiveLine());
  if (isRecord(commandInput) && commandInput.kind === "close") {
    parsePublicAuditCaptureSessionCloseV1(commandInput, { requestId: request.requestId, turnId: 2 });
    return { status: "closed" };
  }

  const commandIdentity = {
    requestId: baseline.requestId,
    turnId: baseline.turnId,
    snapshotId: baseline.snapshotId,
    phase: baseline.phase,
  };
  const command = isRecord(commandInput) && commandInput.kind === "accept"
    ? parsePublicAuditCaptureSessionAcceptV1(commandInput, commandIdentity)
    : parsePublicAuditCaptureSessionRejectV1(commandInput, commandIdentity);
  if (baseline.navigation.status !== "complete" || baseline.consentUi.status !== "complete") {
    const unavailable = {
      status: "not_applied",
      phase: "before_consent",
      causeCode: "consent_capture_unavailable",
    } as const;
    await options.sendLine(JSON.stringify(resultEnvelope(request, unavailable)));
    return { status: "not_applied", causeCode: unavailable.causeCode };
  }
  if (options.signal.aborted) throw new Error("request_aborted");
  const action = command.kind === "accept"
    ? await driver.accept(command.selection, baseline.consentUi)
    : await driver.reject(command.selection, baseline.consentUi);
  if (options.signal.aborted) throw new Error("request_aborted");
  if (action.status !== "applied") {
    await options.sendLine(JSON.stringify(resultEnvelope(request, action)));
    return { status: action.status, causeCode: action.causeCode };
  }

  const isAcceptance = command.kind === "accept";
  if (isAcceptance) await driver.setAcceptedPhase();
  else await driver.setRejectedPhase();
  const after = parsePublicAuditCaptureSessionSnapshotV1(
    await (isAcceptance ? driver.acceptedSnapshot() : driver.rejectedSnapshot()),
    request,
  );
  const expectedPhase = isAcceptance ? "accepted" : "rejected";
  if (after.phase !== expectedPhase || after.turnId !== command.turnId + 1) invalid();
  await options.sendLine(JSON.stringify(resultEnvelope(request, action, after)));
  if (command.kind !== "accept") return { status: "rejected", causeCode: null };

  const followupInput = parseCommandJson(await options.receiveLine());
  if (isRecord(followupInput) && followupInput.kind === "close") {
    parsePublicAuditCaptureSessionCloseV1(followupInput, { requestId: request.requestId, turnId: 3 });
    return { status: "accepted", causeCode: null };
  }
  parsePublicAuditCaptureSessionReloadAfterAcceptV1(followupInput, {
    requestId: after.requestId,
    turnId: after.turnId,
    snapshotId: after.snapshotId,
    phase: "accepted",
  });
  if (options.signal.aborted) throw new Error("request_aborted");
  const reloaded = parsePublicAuditCaptureSessionSnapshotV1(await driver.reloadAfterAccept(), request);
  if (reloaded.phase !== "accepted" || reloaded.turnId !== 3) invalid();
  await options.sendLine(JSON.stringify(reloaded));
  if (reloaded.navigation.status !== "complete" || reloaded.consentUi.status !== "complete") {
    const closeInput = parseCommandJson(await options.receiveLine());
    parsePublicAuditCaptureSessionCloseV1(closeInput, { requestId: request.requestId, turnId: 4 });
    return {
      status: "uncertain",
      causeCode: reloaded.navigation.causeCode ?? reloaded.consentUi.causeCode ?? "capture_observation_incomplete",
    };
  }

  const withdrawalInput = parseCommandJson(await options.receiveLine());
  if (isRecord(withdrawalInput) && withdrawalInput.kind === "close") {
    parsePublicAuditCaptureSessionCloseV1(withdrawalInput, { requestId: request.requestId, turnId: 4 });
    return { status: "accepted_reloaded", causeCode: null };
  }
  const withdrawalCommand = parsePublicAuditCaptureSessionWithdrawV1(withdrawalInput, {
    requestId: reloaded.requestId,
    turnId: reloaded.turnId,
    snapshotId: reloaded.snapshotId,
    phase: "accepted",
  });
  const withdrawalAction = await driver.withdraw(withdrawalCommand.selection, reloaded.consentUi);
  if (options.signal.aborted) throw new Error("request_aborted");
  if (withdrawalAction.status !== "applied") {
    const withdrawalResult = withdrawalResultEnvelope(request, withdrawalAction);
    await options.sendLine(JSON.stringify(withdrawalResult));
    const closeInput = parseCommandJson(await options.receiveLine());
    parsePublicAuditCaptureSessionCloseV1(closeInput, { requestId: request.requestId, turnId: 5 });
    return withdrawalAction.status === "not_applied"
      ? { status: "withdrawal_not_applied", causeCode: withdrawalAction.causeCode }
      : { status: "withdrawal_uncertain", causeCode: withdrawalAction.causeCode };
  }
  await driver.setWithdrawnPhase();
  const afterWithdrawal = parsePublicAuditCaptureSessionSnapshotV1(await driver.withdrawnSnapshot(), request);
  if (afterWithdrawal.phase !== "after_withdrawal" || afterWithdrawal.turnId !== 4 ||
      afterWithdrawal.navigation.status !== "complete" || afterWithdrawal.consentUi.status !== "complete") {
    const causeCode = afterWithdrawal.navigation.causeCode ?? afterWithdrawal.consentUi.causeCode ?? "capture_observation_incomplete";
    await options.sendLine(JSON.stringify(withdrawalResultEnvelope(request, {
      status: "uncertain", causeCode,
    })));
    const closeInput = parseCommandJson(await options.receiveLine());
    parsePublicAuditCaptureSessionCloseV1(closeInput, { requestId: request.requestId, turnId: 5 });
    return { status: "withdrawal_uncertain", causeCode };
  }
  const withdrawalResult = withdrawalResultEnvelope(request, withdrawalAction, afterWithdrawal);
  await options.sendLine(JSON.stringify(withdrawalResult));
  const reloadInput = parseCommandJson(await options.receiveLine());
  if (isRecord(reloadInput) && reloadInput.kind === "close") {
    parsePublicAuditCaptureSessionCloseV1(reloadInput, { requestId: request.requestId, turnId: 5 });
    return { status: "withdrawal_applied", causeCode: null };
  }
  parsePublicAuditCaptureSessionReloadAfterWithdrawalV1(reloadInput, {
    requestId: afterWithdrawal.requestId,
    turnId: afterWithdrawal.turnId,
    snapshotId: afterWithdrawal.snapshotId,
    phase: "after_withdrawal",
  });
  const afterReload = parsePublicAuditCaptureSessionSnapshotV1(await driver.reloadAfterWithdrawal(), request);
  if (afterReload.phase !== "after_withdrawal_reload" || afterReload.turnId !== 5) invalid();
  await options.sendLine(JSON.stringify(afterReload));
  const closeInput = parseCommandJson(await options.receiveLine());
  parsePublicAuditCaptureSessionCloseV1(closeInput, { requestId: request.requestId, turnId: 6 });
  if (afterReload.navigation.status !== "complete" || afterReload.consentUi.status !== "complete") {
    return {
      status: "withdrawal_reload_uncertain",
      causeCode: afterReload.navigation.causeCode ?? afterReload.consentUi.causeCode ?? "capture_observation_incomplete",
    };
  }
  return { status: "withdrawal_reloaded", causeCode: null };
}

function resultEnvelope(
  request: PublicAuditCaptureRequestV1,
  action: PublicAuditConsentRejectionActionResultV1 | PublicAuditConsentAcceptanceActionResultV1,
  snapshot?: PublicAuditCaptureSessionSnapshotV1,
) {
  return {
    protocolVersion: 1,
    kind: "result",
    requestId: request.requestId,
    turnId: 2,
    status: action.status,
    phase: action.phase,
    causeCode: action.causeCode,
    snapshot: snapshot ?? null,
  };
}

function withdrawalResultEnvelope(
  request: PublicAuditCaptureRequestV1,
  action: { status: "applied" | "not_applied" | "uncertain"; causeCode: string | null },
  snapshot?: PublicAuditCaptureSessionSnapshotV1,
) {
  return parsePublicAuditCaptureSessionWithdrawalResultV1({
    protocolVersion: 1,
    kind: "result",
    requestId: request.requestId,
    turnId: 3,
    status: action.status,
    phase: "after_withdrawal",
    causeCode: action.status === "applied" ? null : action.causeCode,
    snapshot: snapshot ?? null,
  }, request);
}

function parseCommandJson(line: string): unknown {
  if (Buffer.byteLength(line, "utf8") > MAX_START_LINE_BYTES) {
    throw new Error("public_audit_capture_command_too_large");
  }
  try { return JSON.parse(line) as unknown; } catch { return invalid(); }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(): never {
  throw new Error("public_audit_capture_session_protocol_invalid");
}
