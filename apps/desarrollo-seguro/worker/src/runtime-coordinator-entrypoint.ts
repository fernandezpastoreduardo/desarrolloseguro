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
import { resolvePublicAuditV2BrowserEnabled } from "./public-audit-v2-browser-config.js";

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
  const runner = dependencies.createRunner?.(configuration) ?? createDefaultRuntimeCoordinatorRunner(configuration, browserEnabled);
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
): RuntimeCoordinatorRunner {
  const runner = createDockerRuntimeCoordinatorRunner(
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
  if (!browserEnabled) return runner;
  return withPublicAuditV2BrowserObservation(runner, {
    dockerBinary: configuration.dockerBinary,
    dockerSocketPath: configuration.dockerSocketPath,
    brokerNetwork: configuration.egressNetwork,
    privacyBrowserImage: configuration.privacyBrowserImage,
    privacyEgressImage: configuration.privacyEgressImage,
  });
}

/** Añade la operación V2 con navegador al runner Docker; V1 no cambia. */
function withPublicAuditV2BrowserObservation(
  runner: RuntimeCoordinatorRunner,
  options: PublicAuditV2BrowserObservationOptions,
): RuntimeCoordinatorRunner {
  return {
    ...runner,
    observePublicAuditV2Browser: (input, signal) => runPublicAuditV2BrowserObservation(options, input, signal),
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
