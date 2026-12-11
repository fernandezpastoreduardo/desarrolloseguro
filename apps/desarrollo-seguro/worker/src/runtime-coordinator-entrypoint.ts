import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import type { RuntimeCoordinatorRunner } from "./runtime-coordinator-server.js";
import { listenRuntimeCoordinator } from "./runtime-coordinator-server.js";
import {
  listenPublicAuditCaptureBridgeServerV1,
  type PublicAuditCaptureBridgeServerV1Options,
  type PublicAuditCaptureSessionOpenInputV1,
} from "./public-audit-capture-bridge-server-v1.js";
import {
  listenPublicAuditCaptureOnlyCoordinatorV1,
  type PublicAuditCaptureOnlyCoordinatorServerOptionsV1,
} from "./public-audit-capture-only-coordinator-server-v1.js";
import { createPublicAuditCaptureOnlyResultRendezvousV1 } from "./public-audit-capture-only-result-rendezvous-v1.js";
import type { PublicAuditCaptureSessionResultV1 } from "./public-audit-capture-session-facts-v1.js";
import { PublicAuditCaptureRendezvousRegistryV1 } from "./public-audit-capture-rendezvous-registry-v1.js";
import { openPublicAuditCaptureBridgeSessionAdapterV1 } from "./public-audit-capture-bridge-session-adapter-v1.js";
import {
  openDockerPublicAuditCaptureSessionDriverV1,
} from "./docker-public-audit-capture-session-driver-opener-v1.js";
import { resolvePinnedPublicIpv4 } from "./privacy-egress-policy.js";
import { runDockerProcess, MAX_DOCKER_COMMAND_OUTPUT_BYTES } from "./docker-process-adapter.js";
import { classifyDockerCommandFailure } from "./runtime-docker-diagnostics.js";
import type { PublicAuditCaptureRuntimeDockerV1 } from "./public-audit-capture-runtime-v1.js";
import {
  createDockerRuntimeCoordinatorRunner,
  createDockerRuntimeSessionFactory,
} from "./docker-runtime-coordinator-runner.js";
import {
  resolveRuntimeCoordinatorConfiguration,
  type RuntimeCoordinatorConfiguration,
} from "./runtime-coordinator-configuration.js";

type RuntimeCoordinatorServer = Awaited<ReturnType<typeof listenRuntimeCoordinator>>;
type CaptureOnlyCoordinatorServer = Awaited<ReturnType<typeof listenPublicAuditCaptureOnlyCoordinatorV1>>;
type CaptureOnlyResultRendezvous = ReturnType<typeof createPublicAuditCaptureOnlyResultRendezvousV1>;

type RuntimeCoordinatorStartupDependencies = {
  listen?: typeof listenRuntimeCoordinator;
  listenCaptureBridge?: typeof listenPublicAuditCaptureBridgeServerV1;
  listenCaptureOnly?: typeof listenPublicAuditCaptureOnlyCoordinatorV1;
  createRunner?: (configuration: RuntimeCoordinatorConfiguration) => RuntimeCoordinatorRunner;
  openCaptureSessionDriver?: typeof openDockerPublicAuditCaptureSessionDriverV1;
  runCaptureDocker?: PublicAuditCaptureRuntimeDockerV1;
  authorizeCaptureHostname?: (hostname: string, signal: AbortSignal) => Promise<void>;
  now?: () => number;
};

export async function startRuntimeCoordinator(
  environment: NodeJS.ProcessEnv,
  dependencies: RuntimeCoordinatorStartupDependencies = {},
): Promise<RuntimeCoordinatorServer> {
  const configuration = resolveRuntimeCoordinatorConfiguration(environment);
  if (configuration.publicAuditCaptureOnly.status === "invalid") {
    throw new Error(configuration.publicAuditCaptureOnly.diagnosticCode);
  }
  const runner = dependencies.createRunner?.(configuration) ??
    createDockerRuntimeCoordinatorRunner(
      createDockerRuntimeSessionFactory({
        executorImage: configuration.executorImage,
        brokerImage: configuration.brokerImage,
        privacyBrowserImage: configuration.privacyBrowserImage,
        privacyEgressImage: configuration.privacyEgressImage,
        dockerBinary: configuration.dockerBinary,
        dockerSocketPath: configuration.dockerSocketPath,
        brokerNetwork: configuration.egressNetwork,
      }),
    );
  const listen = dependencies.listen ?? listenRuntimeCoordinator;
  let bridgeServer: Awaited<ReturnType<typeof listenPublicAuditCaptureBridgeServerV1>> | undefined;
  let captureOnlyServer: CaptureOnlyCoordinatorServer | undefined;
  let rendezvousRegistry: PublicAuditCaptureRendezvousRegistryV1 | undefined;
  const pendingCaptureOnlyResults = configuration.publicAuditCaptureOnly.status === "configured"
    ? new Map<string, CaptureOnlyResultRendezvous>()
    : undefined;
  if (configuration.publicAuditCaptureBridge.status === "configured") {
    rendezvousRegistry = new PublicAuditCaptureRendezvousRegistryV1();
    const listenBridge = dependencies.listenCaptureBridge ?? listenPublicAuditCaptureBridgeServerV1;
    try {
      bridgeServer = await listenBridge(createPublicAuditCaptureBridgeOptions(
        configuration,
        rendezvousRegistry,
        dependencies,
        pendingCaptureOnlyResults,
      ));
    } catch {
      rendezvousRegistry = undefined;
      process.stderr.write("public_audit_capture_bridge_startup_failed\n");
    }
  }

  try {
    if (
      configuration.publicAuditCaptureOnly.status === "configured" &&
      configuration.publicAuditCaptureBridge.status === "configured" &&
      bridgeServer && rendezvousRegistry && pendingCaptureOnlyResults
    ) {
      const listenCaptureOnly = dependencies.listenCaptureOnly ?? listenPublicAuditCaptureOnlyCoordinatorV1;
      try {
        captureOnlyServer = await listenCaptureOnly(createPublicAuditCaptureOnlyCoordinatorOptions(
          configuration,
          rendezvousRegistry,
          pendingCaptureOnlyResults,
        ));
      } catch {
        await bridgeServer.close().catch(() => undefined);
        bridgeServer = undefined;
        rendezvousRegistry = undefined;
        pendingCaptureOnlyResults.clear();
        throw new Error("public_audit_capture_only_startup_failed");
      }
    }
    const genericServer = await listen(
      {
        socketPath: configuration.socketPath,
        socketUid: configuration.socketUid,
        socketGid: configuration.socketGid,
        ...(rendezvousRegistry ? {
          registerPublicAuditCaptureRendezvous: (input) => rendezvousRegistry!.register({
            analysisId: input.analysisId,
            hostname: input.hostname,
            genericRequestId: input.requestId,
            signal: input.signal,
            deadlineAt: input.deadlineAt,
          }),
        } : {}),
      },
      runner,
    );
    let closePromise: Promise<void> | undefined;
    return {
      close: () => {
        closePromise ??= closeCoordinatorServers(genericServer, bridgeServer, captureOnlyServer);
        return closePromise;
      },
    };
  } catch (error) {
    await captureOnlyServer?.close().catch(() => undefined);
    await bridgeServer?.close().catch(() => undefined);
    throw error;
  }
}

function createPublicAuditCaptureBridgeOptions(
  configuration: RuntimeCoordinatorConfiguration,
  rendezvousRegistry: PublicAuditCaptureRendezvousRegistryV1,
  dependencies: RuntimeCoordinatorStartupDependencies,
  pendingCaptureOnlyResults?: Map<string, CaptureOnlyResultRendezvous>,
): PublicAuditCaptureBridgeServerV1Options {
  if (configuration.publicAuditCaptureBridge.status !== "configured") {
    throw new Error("public_audit_capture_bridge_configuration_invalid");
  }
  const bridgeConfiguration = configuration.publicAuditCaptureBridge;
  const openCaptureSessionDriver = dependencies.openCaptureSessionDriver ?? openDockerPublicAuditCaptureSessionDriverV1;
  const runDocker = dependencies.runCaptureDocker ?? runCaptureDockerProcess;
  return {
    socketPath: bridgeConfiguration.socketPath,
    socketUid: bridgeConfiguration.socketUid,
    socketGid: bridgeConfiguration.socketGid,
    rendezvousRegistry,
    authorizeHostname: dependencies.authorizeCaptureHostname ?? authorizePublicHostname,
    ...(pendingCaptureOnlyResults ? {
      onCaptureResult: (result) => resolveCaptureOnlyResult(pendingCaptureOnlyResults, result),
    } : {}),
    createSession: async (input: PublicAuditCaptureSessionOpenInputV1) => {
      const maxAttempts = input.dnsMaxAttempts;
      if (maxAttempts < 1) throw new Error("public_audit_capture_session_facts_invalid");
      const driver = await openCaptureSessionDriver({
        configuration: {
          egressNetwork: configuration.egressNetwork,
          captureImage: configuration.privacyBrowserImage,
          proxyImage: configuration.privacyEgressImage,
          dockerBinary: configuration.dockerBinary,
          dockerSocketPath: configuration.dockerSocketPath,
        },
        runDocker,
        analysisId: input.analysisId,
        runId: input.runId,
        requestId: input.requestId,
        branch: input.scenario,
        maxAttempts,
        hostname: input.hostname,
        targetUrl: input.targetUrl,
        deadlineAt: input.deadlineAt,
        signal: input.signal,
        captureBudget: input.byteBudget,
      });
      const session = await openPublicAuditCaptureBridgeSessionAdapterV1(
        input.hostname,
        input.targetUrl,
        input.signal,
        async (_hostname, _targetUrl, _signal, branch, attempts) => {
          if (branch !== input.scenario || attempts !== maxAttempts) throw new Error("public_audit_capture_session_facts_invalid");
          return driver;
        },
        { analysisId: input.analysisId, runId: input.runId, requestId: input.requestId, hostname: input.hostname },
        input.scenario,
        maxAttempts,
        dependencies.now,
      );
      return session;
    },
  };
}

function createPublicAuditCaptureOnlyCoordinatorOptions(
  configuration: RuntimeCoordinatorConfiguration,
  rendezvousRegistry: PublicAuditCaptureRendezvousRegistryV1,
  pendingResults: Map<string, CaptureOnlyResultRendezvous>,
): PublicAuditCaptureOnlyCoordinatorServerOptionsV1 {
  if (configuration.publicAuditCaptureOnly.status !== "configured") {
    throw new Error("public_audit_capture_only_configuration_invalid");
  }
  return {
    socketPath: configuration.publicAuditCaptureOnly.socketPath,
    socketUid: configuration.publicAuditCaptureOnly.socketUid,
    socketGid: configuration.publicAuditCaptureOnly.socketGid,
    createSession: async (request, signal) => {
      const key = captureOnlyIdentityKey(request);
      if (pendingResults.has(key)) throw new Error("public_audit_capture_only_request_reused");
      const rendezvous = createPublicAuditCaptureOnlyResultRendezvousV1({
        request,
        signal,
        rendezvousRegistry,
      });
      pendingResults.set(key, rendezvous);
      return {
        waitForResult: rendezvous.session.waitForResult,
        close: async () => {
          try {
            await rendezvous.session.close();
          } finally {
            if (pendingResults.get(key) === rendezvous) pendingResults.delete(key);
          }
        },
      };
    },
  };
}

async function resolveCaptureOnlyResult(
  pendingResults: Map<string, CaptureOnlyResultRendezvous>,
  result: PublicAuditCaptureSessionResultV1,
): Promise<void> {
  const rendezvous = pendingResults.get(captureOnlyIdentityKey(result));
  if (!rendezvous) throw new Error("public_audit_capture_only_result_unexpected");
  await rendezvous.resolveCaptureResult(result);
}

function captureOnlyIdentityKey(input: {
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
}): string {
  return JSON.stringify([input.analysisId, input.runId, input.requestId, input.requestedHostname]);
}

async function authorizePublicHostname(hostname: string, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new Error("request_aborted");
  await resolvePinnedPublicIpv4(hostname);
  if (signal.aborted) throw new Error("request_aborted");
}

function runCaptureDockerProcess(
  dockerBinary: string,
  args: string[],
  input?: string,
  signal?: AbortSignal,
  maxOutputBytes = MAX_DOCKER_COMMAND_OUTPUT_BYTES,
  allowNonZeroExit = false,
  timeoutMs = 10_000,
  dockerSocketPath = "/var/run/docker.sock",
  acceptNonZeroStderr?: RegExp,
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
    classifyFailure: classifyDockerCommandFailure,
  });
}

async function closeCoordinatorServers(
  genericServer: RuntimeCoordinatorServer,
  bridgeServer: Awaited<ReturnType<typeof listenPublicAuditCaptureBridgeServerV1>> | undefined,
  captureOnlyServer: CaptureOnlyCoordinatorServer | undefined,
): Promise<void> {
  let failed = false;
  if (captureOnlyServer) {
    try { await captureOnlyServer.close(); } catch { failed = true; }
    try { await bridgeServer?.close(); } catch { failed = true; }
    try { await genericServer.close(); } catch { failed = true; }
  } else {
    try { await genericServer.close(); } catch { failed = true; }
    try { await bridgeServer?.close(); } catch { failed = true; }
  }
  if (failed) throw new Error("runtime_coordinator_shutdown_failed");
}

async function main(): Promise<void> {
  const server = await startRuntimeCoordinator(process.env);
  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    void server.close().then(
      () => {
        process.exitCode = 0;
      },
      () => {
        process.stderr.write("runtime_coordinator_shutdown_failed\n");
        process.exitCode = 1;
      },
    );
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
  await new Promise<void>((resolveWait) => {
    process.once("beforeExit", resolveWait);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main().catch(() => {
    process.stderr.write("runtime_coordinator_startup_failed\n");
    process.exitCode = 1;
  });
}
