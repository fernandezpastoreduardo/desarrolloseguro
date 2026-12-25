import {
  PublicAuditV2PerformanceBudgetCounter,
  assertNonNegativeSafeInteger,
} from "./public-audit-v2-performance-budget-counter.js";
import {
  PublicAuditV2PerformanceBudgetInputError,
  type PerformanceBudgetDimension,
  type PerformanceBudgetLimits,
  type PerformanceBudgetProfile,
  type PerformanceProfileUsage,
} from "./public-audit-v2-performance-budget-types.js";

/** Contadores del agregado de la etapa, compartidos por los dos perfiles. Los crea `PublicAuditV2PerformanceStageBudget`. */
export interface PerformanceStageCounters {
  readonly requests: PublicAuditV2PerformanceBudgetCounter;
  readonly receivedBytes: PublicAuditV2PerformanceBudgetCounter;
}

/**
 * Presupuesto de un perfil. Registra peticiones, bytes recibidos y tiempo transcurrido desde el inicio del perfil.
 *
 * - Una cantidad que cabe se admite y se suma; la que no cabe no se suma, el perfil queda excedido y todo registro
 *   posterior se rechaza. El consumo exacto en el tope cabe; un byte o una petición por encima, no.
 * - Un cupo de la etapa agotado también excede el perfil que lo intenta (`stage_requests` o `stage_bytes`).
 * - El tiempo se inyecta: nunca se lee un reloj. Un instante anterior al inicio, no finito o anterior al último
 *   instante observado lanza error. Un instante con más de `profileMaxElapsedMs` de diferencia excede el perfil.
 *
 * Las entradas no válidas lanzan `PublicAuditV2PerformanceBudgetInputError` y no cambian el estado.
 */
export class PublicAuditV2PerformanceProfileBudget {
  private readonly ownRequests: PublicAuditV2PerformanceBudgetCounter;
  private readonly ownReceivedBytes: PublicAuditV2PerformanceBudgetCounter;
  private readonly maxElapsedMs: number;
  private lastObservedMs: number;
  private elapsedMs = 0;
  private exceededFlag: PerformanceBudgetDimension | null = null;

  constructor(
    readonly profile: PerformanceBudgetProfile,
    private readonly startedAtMs: number,
    limits: PerformanceBudgetLimits,
    private readonly stage: PerformanceStageCounters,
  ) {
    assertStartInstant(startedAtMs);
    this.ownRequests = new PublicAuditV2PerformanceBudgetCounter(limits.profileMaxRequests);
    this.ownReceivedBytes = new PublicAuditV2PerformanceBudgetCounter(limits.profileMaxReceivedBytes);
    this.maxElapsedMs = profile === "mobile" ? limits.mobileMaxElapsedMs : limits.profileMaxElapsedMs;
    this.lastObservedMs = startedAtMs;
  }

  /** Cupo agotado, o `null` mientras el perfil no se ha excedido. */
  get exceededDimension(): PerformanceBudgetDimension | null {
    return this.exceededFlag;
  }

  get exceeded(): boolean {
    return this.exceededFlag !== null;
  }

  /** Cuenta una petición. `false` si no cabe en el cupo del perfil o de la etapa, o si el perfil ya está excedido. */
  recordRequest(): boolean {
    if (this.exceeded) return false;
    if (!this.ownRequests.fits(1)) return this.exceed("requests");
    if (!this.stage.requests.fits(1)) return this.exceed("stage_requests");
    this.ownRequests.tryAdd(1);
    this.stage.requests.tryAdd(1);
    return true;
  }

  /** Suma bytes recibidos de una petición terminada. `false` si no caben o si el perfil ya está excedido. */
  recordReceivedBytes(bytes: number): boolean {
    assertNonNegativeSafeInteger(bytes);
    if (this.exceeded) return false;
    if (!this.ownReceivedBytes.fits(bytes)) return this.exceed("receivedBytes");
    if (!this.stage.receivedBytes.fits(bytes)) return this.exceed("stage_bytes");
    this.ownReceivedBytes.tryAdd(bytes);
    this.stage.receivedBytes.tryAdd(bytes);
    return true;
  }

  /**
   * Registra el instante actual (ms, en la misma base que el inicio del perfil). `false` si ya han pasado más de
   * `profileMaxElapsedMs` desde el inicio, o si el perfil ya estaba excedido.
   */
  observeTime(nowMs: number): boolean {
    assertObservedInstant(nowMs, this.startedAtMs, this.lastObservedMs);
    this.lastObservedMs = nowMs;
    this.elapsedMs = nowMs - this.startedAtMs;
    if (this.exceeded) return false;
    if (this.elapsedMs > this.maxElapsedMs) return this.exceed("time");
    return true;
  }

  /** Milisegundos que quedan hasta el tiempo límite en el instante dado, sin cambiar el estado. `0` si ya se ha excedido. */
  remainingTimeMs(nowMs: number): number {
    assertObservedInstant(nowMs, this.startedAtMs, this.startedAtMs);
    if (this.exceeded) return 0;
    return Math.max(0, this.maxElapsedMs - (nowMs - this.startedAtMs));
  }

  /** Consumo admitido del perfil. Devuelve una copia congelada; modificarla no cambia el presupuesto. */
  usage(): PerformanceProfileUsage {
    return Object.freeze({
      requests: this.ownRequests.total,
      receivedBytes: this.ownReceivedBytes.total,
      elapsedMs: this.elapsedMs,
    });
  }

  private exceed(dimension: PerformanceBudgetDimension): false {
    this.exceededFlag = dimension;
    return false;
  }
}

function assertStartInstant(value: number): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new PublicAuditV2PerformanceBudgetInputError("invalid_time", "El inicio del perfil debe ser un instante finito no negativo.");
  }
}

function assertObservedInstant(nowMs: number, startedAtMs: number, lastObservedMs: number): void {
  if (typeof nowMs !== "number" || !Number.isFinite(nowMs)) {
    throw new PublicAuditV2PerformanceBudgetInputError("invalid_time", "El instante observado debe ser finito.");
  }
  if (nowMs < startedAtMs || nowMs < lastObservedMs) {
    throw new PublicAuditV2PerformanceBudgetInputError(
      "time_went_backwards",
      "El instante observado no puede ser anterior al inicio del perfil ni al último instante observado.",
    );
  }
}
