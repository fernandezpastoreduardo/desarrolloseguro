import { RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS } from "./runtime-coordinator-timeouts.js";
import { PUBLIC_AUDIT_V2_STALL_TIMEOUT_MS } from "./public-audit-v2-stall-watch.js";

/** Análisis públicos V2 a la vez (agentic-guidelines/desarrollo-seguro/public-audit-v2-concurrency.md). */
export type PublicAuditV2Concurrency = 1 | 2;

/** La leen el worker y el coordinador. Sin definir vale 1; cualquier valor distinto de 1 o 2 aborta el arranque. */
export function resolvePublicAuditV2Concurrency(environment: NodeJS.ProcessEnv): PublicAuditV2Concurrency {
  const value = environment.DS_PUBLIC_AUDIT_V2_CONCURRENCY;
  if (value === undefined || value === "1") return 1;
  if (value === "2") return 2;
  throw new Error("public_audit_v2_concurrency_invalid");
}

export type PublicAuditV2WaitLimits = {
  busyRetryBudgetMs?: number;
  processorTimeoutMs?: number;
  stallTimeoutMs?: number;
};

/**
 * Con dos análisis, uno puede esperar el slot mientras el otro ejecuta una petición entera: los plazos cubren esa
 * espera. Con uno no cambia ningún plazo.
 */
export function publicAuditV2WaitLimits(concurrency: PublicAuditV2Concurrency): PublicAuditV2WaitLimits {
  if (concurrency === 1) return {};
  return {
    busyRetryBudgetMs: RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
    processorTimeoutMs: concurrency * RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
    stallTimeoutMs: PUBLIC_AUDIT_V2_STALL_TIMEOUT_MS + RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
  };
}
