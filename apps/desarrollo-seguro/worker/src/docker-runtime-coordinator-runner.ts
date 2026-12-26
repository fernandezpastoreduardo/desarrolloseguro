import { randomUUID } from "node:crypto";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { isAbsolute } from "node:path";
import type { ScanRunInput } from "@desarrolloseguro/persistence";
import { assessPrivacy, assessPublicServiceComparison, evaluateVerdict, parseScanTargetUrl, PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";
import {
  MAX_EXECUTOR_RESPONSE_BYTES,
  type TransportV1ExecutorRequest,
} from "./transport-v1-executor-protocol.js";
import { adaptRuntimeExecutorResponse } from "./runtime-executor-response-adapter.js";
import type { RuntimeCoordinatorRunner } from "./runtime-coordinator-server.js";
import type { PublicAuditProgressEvent } from "@desarrolloseguro/core";
import { assessPrivacyObservation, getObservedPublicServices } from "./privacy-assessment-builder.js";
import { mergePrivacyBrowserChecks } from "./privacy-public-browser-evidence.js";
import { buildLegalCookieFindings } from "./privacy-legal-cookie-findings.js";
import { assessFirstEntryPolicyAccessObservation } from "./privacy-first-entry-policy-access.js";
import type { PrivacyBrowserObservation } from "./privacy-browser-observer.js";
import {
  classifyPrivacyObservationFailure,
  isRequestAbortedError,
  PRIVACY_RUNTIME_IMAGES_MISSING,
  type PrivacyObservationPhase,
} from "./privacy-observation-failure.js";
import { recognizeObservationTrackerRequests } from "./privacy-tracker-observation-recognition.js";
import { resolvePublicAuditV2TrackerCaptureEnabled } from "./privacy-tracker-capture-config.js";
import type { PerformanceRuntimeDiagnostic, PublicAuditV2PerformanceProfileLine } from "./performance-runtime-diagnostics.js";
import { PERFORMANCE_BUDGET_PROFILES, type PerformanceBudgetProfile } from "./public-audit-v2-performance-budget-types.js";
import { parsePrivacyBrowserObservation, PRIVACY_BROWSER_MAX_RESPONSE_BYTES } from "./privacy-browser-contract.js";
import { getExecutorCommandTimeoutMs } from "./executor-timeout-policy.js";
import { MAX_DOCKER_COMMAND_OUTPUT_BYTES, runDockerProcess, type DockerProcessExit } from "./docker-process-adapter.js";
import { runRuntimeCleanupStages, type RuntimeCleanupStep } from "./runtime-cleanup-stages.js";
import { createPublicAuditV2CoordinatorRequestWriter, type CoordinatorRequestKind, type PublicAuditV2CoordinatorRequestEvent } from "./public-audit-v2-coordinator-request-event.js";
import {
  executorArguments,
  privacyBrowserArguments,
  privacyEgressProxyArguments,
  publicAuditV2BrowserArguments,
} from "./runtime-container-arguments.js";
import {
  PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES,
  PublicAuditV2BrowserContractError,
  PublicAuditV2BrowserRunFailedError,
  parsePublicAuditV2BrowserRunOutputText,
  parsePublicAuditV2AccessibilityRunOutputText,
  parsePublicAuditV2PerformanceRunOutputText,
  readPublicAuditV2BrowserRunFailureText,
  serializePublicAuditV2BrowserRunInput,
  type PublicAuditV2BrowserRunInput,
  type PublicAuditV2BrowserRunResult,
} from "./public-audit-v2-browser-run-contract.js";
import { parsePublicAuditV2BrowserProgressLine, type PublicAuditV2BrowserPhaseEvent } from "./public-audit-v2-browser-progress-line.js";
import { parsePublicAuditV2NetworkProgressLine, type PublicAuditV2NetworkPhaseEvent } from "./public-audit-v2-network-progress-line.js";
import {
  initializeBrokerVolume,
  isSafeBrokerStartupFailure,
  startBroker,
  stopPrivacyProxyAndReadStats,
  waitForBrokerReady,
  waitForPrivacyProxy,
  type PrivacyProxyStats,
} from "./runtime-egress-lifecycle.js";
import { withUnverifiedEgress } from "./public-audit-v2-unverified-egress.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import {
  createJsonLineRuntimeDiagnostic,
  readScanFailureDiagnostic,
  RUNTIME_DIAGNOSTIC_CODES,
  type RuntimeDiagnosticCode,
  type RuntimeDiagnosticEvent,
  type RuntimeDiagnosticWriter,
  attachScanFailureDiagnostic,
} from "./runtime-diagnostics.js";
import {
  classifyDockerCommandFailure,
  createLabDockerFailureDiagnostic,
  createLabPrivacyObservationDiagnostic,
} from "./runtime-docker-diagnostics.js";
import {
  getRuntimeDiagnosticCode,
  getRuntimeFailureCode,
  getStartupDiagnosticStage,
  withRuntimeBoundaryDiagnostic,
  runRuntimePhase,
} from "./runtime-failure-policy.js";
import {
  logCleanupCommand,
  removeContainer,
  removeNetwork,
  removeVolume,
  isBrokerCleanupComplete,
  waitForChildClose,
  writeRuntimeCleanupCommandLog,
} from "./runtime-resource-cleanup.js";
export { runRuntimePhase } from "./runtime-failure-policy.js";
export {
  classifyBrokerStartupStderr,
  createLabDockerFailureDiagnostic,
  createLabPrivacyObservationDiagnostic,
} from "./runtime-docker-diagnostics.js";

const DEFAULT_BROKER_STARTUP_TIMEOUT_MS = 20_000;
const DOCKER_COMMAND_TIMEOUT_MS = 10_000;
const PRIVACY_BROWSER_COMMAND_TIMEOUT_MS = 245_000;
const BROKER_STOP_TIMEOUT_MS = 3_000;
const VOLUME_PREFIX = "development-security-job-";
const BROKER_CONTAINER_PREFIX = "development-security-broker-";
const EXECUTOR_CONTAINER_PREFIX = "development-security-executor-";
const PRIVACY_NETWORK_PREFIX = "development-security-privacy-";
const PRIVACY_PROXY_PREFIX = "development-security-privacy-proxy-";
const PRIVACY_BROWSER_PREFIX = "development-security-privacy-browser-";
const IMAGE_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u;
const NETWORK_REFERENCE = /^(?:none|[A-Za-z0-9][A-Za-z0-9_.-]{0,127})$/u;

export type DockerRuntimeCoordinatorRunnerOptions = {
  executorImage: string;
  brokerImage: string;
  privacyBrowserImage?: string;
  privacyEgressImage?: string;
  /** Reenvía `DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED=true` al navegador de privacidad. Por defecto apagado. */
  privacyTrackerCaptureEnabled?: boolean;
  dockerBinary?: string;
  dockerSocketPath?: string;
  brokerNetwork?: string;
  brokerStartupTimeoutMs?: number;
  diagnostic?: RuntimeDiagnosticWriter;
};

export type DockerRuntimeSession = {
  /** `onNetworkPhase` (E-2b) recibe las líneas de progreso de red ya validadas frente a la petición. */
  execute(
    request: TransportV1ExecutorRequest,
    signal: AbortSignal,
    onNetworkPhase?: (event: PublicAuditV2NetworkPhaseEvent) => void,
  ): Promise<unknown>;
  observePrivacy?(request: TransportV1ExecutorRequest, signal: AbortSignal, onProgress?: (event: PublicAuditProgressEvent) => void): Promise<PrivacyBrowserObservation>;
  close(): Promise<void>;
};

export type DockerRuntimeSessionFactory = {
  diagnostic?: RuntimeDiagnosticWriter;
  create(
    request: TransportV1ExecutorRequest,
    signal: AbortSignal,
  ): Promise<DockerRuntimeSession>;
  getLastDiagnostic?(): RuntimeDiagnosticEvent | null;
};

/** Runs one executor/broker pair, validates its response, and always tears it down. */
export function createDockerRuntimeCoordinatorRunner(
  factory: DockerRuntimeSessionFactory,
): RuntimeCoordinatorRunner {
  const diagnostic = factory.diagnostic ?? createJsonLineRuntimeDiagnostic();
  return {
    async execute(request, signal, onProgress, onNetworkPhase): Promise<
      Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion">
    > {
      if (signal.aborted) throw new Error("request_aborted");
      let session: DockerRuntimeSession | undefined;
      let result:
        | Omit<
            ScanRunInput,
            "jobId" | "leaseToken" | "hostname" | "profileVersion"
          >
        | undefined;
      let executionError: unknown;
      let executorDiagnostic: RuntimeDiagnosticEvent | null = null;
      try {
        try {
          session = await factory.create(request, signal);
        } catch (error) {
          throw withRuntimeBoundaryDiagnostic(error, "runtime_session_create");
        }
        if (signal.aborted) throw new Error("request_aborted");
        let responseInput: unknown;
        onProgress?.({ aspect: "security", state: "running" });
        try {
          responseInput = await session.execute(request, signal, onNetworkPhase);
        } catch (error) {
          throw withRuntimeBoundaryDiagnostic(error, "executor_execution");
        }
        let response: ReturnType<typeof adaptRuntimeExecutorResponse>;
        try {
          response = adaptRuntimeExecutorResponse(responseInput, request);
        } catch (error) {
          throw withRuntimeBoundaryDiagnostic(error, "response_validation", undefined, "executor_response_invalid");
        }
        if (response.kind === "failure") {
          if (response.failureDiagnostic) {
            executorDiagnostic = {
              type: "runtime_diagnostic",
              ...response.failureDiagnostic,
            };
            diagnostic(executorDiagnostic);
          } else if (response.diagnostic?.category === "network_observation_unavailable") {
            executorDiagnostic = {
              type: "runtime_diagnostic",
              stage: "executor",
              code: "executor_application_failed",
              probeFailures: response.diagnostic.probeFailures,
            };
            diagnostic(executorDiagnostic);
          }
          throw new Error(response.failureCode);
        }
        const executorResult = response.result;
        onProgress?.({ aspect: "security", state: "complete" });
        result = executorResult;
        let privacyAssessment = assessPrivacy({ criteria: [] });
        let legalCookieFindings: ReturnType<typeof buildLegalCookieFindings> = [];
        let observation: PrivacyBrowserObservation | undefined;
        // La etapa de red de la V2 pide no observar la privacidad de la V1: no la consume y cuesta de 13 a 23 s.
        const skipPrivacy = request.skipPrivacyObservation === true;
        const observePrivacy = skipPrivacy ? undefined : session.observePrivacy?.bind(session);
        if (!skipPrivacy) {
          onProgress?.({ aspect: "privacy", state: "running" });
          onProgress?.({ aspect: "performance", state: "running" });
        }
        try {
          observation = await observePrivacy?.(request, signal, onProgress);
        } catch (error) {
          observation = undefined;
          if (isRequestAbortedError(error) || signal.aborted) throw new Error("request_aborted", { cause: error });
          const message = error instanceof Error ? error.message : "";
          // El proveedor de observación ya clasifica sus fallos; un error ajeno sin código se registra como ejecutor.
          const code = RUNTIME_DIAGNOSTIC_CODES.includes(message as RuntimeDiagnosticCode)
            ? message as RuntimeDiagnosticCode
            : "executor_application_failed";
          diagnostic({ type: "runtime_diagnostic", stage: "privacy_browser_observation", code });
        }
        if (!skipPrivacy) {
          onProgress?.({ aspect: "privacy", state: "complete" });
          onProgress?.({ aspect: "performance", state: "complete" });
        }
        if (observation) {
          try {
            privacyAssessment = assessPrivacyObservation(observation);
          } catch {
            diagnostic({ type: "runtime_diagnostic", stage: "privacy_assessment", code: "executor_application_failed" });
          }
        }
        if (observation) {
          try {
            legalCookieFindings = buildLegalCookieFindings(observation);
          } catch {
            diagnostic({ type: "runtime_diagnostic", stage: "cookie_legal_findings", code: "executor_application_failed" });
          }
        }
        onProgress?.({ aspect: "ethics", state: "running" });
        const publicServiceComparison: ReturnType<typeof assessPublicServiceComparison> | null = runRuntimePhase(
          "service_comparison",
          () => executorResult.publicPolicyTransparencyAssessment
            ? assessPublicServiceComparison({
                observed: observation ? getObservedPublicServices(observation) : [],
                declared: executorResult.publicServiceDeclarations ?? [],
                policyStatus: executorResult.publicPolicyTransparencyAssessment?.status ?? "unknown",
                auditorError: executorResult.publicServiceDeclarations === undefined || !observation,
              })
            : null,
        );
        const firstEntryPolicyAccess = runRuntimePhase(
          "first_entry_policy_access",
          () => assessFirstEntryPolicyAccessObservation(observation ?? null),
        );
        const completedResult = {
          ...executorResult,
          ...(observation ? { checks: mergePrivacyBrowserChecks(executorResult.checks, observation) } : {}),
        };
        result = {
          ...completedResult,
          verdict: evaluateVerdict(completedResult.checks),
          privacyAssessment,
          legalCookieFindings,
          firstEntryPolicyAccess,
          ...(publicServiceComparison ? { publicServiceComparison } : {}),
        };
      } catch (error) {
        executionError = error;
      }
      try {
        await session?.close();
      } catch (cleanupError: unknown) {
        if (executionError === undefined) {
          executionError = withRuntimeBoundaryDiagnostic(cleanupError, "runtime_session_cleanup", "runtime_volume_failed");
        }
      }
      if (executionError !== undefined) {
        if (
          signal.aborted ||
          (executionError instanceof Error &&
            executionError.message === "request_aborted")
        ) {
          throw new Error("request_aborted", { cause: executionError });
        }
        const failure = new Error(getRuntimeFailureCode(executionError), { cause: executionError });
        const runtimeDiagnostic = factory.getLastDiagnostic?.() ?? null;
        const errorDiagnostic = readScanFailureDiagnostic(executionError);
        const boundaryStage = errorDiagnostic && ["runtime_session_create", "executor_execution", "response_validation", "runtime_session_cleanup"].includes(errorDiagnostic.stage);
        const safeDiagnostic = executorDiagnostic ?? (boundaryStage && runtimeDiagnostic ? null : errorDiagnostic ? {
          type: "runtime_diagnostic" as const,
          ...errorDiagnostic,
        } : null) ?? runtimeDiagnostic ?? {
          type: "runtime_diagnostic" as const,
          stage: "executor" as const,
          code: "executor_application_failed" as const,
        };
        throw attachScanFailureDiagnostic(
          failure,
          safeDiagnostic,
        );
      }
      if (!session || !result) {
        throw attachScanFailureDiagnostic(new Error("executor_failed"), {
          type: "runtime_diagnostic",
          stage: "executor",
          code: "executor_application_failed",
        });
      }
      return result;
    },
  };
}

/** Creates a private, network-disabled Docker runtime for each job. */
export function createDockerRuntimeSessionFactory(
  options: DockerRuntimeCoordinatorRunnerOptions,
): DockerRuntimeSessionFactory {
  const dockerBinary = options.dockerBinary ?? "docker";
  const dockerSocketPath = options.dockerSocketPath ?? "/var/run/docker.sock";
  const brokerNetwork = options.brokerNetwork ?? "none";
  const brokerStartupTimeoutMs = options.brokerStartupTimeoutMs ?? DEFAULT_BROKER_STARTUP_TIMEOUT_MS;
  const diagnosticWriter = options.diagnostic ?? createJsonLineRuntimeDiagnostic();
  let lastDiagnostic: RuntimeDiagnosticEvent | null = null;
  const diagnostic: RuntimeDiagnosticWriter = (event) => {
    try {
      lastDiagnostic = event;
      diagnosticWriter(event);
    } catch {
      // A diagnostic sink must never change runtime behavior.
    }
  };
  if (
    !IMAGE_REFERENCE.test(options.executorImage) ||
    !IMAGE_REFERENCE.test(options.brokerImage) ||
    (options.privacyBrowserImage !== undefined && !IMAGE_REFERENCE.test(options.privacyBrowserImage)) ||
    (options.privacyEgressImage !== undefined && !IMAGE_REFERENCE.test(options.privacyEgressImage)) ||
    ((options.privacyBrowserImage === undefined) !== (options.privacyEgressImage === undefined)) ||
    dockerBinary.length === 0 ||
    !isAbsolute(dockerSocketPath) ||
    !NETWORK_REFERENCE.test(brokerNetwork) ||
    !Number.isSafeInteger(brokerStartupTimeoutMs) ||
    brokerStartupTimeoutMs < 1 ||
    brokerStartupTimeoutMs > 30_000
  ) {
    throw new Error("docker_runtime_config_invalid");
  }

  return {
    diagnostic,
    getLastDiagnostic: () => lastDiagnostic,
    async create(request, signal): Promise<DockerRuntimeSession> {
      lastDiagnostic = null;
      if (signal.aborted) throw new Error("request_aborted");
      const runtimeId = randomUUID();
      const volumeName = `${VOLUME_PREFIX}${runtimeId}`;
      const brokerName = `${BROKER_CONTAINER_PREFIX}${runtimeId}`;
      const executorName = `${EXECUTOR_CONTAINER_PREFIX}${runtimeId}`;
      const privacyNetworkName = `${PRIVACY_NETWORK_PREFIX}${runtimeId}`;
      const privacyProxyName = `${PRIVACY_PROXY_PREFIX}${runtimeId}`;
      const privacyBrowserName = `${PRIVACY_BROWSER_PREFIX}${runtimeId}`;
      let volumeMayExist = false;
      let brokerProcess: ChildProcessWithoutNullStreams | undefined;
      let executorMayExist = false;
      let privacyNetworkMayExist = false;
      let privacyProxyMayExist = false;
      let privacyBrowserMayExist = false;
      let closed = false;

      const close = async () => {
        if (closed) return;
        closed = true;
        const removeNamed = (name: string, stage: "executor_container_cleanup" | "broker_container_cleanup") =>
          removeContainer(dockerBinary, name, dockerSocketPath, stage, diagnostic, runDocker);
        // Etapa 1: ejecutor, navegador y proxy de privacidad no dependen entre sí. Luego la red, el intermediario y el volumen.
        const containers: RuntimeCleanupStep[] = [];
        if (executorMayExist) containers.push(() => removeNamed(executorName, "executor_container_cleanup"));
        if (privacyBrowserMayExist) containers.push(() => removeNamed(privacyBrowserName, "executor_container_cleanup"));
        if (privacyProxyMayExist) containers.push(() => removeNamed(privacyProxyName, "executor_container_cleanup"));
        executorMayExist = false;
        const network: RuntimeCleanupStep[] = privacyNetworkMayExist
          ? [() => removeNetwork(dockerBinary, privacyNetworkName, dockerSocketPath, diagnostic, runDocker)]
          : [];
        const broker: RuntimeCleanupStep[] = brokerProcess === undefined ? [] : [async () => {
          const process = brokerProcess;
          if (process === undefined) return true;
          const removed = await removeNamed(brokerName, "broker_container_cleanup");
          const stopStartedAt = performance.now();
          const processClosed = await waitForChildClose(process, BROKER_STOP_TIMEOUT_MS);
          logCleanupCommand(writeRuntimeCleanupCommandLog, {
            operation: "broker_process_stop",
            stage: "broker_container_cleanup",
            result: processClosed ? "closed" : "killed",
            durationMs: performance.now() - stopStartedAt,
            timeoutMs: BROKER_STOP_TIMEOUT_MS,
          });
          const complete = isBrokerCleanupComplete(removed, processClosed);
          if (!processClosed) process.kill("SIGKILL");
          brokerProcess = undefined;
          return complete;
        }];
        const volume: RuntimeCleanupStep[] = volumeMayExist
          ? [async () => {
            const removed = await removeVolume(dockerBinary, volumeName, dockerSocketPath, diagnostic, runDocker);
            volumeMayExist = false;
            return removed;
          }]
          : [];
        const cleanupFailed = await runRuntimeCleanupStages([containers, network, broker, volume]);
        if (cleanupFailed) throw new Error("runtime_cleanup_failed");
      };

      let startupFailureCode = "runtime_volume_create_failed";
      try {
        try {
          await runDocker(dockerBinary, [
            "volume", "create",
            "--label", "io.desarrolloseguro.role=ephemeral-runtime",
            volumeName,
          ], undefined, signal, undefined, undefined, undefined, dockerSocketPath);
          volumeMayExist = true;
        } catch (error) {
          await removeVolume(dockerBinary, volumeName, dockerSocketPath, diagnostic, runDocker);
          throw error;
        }
        startupFailureCode = "runtime_volume_prepare_failed";
        await initializeBrokerVolume({
          dockerBinary,
          dockerSocketPath,
          brokerImage: options.brokerImage,
          volumeName,
          signal,
        }, runDocker);
        startupFailureCode = "runtime_broker_start_failed";
        brokerProcess = startBroker({
          dockerBinary,
          brokerImage: options.brokerImage,
          dockerSocketPath,
          brokerNetwork,
          brokerName,
          volumeName,
          request: {
            hostname: request.hostname,
            profileVersion: request.profileVersion,
            targetPath: request.targetUrl ? parseScanTargetUrl(request.targetUrl).targetPath : "/",
          },
        });
        startupFailureCode = "runtime_broker_ready_failed";
        await waitForBrokerReady(brokerProcess, signal, brokerStartupTimeoutMs);
      } catch (error) {
        diagnostic({
          type: "runtime_diagnostic",
          stage: getStartupDiagnosticStage(startupFailureCode),
          code: getRuntimeDiagnosticCode(error),
        });
        try {
          await close();
        } catch (cleanupError) {
          throw new Error("runtime_cleanup_failed", { cause: cleanupError });
        }
        if (error instanceof Error && isSafeBrokerStartupFailure(error.message)) {
          throw error;
        }
        if (error instanceof Error && error.message === "request_aborted") throw error;
        throw new Error(startupFailureCode, { cause: error });
      }

      return {
        execute: async (executorRequest, executorSignal, onNetworkPhase) => {
          if (closed || executorSignal.aborted) throw new Error("request_aborted");
          executorMayExist = true;
          try {
            const output = await runDocker(
              dockerBinary,
              executorArguments(options.executorImage, volumeName, executorName),
              `${JSON.stringify(executorRequest)}\n`,
              executorSignal,
              MAX_EXECUTOR_RESPONSE_BYTES,
              true,
              getExecutorCommandTimeoutMs(executorRequest.profileVersion),
              dockerSocketPath,
              undefined,
              undefined,
              undefined,
              onNetworkPhase === undefined ? undefined : (line: string) =>
                onNetworkPhase(parsePublicAuditV2NetworkProgressLine(line, executorRequest.requestId)),
            );
            try {
              return JSON.parse(output.trim()) as unknown;
            } catch (error) {
              throw new Error("executor_response_invalid", { cause: error });
            }
          } catch (error) {
            if (!(error instanceof Error) || error.message !== "request_aborted") {
              diagnostic({
                type: "runtime_diagnostic",
                stage: "executor",
                code: getRuntimeDiagnosticCode(error),
              });
            }
            throw error;
          }
        },
        observePrivacy: async (privacyRequest, privacySignal, onProgress) => {
          // La fase en curso decide el código de diagnóstico si el error no trae uno catalogado (ver privacy-observation-failure.ts).
          let phase: PrivacyObservationPhase = "network_setup";
          try {
            if (!options.privacyBrowserImage || !options.privacyEgressImage) {
              throw new Error(PRIVACY_RUNTIME_IMAGES_MISSING);
            }
            if (closed || privacySignal.aborted) throw new Error("request_aborted");
            const browserInput = JSON.stringify({
              protocolVersion: 1,
              requestId: privacyRequest.requestId,
              hostname: privacyRequest.hostname,
              ...(privacyRequest.targetUrl ? { targetUrl: privacyRequest.targetUrl } : {}),
            });
            privacyNetworkMayExist = true;
            await runDocker(dockerBinary, ["network", "create", "--internal", "--label", "io.desarrolloseguro.role=ephemeral-privacy", privacyNetworkName], undefined, privacySignal, undefined, undefined, undefined, dockerSocketPath);
            privacyProxyMayExist = true;
            await runDocker(dockerBinary, ["run", "--detach", "--name", privacyProxyName, "--network", brokerNetwork, "--read-only", "--user", "1000:1000", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "64", "--memory", "128m", "--cpus", "0.25", "--tmpfs", "/tmp:rw,noexec,nosuid,size=16m,uid=1000,gid=1000", "--env", `DS_PRIVACY_MAX_RECEIVED_BYTES=${PRIVACY_BROWSER_BUDGET.receivedBytes}`, options.privacyEgressImage], undefined, privacySignal, undefined, undefined, undefined, dockerSocketPath);
            await runDocker(dockerBinary, ["network", "connect", "--alias", "privacy-egress", privacyNetworkName, privacyProxyName], undefined, privacySignal, undefined, undefined, undefined, dockerSocketPath);
            await waitForPrivacyProxy({ dockerBinary, dockerSocketPath, containerName: privacyProxyName, signal: privacySignal }, runDocker);
            privacyBrowserMayExist = true;
            phase = "browser_run";
            const output = await runDocker(dockerBinary, privacyBrowserArguments(privacyBrowserName, privacyNetworkName, options.privacyBrowserImage, options.privacyTrackerCaptureEnabled === true), `${browserInput}\n`, privacySignal, PRIVACY_BROWSER_MAX_RESPONSE_BYTES, false, PRIVACY_BROWSER_COMMAND_TIMEOUT_MS, dockerSocketPath, undefined, onProgress, writeSafePerformanceRuntimeDiagnostic);
            phase = "browser_output";
            let observation = parsePrivacyBrowserObservation(JSON.parse(output.trim()) as unknown, privacyRequest);
            for (const profile of observation.performance?.profiles ?? []) {
              if (profile.status === "unknown" && profile.diagnostic) {
                process.stderr.write(`${JSON.stringify({
                  type: "performance_profile_incomplete",
                  profile: profile.profile,
                  ...profile.diagnostic,
                  ...(profile.diagnostic.runtimeFailure ? { ...profile.diagnostic.runtimeFailure } : {}),
                })}\n`);
              }
            }
            phase = "proxy_stats";
            const proxyStats = await stopPrivacyProxyAndReadStats({
              dockerBinary, dockerSocketPath, containerName: privacyProxyName, signal: privacySignal,
            }, runDocker);
            writeLabTrackerRecognitionDiagnostic(observation, resolvePublicAuditV2TrackerCaptureEnabled(process.env));
            writeLabPrivacyObservationDiagnostic(observation, proxyStats);
            if (!proxyStats || proxyStats.receivedBytes > PRIVACY_BROWSER_BUDGET.receivedBytes || proxyStats.budgetExceeded) {
              observation = {
                ...observation,
                status: "partial",
                receivedBytes: proxyStats?.receivedBytes ?? null,
                vendorControlCoverage: "partial",
                vendorControls: observation.vendorControls.map((check) => ({
                  ...check,
                  status: "unknown",
                  disabled: null,
                  persistedDisabled: null,
                  signalHostsAfterDisable: [],
                  completedHostsAfterDisable: [],
                  cookiesAfterDisable: [],
                })),
                initial: { ...observation.initial, status: "unknown", cookieReadComplete: false, storageReadComplete: false },
                accept: { ...observation.accept, status: "unknown", cookieReadComplete: false, storageReadComplete: false },
                reject: { ...observation.reject, status: "unknown", cookieReadComplete: false, storageReadComplete: false },
              };
            } else {
              observation = { ...observation, receivedBytes: proxyStats.receivedBytes };
            }
            return observation;
          } catch (error) {
            if (isRequestAbortedError(error)) throw error;
            throw new Error(classifyPrivacyObservationFailure(error, phase), { cause: error });
          }
        },
        close,
      };
    },
  };
}

/** Proxy de egreso que el coordinador fija para el navegador V2: alias del proxy en la red interna (igual que V1). */
export const PUBLIC_AUDIT_V2_PRIVACY_EGRESS_PROXY_URL = "http://privacy-egress:3128"; // NOSONAR: proxy HTTP en red interna aislada, igual que V1
const DOCKER_PROXY_OUTPUT_MAX_BYTES = 4 * 1024;

export type PublicAuditV2BrowserObservationOptions = {
  dockerBinary: string;
  dockerSocketPath: string;
  brokerNetwork: string;
  privacyBrowserImage: string;
  privacyEgressImage: string;
  /** Banderas de navegador V2 encendidas en el coordinador; se reenvían al navegador. Por defecto ninguna. */
  forwardedFlags?: readonly string[];
};

/**
 * Operación V2 de un solo uso: red interna, proxy de egreso y navegador efímeros, con los mismos argumentos
 * de seguridad que V1. Devuelve solo observaciones validadas frente a la petición; cualquier otro resultado
 * lanza `PublicAuditV2BrowserRunFailedError` o `PublicAuditV2BrowserContractError` con códigos cerrados.
 * Siempre intenta eliminar sus recursos, también tras un error.
 */
export async function runPublicAuditV2BrowserObservation(
  options: PublicAuditV2BrowserObservationOptions,
  input: PublicAuditV2BrowserRunInput,
  signal: AbortSignal,
  onPhase?: (event: PublicAuditV2BrowserPhaseEvent) => void,
): Promise<PublicAuditV2BrowserRunResult> {
  if (signal.aborted) throw new Error("request_aborted");
  const { dockerBinary, dockerSocketPath, brokerNetwork, privacyBrowserImage, privacyEgressImage } = options;
  const serializedInput = serializePublicAuditV2BrowserRunInput(input);
  const diagnostic = withRequestIdentity(createJsonLineRuntimeDiagnostic(), input);
  const startedAt = performance.now();
  let browserStartedAt: number | undefined;
  let browserEndedAt: number | undefined;
  let browserExit: DockerProcessExit | undefined;
  const runtimeId = randomUUID();
  const networkName = `${PRIVACY_NETWORK_PREFIX}${runtimeId}`;
  const proxyName = `${PRIVACY_PROXY_PREFIX}${runtimeId}`;
  const browserName = `${PRIVACY_BROWSER_PREFIX}${runtimeId}`;
  let networkMayExist = false;
  let proxyMayExist = false;
  let browserMayExist = false;
  let result: PublicAuditV2BrowserRunResult | undefined;
  let operationError: unknown;
  let browserTimedOut = false;
  const profileLines = new Map<PerformanceBudgetProfile, PublicAuditV2PerformanceProfileLine>();
  try {
    networkMayExist = true;
    await runDocker(dockerBinary, ["network", "create", "--internal", "--label", "io.desarrolloseguro.role=ephemeral-privacy", networkName], undefined, signal, undefined, undefined, undefined, dockerSocketPath);
    proxyMayExist = true;
    await runDocker(dockerBinary, privacyEgressProxyArguments(proxyName, brokerNetwork, privacyEgressImage, input.budget.maxReceivedBytes), undefined, signal, DOCKER_PROXY_OUTPUT_MAX_BYTES, false, undefined, dockerSocketPath);
    await runDocker(dockerBinary, ["network", "connect", "--alias", "privacy-egress", networkName, proxyName], undefined, signal, undefined, undefined, undefined, dockerSocketPath);
    await waitForPrivacyProxy({ dockerBinary, dockerSocketPath, containerName: proxyName, signal }, runDocker);

    browserMayExist = true;
    browserStartedAt = performance.now();
    const browserArguments = publicAuditV2BrowserArguments(browserName, networkName, privacyBrowserImage, PUBLIC_AUDIT_V2_PRIVACY_EGRESS_PROXY_URL, options.forwardedFlags);
    let text: string;
    try {
      // Las líneas de progreso V2 se reenvían en curso; una línea inválida corta la ejecución como fallo del navegador.
      const forwardPhase = onPhase === undefined ? undefined : (line: string) => onPhase(parsePublicAuditV2BrowserProgressLine(line, input.requestId));
      text = await runDockerProcess({
        dockerBinary, dockerSocketPath, args: browserArguments, input: serializedInput, signal,
        maxOutputBytes: PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES, allowNonZeroExit: true,
        timeoutMs: PRIVACY_BROWSER_COMMAND_TIMEOUT_MS, onPublicAuditV2Progress: forwardPhase,
        onExit: (exit) => { browserExit = exit; },
        onRuntimeDiagnostic: input.performance !== true ? undefined : (event) => {
          if (event.type === "public_audit_v2_performance_profile") profileLines.set(event.profile, event);
        },
        classifyFailure: classifyDockerCommandFailure, onCommandFailure: writeLabDockerFailureDiagnostic,
      });
    } catch (error) {
      browserEndedAt = performance.now();
      browserTimedOut = error instanceof Error && error.message === "docker_command_timeout";
      throw mapBrowserRunError(error, signal);
    }
    browserEndedAt = performance.now();
    const proxyStats = await stopPrivacyProxyAndReadStats({ dockerBinary, dockerSocketPath, containerName: proxyName, signal }, runDocker);
    if (proxyStats !== null && (proxyStats.budgetExceeded || proxyStats.receivedBytes > input.budget.maxReceivedBytes)) {
      throw new PublicAuditV2BrowserRunFailedError(["proxy_budget_exceeded"]);
    }
    if (text.trim().length === 0) throw new PublicAuditV2BrowserRunFailedError(["browser_run_failed"]);
    const failureCodes = readPublicAuditV2BrowserRunFailureText(text);
    if (failureCodes) throw new PublicAuditV2BrowserRunFailedError(failureCodes);
    // Sin estadísticas no consta que el proxy no cortara la carga: las filas medidas no valen; una observación sí, marcada.
    if (proxyStats === null && (input.performance === true || input.accessibility === true)) {
      throw new PublicAuditV2BrowserRunFailedError(["proxy_stats_unavailable"]);
    }
    // La entrada `performance` produce dos filas de rendimiento; cualquier otra, una observación validada frente a la petición.
    result = input.performance === true
      ? parsePublicAuditV2PerformanceRunOutputText(text, { requestId: input.requestId }).performanceMeasurements
      : input.accessibility === true
        ? parsePublicAuditV2AccessibilityRunOutputText(text, { requestId: input.requestId }).accessibilityMeasurements
        : parsePublicAuditV2BrowserRunOutputText(text, {
        requestId: input.requestId,
        targetUrl: input.targetUrl,
        afterReject: input.afterReject === true,
        cookieless: input.cookieless === true,
        legitimateInterestOptions: input.legitimateInterestOptions === true,
        consentStage: input.consentStage === true,
        visualEvidence: input.visualEvidence === true,
        clarityEvidence: input.clarityEvidence === true,
        transparency: input.transparency === true,
      }).observation;
    const rejected = proxyStats?.rejectedConnections ?? 0;
    if (rejected > 0) {
      process.stderr.write(`${JSON.stringify({
        type: "privacy_proxy_connections_rejected", rejectedConnections: rejected, kind: requestKindOf(input),
        requestId: input.requestId, ...(input.jobId === undefined ? {} : { jobId: input.jobId }),
      })}\n`);
    }
    // Rendimiento y accesibilidad son filas, no una observación: quedan solo anotadas arriba.
    if (input.performance !== true && input.accessibility !== true && (proxyStats === null || rejected > 0)) {
      result = withUnverifiedEgress(result as PublicAuditV2BrowserObservation, rejected > 0);
    }
  } catch (error) {
    operationError = error;
  }

  const cleanupStartedAt = performance.now();
  const removeNamed = (name: string) => removeContainer(dockerBinary, name, dockerSocketPath, "executor_container_cleanup", diagnostic, runDocker);
  const cleanupFailed = await runRuntimeCleanupStages([
    [...(browserMayExist ? [() => removeNamed(browserName)] : []), ...(proxyMayExist ? [() => removeNamed(proxyName)] : [])],
    networkMayExist ? [() => removeNetwork(dockerBinary, networkName, dockerSocketPath, diagnostic, runDocker)] : [],
  ]);

  const finishedAt = performance.now();
  writePublicAuditV2RequestEvent(requestEventOf({
    input,
    exit: browserExit,
    timings: { startedAt, browserStartedAt, browserEndedAt, cleanupStartedAt, finishedAt },
    parseCode: operationError !== undefined ? parseCodeOf(operationError) : cleanupFailed || result === undefined ? "runtime_error" : "ok",
    observed: operationError === undefined && !cleanupFailed && result !== undefined,
  }));
  if (input.performance === true) {
    writePerformanceProfileLines(input, profileLines, operationError === undefined && !cleanupFailed && result !== undefined ? null : {
      failureCode: performanceRunFailureCodeOf(operationError, signal),
      errorClass: browserTimedOut ? "timeout" : null,
      elapsedMs: browserStartedAt === undefined ? null : Math.round((browserEndedAt ?? finishedAt) - browserStartedAt),
    });
  }
  if (operationError !== undefined) throw operationError;
  if (cleanupFailed || result === undefined) throw new PublicAuditV2BrowserRunFailedError(["cleanup_failed"]);
  return result;
}

/** Causa de una ejecución de rendimiento fallida entera: sin error de operación, lo que falló fue la limpieza. */
function performanceRunFailureCodeOf(error: unknown, signal: AbortSignal): string {
  if (error === undefined) return "cleanup_failed";
  if (signal.aborted) return "request_aborted";
  if (error instanceof PublicAuditV2BrowserRunFailedError) return error.codes[0] ?? "runtime_failed";
  if (error instanceof PublicAuditV2BrowserContractError) return error.issues[0] ?? "runtime_failed";
  return "runtime_failed";
}

/**
 * Una línea por perfil fallido o parcial en el registro del coordinador: la del ejecutor si la escribió y, si falló la
 * ejecución entera sin ella, una `run_failed` con el tiempo y el límite del contenedor. Nunca lanza.
 */
function writePerformanceProfileLines(
  input: PublicAuditV2BrowserRunInput,
  lines: ReadonlyMap<PerformanceBudgetProfile, PublicAuditV2PerformanceProfileLine>,
  runFailure: { failureCode: string; errorClass: "timeout" | null; elapsedMs: number | null } | null,
): void {
  try {
    for (const profile of PERFORMANCE_BUDGET_PROFILES) {
      const line = lines.get(profile) ?? (runFailure === null ? undefined : {
        type: "public_audit_v2_performance_profile", profile, code: "run_failed", failureCode: runFailure.failureCode,
        errorClass: runFailure.errorClass, budgetDimension: null, elapsedMs: runFailure.elapsedMs,
        limitMs: PRIVACY_BROWSER_COMMAND_TIMEOUT_MS,
      });
      if (line === undefined) continue;
      process.stderr.write(`${JSON.stringify({ ...line, requestId: input.requestId, ...(input.jobId === undefined ? {} : { jobId: input.jobId }) })}\n`);
    }
  } catch {
    // El diagnóstico no debe cambiar el resultado de la petición.
  }
}

/** Escritor del evento por petición V2 (stderr, una línea). Un fallo del escritor no cambia la petición. */
const writePublicAuditV2RequestEvent = createPublicAuditV2CoordinatorRequestWriter();

/** Añade los identificadores de la petición a cada diagnóstico de la operación V2 (sin contenido). */
function withRequestIdentity(write: RuntimeDiagnosticWriter, input: PublicAuditV2BrowserRunInput): RuntimeDiagnosticWriter {
  return (event) => write({ ...event, requestId: input.requestId, ...(input.jobId === undefined ? {} : { jobId: input.jobId }) });
}

/** Código cerrado de cómo terminó la salida: contrato, fallo de ejecución o error interno. */
function parseCodeOf(error: unknown): string {
  if (error instanceof PublicAuditV2BrowserContractError) return error.issues[0] ?? "runtime_error";
  if (error instanceof PublicAuditV2BrowserRunFailedError) return "run_failure";
  return "runtime_error";
}

/** Tipo cerrado de la petición según sus banderas (diagnóstico de tiempos por etapa). */
function requestKindOf(input: PublicAuditV2BrowserRunInput): CoordinatorRequestKind {
  if (input.performance === true) return "performance";
  if (input.accessibility === true) return "accessibility";
  if (input.cookieless === true) return "cookieless";
  if (input.consentStage === true) return "consent_stage";
  if (input.afterReject === true) return "after_reject";
  return "observe";
}

function requestEventOf(options: {
  input: PublicAuditV2BrowserRunInput;
  exit: DockerProcessExit | undefined;
  timings: { startedAt: number; browserStartedAt: number | undefined; browserEndedAt: number | undefined; cleanupStartedAt: number; finishedAt: number };
  parseCode: string;
  observed: boolean;
}): PublicAuditV2CoordinatorRequestEvent {
  const { input, exit, timings, parseCode, observed } = options;
  const browserRunMs = timings.browserStartedAt === undefined ? 0 : (timings.browserEndedAt ?? timings.browserStartedAt) - timings.browserStartedAt;
  return {
    type: "public_audit_v2_coordinator_request",
    requestId: input.requestId,
    ...(input.jobId === undefined ? {} : { jobId: input.jobId }),
    kind: requestKindOf(input),
    exitCode: exit?.exitCode ?? null,
    networkSetupMs: Math.round((timings.browserStartedAt ?? timings.cleanupStartedAt) - timings.startedAt),
    browserRunMs: Math.round(browserRunMs),
    cleanupMs: Math.round(timings.finishedAt - (timings.browserEndedAt ?? timings.cleanupStartedAt)),
    stdoutBytes: exit?.stdoutBytes ?? 0,
    stderrBytes: exit?.stderrBytes ?? 0,
    maxBytes: PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES,
    parseCode,
    outcome: observed ? "observed" : "failed",
  };
}

/** Un corte por señal se conserva; la salida excesiva es un fallo de contrato; el resto, de ejecución. */
function mapBrowserRunError(error: unknown, signal: AbortSignal): unknown {
  if (signal.aborted || (error instanceof Error && error.message === "request_aborted")) return new Error("request_aborted", { cause: error });
  if (error instanceof Error && error.message === "docker_command_output_too_large") {
    return new PublicAuditV2BrowserContractError("output", ["output_too_large"]);
  }
  return new PublicAuditV2BrowserRunFailedError(["browser_run_failed"]);
}

async function runDocker(
  dockerBinary: string,
  args: string[],
  input?: string,
  signal?: AbortSignal,
  maxOutputBytes = MAX_DOCKER_COMMAND_OUTPUT_BYTES,
  allowNonZeroExit = false,
  timeoutMs = DOCKER_COMMAND_TIMEOUT_MS,
  dockerSocketPath = "/var/run/docker.sock",
  acceptNonZeroStderr?: RegExp,
  onProgress?: (event: PublicAuditProgressEvent) => void,
  onRuntimeDiagnostic?: (event: PerformanceRuntimeDiagnostic) => void,
  onPublicAuditV2Progress?: (line: string) => void,
): Promise<string> {
  return runDockerProcess({
    dockerBinary,
    dockerSocketPath,
    args,
    input,
    signal,
    maxOutputBytes,
    allowNonZeroExit,
    timeoutMs,
    acceptNonZeroStderr,
    onProgress,
    onPublicAuditV2Progress,
    onRuntimeDiagnostic,
    classifyFailure: classifyDockerCommandFailure,
    onCommandFailure: writeLabDockerFailureDiagnostic,
  });
}

function writeSafePerformanceRuntimeDiagnostic(event: PerformanceRuntimeDiagnostic): void {
  process.stderr.write(`${JSON.stringify(event)}\n`);
}

function writeLabDockerFailureDiagnostic(command: string | undefined, output: string): void {
  if (!process.env.DS_LAB_RUN_ID) return;
  process.stderr.write(`${JSON.stringify(createLabDockerFailureDiagnostic(command, output))}\n`);
}

/** Con la captura de rastreadores encendida y un run de laboratorio, anota el reconocimiento (T4). Apagada: no escribe nada. */
function writeLabTrackerRecognitionDiagnostic(observation: PrivacyBrowserObservation, enabled: boolean): void {
  if (!enabled || !process.env.DS_LAB_RUN_ID) return;
  const recognitions = recognizeObservationTrackerRequests(observation, { enabled });
  process.stderr.write(`${JSON.stringify({ type: "tracker_recognition", recognitions })}\n`);
}

function writeLabPrivacyObservationDiagnostic(
  observation: PrivacyBrowserObservation,
  proxyStats: PrivacyProxyStats | null,
): void {
  if (!process.env.DS_LAB_RUN_ID) return;
  process.stderr.write(`${JSON.stringify(createLabPrivacyObservationDiagnostic(observation, proxyStats))}\n`);
}
