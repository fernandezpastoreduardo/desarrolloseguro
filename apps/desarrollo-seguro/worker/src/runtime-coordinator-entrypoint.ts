import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import type { RuntimeCoordinatorRunner } from "./runtime-coordinator-server.js";
import { listenRuntimeCoordinator } from "./runtime-coordinator-server.js";
import {
  createDockerRuntimeCoordinatorRunner,
  createDockerRuntimeSessionFactory,
  runPublicAuditV2BrowserObservation,
  type PublicAuditV2BrowserObservationOptions,
} from "./docker-runtime-coordinator-runner.js";
import {
  resolveRuntimeCoordinatorConfiguration,
  type RuntimeCoordinatorConfiguration,
} from "./runtime-coordinator-configuration.js";
import { resolvePublicAuditV2TrackerCaptureEnabled } from "./privacy-tracker-capture-config.js";
import {
  resolvePublicAuditV2BrowserCookielessEnabled,
  resolvePublicAuditV2BrowserEnabled,
  resolvePublicAuditV2BrowserRejectEnabled,
  resolvePublicAuditV2ConsentLocatorV2Enabled,
  resolvePublicAuditV2ConsentSecondLayerEnabled,
  resolvePublicAuditV2ConsentNoticeEnabled,
} from "./public-audit-v2-browser-config.js";
import {
  guardPublicAuditV2AfterRejectRequests,
  guardPublicAuditV2CookielessRequests,
} from "./runtime-coordinator-public-audit-v2-browser.js";

type RuntimeCoordinatorServer = Awaited<ReturnType<typeof listenRuntimeCoordinator>>;

type RuntimeCoordinatorStartupDependencies = {
  listen?: typeof listenRuntimeCoordinator;
  createRunner?: (configuration: RuntimeCoordinatorConfiguration) => RuntimeCoordinatorRunner;
};

export async function startRuntimeCoordinator(
  environment: NodeJS.ProcessEnv,
  dependencies: RuntimeCoordinatorStartupDependencies = {},
): Promise<RuntimeCoordinatorServer> {
  const configuration = resolveRuntimeCoordinatorConfiguration(environment);
  const browserEnabled = resolvePublicAuditV2BrowserEnabled(environment);
  const rejectEnabled = resolvePublicAuditV2BrowserRejectEnabled(environment);
  const cookielessEnabled = resolvePublicAuditV2BrowserCookielessEnabled(environment);
  const trackerCaptureEnabled = resolvePublicAuditV2TrackerCaptureEnabled(environment);
  const consentLocatorV2Enabled = resolvePublicAuditV2ConsentLocatorV2Enabled(environment);
  const consentNoticeEnabled = resolvePublicAuditV2ConsentNoticeEnabled(environment);
  const consentSecondLayerEnabled = resolvePublicAuditV2ConsentSecondLayerEnabled(environment);
  const runner = dependencies.createRunner?.(configuration)
    ?? createDefaultRuntimeCoordinatorRunner(configuration, browserEnabled, rejectEnabled, cookielessEnabled, trackerCaptureEnabled, consentLocatorV2Enabled, consentNoticeEnabled, consentSecondLayerEnabled);
  const listen = dependencies.listen ?? listenRuntimeCoordinator;
  return listen(
    {
      socketPath: configuration.socketPath,
      socketUid: configuration.socketUid,
      socketGid: configuration.socketGid,
    },
    runner,
  );
}

/**
 * Runner Docker de producción. La operación V2 con navegador solo se añade con
 * `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true`; con la bandera apagada el runner es exactamente el de V1.
 */
function createDefaultRuntimeCoordinatorRunner(
  configuration: RuntimeCoordinatorConfiguration,
  browserEnabled: boolean,
  rejectEnabled: boolean,
  cookielessEnabled: boolean,
  trackerCaptureEnabled: boolean,
  consentLocatorV2Enabled: boolean,
  consentNoticeEnabled: boolean,
  consentSecondLayerEnabled: boolean,
): RuntimeCoordinatorRunner {
  const runner = createDockerRuntimeCoordinatorRunner(
    createDockerRuntimeSessionFactory({
      executorImage: configuration.executorImage,
      brokerImage: configuration.brokerImage,
      privacyBrowserImage: configuration.privacyBrowserImage,
      privacyEgressImage: configuration.privacyEgressImage,
      privacyTrackerCaptureEnabled: trackerCaptureEnabled,
      dockerBinary: configuration.dockerBinary,
      dockerSocketPath: configuration.dockerSocketPath,
      brokerNetwork: configuration.egressNetwork,
    }),
  );
  if (!browserEnabled) return runner;
  return withPublicAuditV2BrowserObservation(runner, rejectEnabled, cookielessEnabled, {
    dockerBinary: configuration.dockerBinary,
    dockerSocketPath: configuration.dockerSocketPath,
    brokerNetwork: configuration.egressNetwork,
    privacyBrowserImage: configuration.privacyBrowserImage,
    privacyEgressImage: configuration.privacyEgressImage,
    consentLocatorV2Enabled,
    consentNoticeEnabled,
    consentSecondLayerEnabled,
  });
}

/** Añade la operación V2 con navegador al runner Docker; V1 no cambia. */
function withPublicAuditV2BrowserObservation(
  runner: RuntimeCoordinatorRunner,
  rejectEnabled: boolean,
  cookielessEnabled: boolean,
  options: PublicAuditV2BrowserObservationOptions,
): RuntimeCoordinatorRunner {
  const observe = (input: Parameters<typeof runPublicAuditV2BrowserObservation>[1], signal: AbortSignal, onPhase?: Parameters<typeof runPublicAuditV2BrowserObservation>[3]) =>
    runPublicAuditV2BrowserObservation(options, input, signal, onPhase);
  return {
    ...runner,
    observePublicAuditV2Browser: guardPublicAuditV2CookielessRequests(
      guardPublicAuditV2AfterRejectRequests(observe, rejectEnabled),
      cookielessEnabled,
    ),
  };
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
