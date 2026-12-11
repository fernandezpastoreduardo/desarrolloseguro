import { Pool, type PoolConfig } from "pg";
import {
  resolvePublicAuditWorkerConfigurationV1,
  resolvePublicAuditWorkerPoolConfigV1,
} from "./public-audit-worker-configuration-v1.js";

export type PublicAuditWorkerPoolV1 = Pick<Pool, "query" | "end">;
export type PublicAuditWorkerPoolFactoryV1 = (configuration: PoolConfig) => PublicAuditWorkerPoolV1;

export type PublicAuditWorkerPoolHandleV1 =
  | { status: "disabled" }
  | { status: "enabled"; pool: PublicAuditWorkerPoolV1; close(): Promise<void> };

/** Creates only the dedicated public-audit pool and performs no connection until it is used. */
export function createPublicAuditWorkerPoolV1(
  environment: NodeJS.ProcessEnv,
  createPool: PublicAuditWorkerPoolFactoryV1 = (configuration) => new Pool(configuration),
): PublicAuditWorkerPoolHandleV1 {
  const configuration = resolvePublicAuditWorkerConfigurationV1(environment);
  if (configuration.status === "disabled") return { status: "disabled" };
  const poolConfiguration = resolvePublicAuditWorkerPoolConfigV1(configuration);
  let pool: PublicAuditWorkerPoolV1;
  try {
    pool = createPool(poolConfiguration);
  } catch {
    throw new Error("public_audit_worker_pool_creation_failed");
  }
  return createPoolHandle(pool);
}

function createPoolHandle(pool: PublicAuditWorkerPoolV1): Extract<PublicAuditWorkerPoolHandleV1, { status: "enabled" }> {
  let closePromise: Promise<void> | undefined;
  return {
    status: "enabled",
    pool,
    close() {
      closePromise ??= Promise.resolve().then(() => pool.end()).catch(() => {
        throw new Error("public_audit_worker_pool_close_failed");
      });
      return closePromise;
    },
  };
}
