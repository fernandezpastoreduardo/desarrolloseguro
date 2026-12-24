import type { Pool } from "pg";
import { PostgresPublicAuditJobStore } from "@desarrolloseguro/persistence/public-audit-job-store";
import { PostgresPublicAuditV2ReportStore } from "@desarrolloseguro/persistence/public-audit-v2-report-store";
import {
  createPublicAuditWorkerLoopV2,
  type PublicAuditWorkerLoopDependenciesV2,
} from "./public-audit-worker-loop-v2.js";

type PublicAuditStorePoolV2 = Pick<Pool, "query" | "connect">;
type LoopOptionsV2 = Pick<PublicAuditWorkerLoopDependenciesV2,
  "leaseDurationMs" | "heartbeatIntervalMs" | "processorTimeoutMs" | "stallTimeoutMs" | "cleanupGraceMs" |
  "idleDelayMs" | "errorDelayMs" | "sleep" | "onDiagnostic">;

export type PublicAuditWorkerCompositionConfigurationV2 = {
  enabled: boolean;
};

export type PublicAuditWorkerCompositionDependenciesV2 = {
  pool?: PublicAuditStorePoolV2;
  createProcessor?: PublicAuditWorkerLoopDependenciesV2["createProcessor"];
  createJobStore?: (pool: PublicAuditStorePoolV2) => PublicAuditWorkerLoopDependenciesV2["jobStore"];
  createReportStore?: (pool: PublicAuditStorePoolV2) => PublicAuditWorkerLoopDependenciesV2["reportStore"];
  createLoop?: (dependencies: PublicAuditWorkerLoopDependenciesV2) => Pick<ReturnType<typeof createPublicAuditWorkerLoopV2>, "run">;
  loopOptions?: LoopOptionsV2;
};

/** Composes only public queue/report adapters with the V2 loop; caller owns the shared pool. */
export function createPublicAuditWorkerCompositionV2(
  configuration: PublicAuditWorkerCompositionConfigurationV2,
  dependencies: PublicAuditWorkerCompositionDependenciesV2 = {},
): Pick<ReturnType<typeof createPublicAuditWorkerLoopV2>, "run"> | null {
  validateConfiguration(configuration, dependencies);
  if (!configuration.enabled) return null;

  const pool = dependencies.pool!;
  const jobStore = (dependencies.createJobStore ?? ((value) => new PostgresPublicAuditJobStore(value)))(pool);
  const reportStore = (dependencies.createReportStore ?? ((value) => new PostgresPublicAuditV2ReportStore(value)))(pool);
  const loop = (dependencies.createLoop ?? createPublicAuditWorkerLoopV2)({
    ...dependencies.loopOptions,
    jobStore,
    reportStore,
    createProcessor: dependencies.createProcessor!,
  });
  return Object.freeze({ run: (signal: AbortSignal) => loop.run(signal) });
}

function validateConfiguration(
  configuration: PublicAuditWorkerCompositionConfigurationV2,
  dependencies: PublicAuditWorkerCompositionDependenciesV2,
): void {
  if (!isRecord(configuration) || !hasExactKeys(configuration, ["enabled"]) ||
      typeof configuration.enabled !== "boolean" || !isRecord(dependencies) ||
      !hasOnlyKeys(dependencies, ["pool", "createProcessor", "createJobStore", "createReportStore", "createLoop", "loopOptions"])) invalid();
  if (!configuration.enabled) return;
  if (!dependencies.pool || typeof dependencies.pool.query !== "function" ||
      typeof dependencies.createProcessor !== "function" ||
      dependencies.createJobStore !== undefined && typeof dependencies.createJobStore !== "function" ||
      dependencies.createReportStore !== undefined && typeof dependencies.createReportStore !== "function" ||
      dependencies.createLoop !== undefined && typeof dependencies.createLoop !== "function" ||
      dependencies.loopOptions !== undefined && !isRecord(dependencies.loopOptions)) invalid();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function invalid(): never {
  throw new Error("public_audit_worker_composition_v2_configuration_invalid");
}
