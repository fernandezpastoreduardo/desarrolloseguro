import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import {
  parsePublicAuditCaptureSessionCloseV1,
  parsePublicAuditCaptureSessionAcceptV1,
  parsePublicAuditCaptureSessionRejectV1,
  parsePublicAuditCaptureSessionResultV1,
  parsePublicAuditCaptureSessionReloadAfterAcceptV1,
  parsePublicAuditCaptureSessionSnapshotV1,
  parsePublicAuditCaptureSessionWithdrawV1,
  parsePublicAuditCaptureSessionWithdrawalResultV1,
  parsePublicAuditCaptureSessionReloadAfterWithdrawalV1,
  type PublicAuditCaptureSessionRejectionSelectionV1,
  type PublicAuditCaptureSessionAcceptanceSelectionV1,
  type PublicAuditCaptureSessionWithdrawalSelectionV1,
  type PublicAuditCaptureSessionResultV1,
  type PublicAuditCaptureSessionWithdrawalResultV1,
} from "./public-audit-capture-session-protocol-v1.js";
import { parsePublicAuditCaptureRequestV1 } from "./public-audit-capture-executor-v1.js";
import {
  openPublicAuditCaptureDuplexProcessV1,
  type PublicAuditCaptureDuplexProcessOptionsV1,
  type PublicAuditCaptureDuplexProcessV1,
} from "./public-audit-capture-duplex-process-v1.js";
import { publicAuditCaptureSessionContainerArgumentsV1 } from "./public-audit-capture-container-arguments-v1.js";
import { removeContainer, removeNetwork } from "./runtime-resource-cleanup.js";
import { waitForPrivacyProxy } from "./runtime-egress-lifecycle.js";
import type { RuntimeDiagnosticWriter } from "./runtime-diagnostics.js";
import type {
  PublicAuditCaptureRuntimeConfigurationV1,
  PublicAuditCaptureRuntimeDockerV1,
} from "./public-audit-capture-runtime-v1.js";
import { PUBLIC_AUDIT_CAPTURE_RUNTIME_BYTE_LIMIT_V1 } from "./public-audit-capture-runtime-v1.js";
import type { ProviderCatalogSnapshot } from "@desarrolloseguro/persistence/provider-catalog";
import {
  evaluatePublicAuditConsentWithdrawalPersistenceV1,
  type PublicAuditConsentWithdrawalPersistenceEvidenceV1,
} from "./public-audit-consent-withdrawal-persistence-v1.js";

export type PublicAuditCaptureSessionWorkerRuntimeV1Result = {
  baseline: PublicAuditCaptureSessionSnapshotV1;
  action: PublicAuditCaptureSessionResultV1 | null;
  followupSnapshot?: PublicAuditCaptureSessionSnapshotV1;
  withdrawal?: PublicAuditCaptureSessionWithdrawalResultV1;
  withdrawalReloadSnapshot?: PublicAuditCaptureSessionSnapshotV1;
  withdrawalPersistence?: PublicAuditConsentWithdrawalPersistenceEvidenceV1;
};

export type PublicAuditCaptureSessionWorkerActionV1 =
  | { kind: "reject"; selection: PublicAuditCaptureSessionRejectionSelectionV1 }
  | { kind: "accept"; selection: PublicAuditCaptureSessionAcceptanceSelectionV1 }
  | { kind: "withdraw"; selection: PublicAuditCaptureSessionWithdrawalSelectionV1 }
  | { kind: "reload_after_accept" }
  | { kind: "reload_after_withdrawal" };

export type PublicAuditCaptureSessionWorkerRuntimeV1Options = {
  configuration: PublicAuditCaptureRuntimeConfigurationV1;
  runDocker: PublicAuditCaptureRuntimeDockerV1;
  signal?: AbortSignal;
  diagnostic?: RuntimeDiagnosticWriter;
  providerCatalog?: ProviderCatalogSnapshot;
  openDuplex?: (options: PublicAuditCaptureDuplexProcessOptionsV1) => Promise<PublicAuditCaptureDuplexProcessV1>;
  chooseAction: (baseline: PublicAuditCaptureSessionSnapshotV1) => Promise<PublicAuditCaptureSessionWorkerActionV1 | null>;
};

const RUN_LABEL = "io.desarrolloseguro.runId";
const ROLE_LABEL = "io.desarrolloseguro.role";
const DOCKER_NAME = /^[a-z0-9][a-z0-9_.-]{0,62}$/u;
const IMMUTABLE_IMAGE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}@sha256:[a-f0-9]{64}$/iu;

/** Runs one public consent session in an isolated Docker network and returns only parsed, sanitized snapshots. */
export async function publicAuditCaptureSessionWorkerRuntimeV1(
  options: PublicAuditCaptureSessionWorkerRuntimeV1Options,
): Promise<PublicAuditCaptureSessionWorkerRuntimeV1Result> {
  const { configuration, runDocker, signal } = options;
  validateConfiguration(configuration);
  const request = parsePublicAuditCaptureRequestV1({
    protocolVersion: 1,
    requestId: configuration.runId,
    hostname: configuration.hostname,
    targetUrl: configuration.targetUrl,
  });
  const names = resourceNames(configuration.runId);
  const diagnostic = options.diagnostic ?? (() => undefined);
  const openDuplex = options.openDuplex ?? openPublicAuditCaptureDuplexProcessV1;
  let internalNetworkMayExist = false;
  let proxyMayExist = false;
  let captureMayExist = false;
  let duplex: PublicAuditCaptureDuplexProcessV1 | undefined;
  let duplexClosed = false;
  let result: PublicAuditCaptureSessionWorkerRuntimeV1Result | undefined;
  let operationFailure: unknown;

  try {
    throwIfAborted(signal);
    internalNetworkMayExist = true;
    await runDocker(configuration.dockerBinary, [
      "network", "create", "--internal",
      "--label", `${RUN_LABEL}=${configuration.runId}`,
      "--label", `${ROLE_LABEL}=public-audit-capture-network`,
      names.internalNetwork,
    ], undefined, signal, 4_096, false, 10_000, configuration.dockerSocketPath);

    proxyMayExist = true;
    await runDocker(configuration.dockerBinary, proxyArguments(configuration, names.proxy),
      undefined, signal, 4_096, false, 15_000, configuration.dockerSocketPath);
    await runDocker(configuration.dockerBinary, [
      "network", "connect", "--alias", "public-capture-proxy", names.internalNetwork, names.proxy,
    ], undefined, signal, 4_096, false, 10_000, configuration.dockerSocketPath);
    await waitForPrivacyProxy({
      dockerBinary: configuration.dockerBinary,
      dockerSocketPath: configuration.dockerSocketPath,
      containerName: names.proxy,
      signal: signal ?? new AbortController().signal,
    }, runDocker);

    throwIfAborted(signal);
    captureMayExist = true;
    duplex = await openDuplex({
      dockerBinary: configuration.dockerBinary,
      dockerSocketPath: configuration.dockerSocketPath,
      args: publicAuditCaptureSessionContainerArgumentsV1({
        runId: configuration.runId,
        containerName: names.capture,
        internalNetwork: names.internalNetwork,
        image: configuration.captureImage,
      }),
      ...(signal ? { signal } : {}),
    });
    await duplex.sendLine(JSON.stringify({ protocolVersion: 1, kind: "start", request }));
    const baseline = parsePublicAuditCaptureSessionSnapshotV1(JSON.parse(await duplex.receiveLine()) as unknown, request);
    if (baseline.phase !== "before_consent" || baseline.turnId !== 1) {
      throw new Error("public_audit_capture_session_event_invalid");
    }

    const action = await options.chooseAction(baseline);
    throwIfAborted(signal);
    if (action === null) {
      const close = parsePublicAuditCaptureSessionCloseV1({
        protocolVersion: 1,
        kind: "close",
        requestId: request.requestId,
        turnId: 2,
      }, { requestId: request.requestId, turnId: 2 });
      await duplex.sendLine(JSON.stringify(close));
      await duplex.close();
      duplexClosed = true;
      result = { baseline, action: null };
    } else {
      const current = {
        requestId: baseline.requestId,
        turnId: baseline.turnId,
        snapshotId: baseline.snapshotId,
        phase: baseline.phase,
      };
      if (action.kind === "reload_after_accept" || action.kind === "reload_after_withdrawal") {
        throw new Error("public_audit_capture_session_event_invalid");
      }
      const command = action.kind === "accept"
        ? parsePublicAuditCaptureSessionAcceptV1({
          protocolVersion: 1,
          kind: "accept",
          ...current,
          selection: action.selection,
        }, current)
        : parsePublicAuditCaptureSessionRejectV1({
          protocolVersion: 1,
          kind: "reject",
          ...current,
          selection: action.selection,
        }, current);
      await duplex.sendLine(JSON.stringify(command));
      const actionResult = parsePublicAuditCaptureSessionResultV1(JSON.parse(await duplex.receiveLine()) as unknown, request);
      let followupSnapshot: PublicAuditCaptureSessionSnapshotV1 | undefined;
      let withdrawal: PublicAuditCaptureSessionWithdrawalResultV1 | undefined;
      let withdrawalReloadSnapshot: PublicAuditCaptureSessionSnapshotV1 | undefined;
      if (actionResult.status === "applied" && actionResult.phase === "accepted" && actionResult.snapshot) {
        const followupAction = await options.chooseAction(actionResult.snapshot);
        throwIfAborted(signal);
        if (followupAction === null) {
          const close = parsePublicAuditCaptureSessionCloseV1({
            protocolVersion: 1,
            kind: "close",
            requestId: request.requestId,
            turnId: 3,
          }, { requestId: request.requestId, turnId: 3 });
          await duplex.sendLine(JSON.stringify(close));
        } else {
          if (followupAction.kind !== "reload_after_accept") {
            throw new Error("public_audit_capture_session_event_invalid");
          }
          const current = {
            requestId: actionResult.snapshot.requestId,
            turnId: 2,
            snapshotId: actionResult.snapshot.snapshotId,
            phase: "accepted" as const,
          };
          const reload = parsePublicAuditCaptureSessionReloadAfterAcceptV1({
            protocolVersion: 1,
            kind: "reload_after_accept",
            ...current,
          }, current);
          await duplex.sendLine(JSON.stringify(reload));
          followupSnapshot = parsePublicAuditCaptureSessionSnapshotV1(
            JSON.parse(await duplex.receiveLine()) as unknown,
            request,
          );
          if (followupSnapshot.phase !== "accepted" || followupSnapshot.turnId !== 3) {
            throw new Error("public_audit_capture_session_event_invalid");
          }
          const withdrawalAction = await options.chooseAction(followupSnapshot);
          throwIfAborted(signal);
          if (withdrawalAction === null) {
            const close = parsePublicAuditCaptureSessionCloseV1({
              protocolVersion: 1,
              kind: "close",
              requestId: request.requestId,
              turnId: 4,
            }, { requestId: request.requestId, turnId: 4 });
            await duplex.sendLine(JSON.stringify(close));
          } else {
            if (withdrawalAction.kind !== "withdraw") {
              throw new Error("public_audit_capture_session_event_invalid");
            }
            const withdrawalCommand = parsePublicAuditCaptureSessionWithdrawV1({
              protocolVersion: 1,
              kind: "withdraw",
              requestId: followupSnapshot.requestId,
              turnId: 3,
              snapshotId: followupSnapshot.snapshotId,
              phase: "accepted",
              selection: withdrawalAction.selection,
            }, {
              requestId: followupSnapshot.requestId,
              turnId: followupSnapshot.turnId,
              snapshotId: followupSnapshot.snapshotId,
              phase: "accepted",
            });
            await duplex.sendLine(JSON.stringify(withdrawalCommand));
            withdrawal = parsePublicAuditCaptureSessionWithdrawalResultV1(
              JSON.parse(await duplex.receiveLine()) as unknown,
              request,
            );
            if (withdrawal.status === "applied" && withdrawal.snapshot &&
                withdrawal.snapshot.navigation.status === "complete" &&
                withdrawal.snapshot.consentUi.status === "complete") {
              const verificationAction = await options.chooseAction(withdrawal.snapshot);
              throwIfAborted(signal);
              if (verificationAction === null) {
                const close = parsePublicAuditCaptureSessionCloseV1({
                  protocolVersion: 1,
                  kind: "close",
                  requestId: request.requestId,
                  turnId: 5,
                }, { requestId: request.requestId, turnId: 5 });
                await duplex.sendLine(JSON.stringify(close));
              } else {
                if (verificationAction.kind !== "reload_after_withdrawal") {
                  throw new Error("public_audit_capture_session_event_invalid");
                }
                const verificationCommand = parsePublicAuditCaptureSessionReloadAfterWithdrawalV1({
                  protocolVersion: 1,
                  kind: "reload_after_withdrawal",
                  requestId: withdrawal.snapshot.requestId,
                  turnId: 4,
                  snapshotId: withdrawal.snapshot.snapshotId,
                  phase: "after_withdrawal",
                }, {
                  requestId: withdrawal.snapshot.requestId,
                  turnId: withdrawal.snapshot.turnId,
                  snapshotId: withdrawal.snapshot.snapshotId,
                  phase: "after_withdrawal",
                });
                await duplex.sendLine(JSON.stringify(verificationCommand));
                withdrawalReloadSnapshot = parsePublicAuditCaptureSessionSnapshotV1(
                  JSON.parse(await duplex.receiveLine()) as unknown,
                  request,
                );
                if (withdrawalReloadSnapshot.phase !== "after_withdrawal_reload" ||
                    withdrawalReloadSnapshot.turnId !== 5) {
                  throw new Error("public_audit_capture_session_event_invalid");
                }
                const close = parsePublicAuditCaptureSessionCloseV1({
                  protocolVersion: 1,
                  kind: "close",
                  requestId: request.requestId,
                  turnId: 6,
                }, { requestId: request.requestId, turnId: 6 });
                await duplex.sendLine(JSON.stringify(close));
              }
            } else {
              const close = parsePublicAuditCaptureSessionCloseV1({
                protocolVersion: 1,
                kind: "close",
                requestId: request.requestId,
                turnId: 5,
              }, { requestId: request.requestId, turnId: 5 });
              await duplex.sendLine(JSON.stringify(close));
            }
          }
        }
      }
      await duplex.close();
      duplexClosed = true;
      result = withdrawal
        ? { baseline, action: actionResult, followupSnapshot, withdrawal,
          ...(withdrawalReloadSnapshot ? { withdrawalReloadSnapshot } : {}) }
        : followupSnapshot ? { baseline, action: actionResult, followupSnapshot } : { baseline, action: actionResult };
    }
  } catch (error) {
    operationFailure = error;
  }

  let processCleanupFailure: unknown;
  if (duplex && !duplexClosed) {
    try {
      await duplex.terminate();
    } catch (error) {
      processCleanupFailure = error;
    }
  }
  const resourcesRemoved = await cleanupResources({
    configuration,
    names,
    runDocker,
    diagnostic,
    captureMayExist,
    proxyMayExist,
    internalNetworkMayExist,
  });
  if (processCleanupFailure || !resourcesRemoved) {
    throw new Error("public_audit_capture_cleanup_failed", { cause: operationFailure ?? processCleanupFailure });
  }
  if (operationFailure) throw operationFailure;
  if (!result) throw new Error("public_audit_capture_session_event_invalid");
  if (result.withdrawalReloadSnapshot) {
    result.withdrawalPersistence = evaluatePublicAuditConsentWithdrawalPersistenceV1(
      result.withdrawalReloadSnapshot,
      request.requestId,
      options.providerCatalog,
    );
  }
  return result;
}

function validateConfiguration(configuration: PublicAuditCaptureRuntimeConfigurationV1): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(configuration.runId) ||
      !DOCKER_NAME.test(configuration.egressNetwork) || configuration.egressNetwork === "host" ||
      configuration.egressNetwork === "none" || !IMMUTABLE_IMAGE.test(configuration.captureImage) ||
      !IMMUTABLE_IMAGE.test(configuration.proxyImage) || !configuration.dockerBinary.startsWith("/") ||
      !configuration.dockerSocketPath.startsWith("/")) {
    throw new Error("public_capture_runtime_config_invalid");
  }
}

function resourceNames(runId: string): { internalNetwork: string; proxy: string; capture: string } {
  return {
    internalNetwork: `development-security-public-${runId}`,
    proxy: `development-security-public-proxy-${runId}`,
    capture: `development-security-public-capture-${runId}`,
  };
}

function proxyArguments(
  configuration: PublicAuditCaptureRuntimeConfigurationV1,
  proxyName: string,
): string[] {
  return [
    "run", "--detach", "--name", proxyName,
    "--label", `${RUN_LABEL}=${configuration.runId}`,
    "--label", `${ROLE_LABEL}=public-audit-capture-proxy`,
    "--network", configuration.egressNetwork,
    "--read-only", "--user", "1000:1000", "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges", "--pids-limit", "64",
    "--memory", "128m", "--memory-swap", "128m", "--cpus", "0.25",
    "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000",
    "--log-driver", "local",
    "--log-opt", "max-size=1m", "--log-opt", "max-file=2",
    "--env", `DS_PRIVACY_MAX_RECEIVED_BYTES=${PUBLIC_AUDIT_CAPTURE_RUNTIME_BYTE_LIMIT_V1}`,
    configuration.proxyImage,
  ];
}

async function cleanupResources(options: {
  configuration: PublicAuditCaptureRuntimeConfigurationV1;
  names: ReturnType<typeof resourceNames>;
  runDocker: PublicAuditCaptureRuntimeDockerV1;
  diagnostic: RuntimeDiagnosticWriter;
  captureMayExist: boolean;
  proxyMayExist: boolean;
  internalNetworkMayExist: boolean;
}): Promise<boolean> {
  const { configuration, names, runDocker, diagnostic } = options;
  let success = true;
  if (options.captureMayExist) {
    success = await removeContainer(configuration.dockerBinary, names.capture, configuration.dockerSocketPath,
      "executor_container_cleanup", diagnostic, runDocker) && success;
  }
  if (options.proxyMayExist) {
    success = await removeContainer(configuration.dockerBinary, names.proxy, configuration.dockerSocketPath,
      "executor_container_cleanup", diagnostic, runDocker) && success;
  }
  if (options.internalNetworkMayExist) {
    success = await removeNetwork(configuration.dockerBinary, names.internalNetwork, configuration.dockerSocketPath,
      diagnostic, runDocker) && success;
  }
  return success;
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new Error("request_aborted");
}
