import type { PerformanceBudgetProfile } from "./public-audit-v2-performance-budget-types.js";

/**
 * Perfiles de medición de rendimiento V2 como datos (tarea 6 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-performance-lab.md, P1 y P2). Sin navegador ni efectos.
 */

/** Etiqueta publicada por perfil (P7): móvil con limitación, escritorio sin ella. */
export type PerformanceCollectorThrottlingLabel = "mobile_slow_4g_cpu4x" | "none";

/** Limitación de red, en los valores de referencia de Lighthouse (P1). */
export type PerformanceCollectorNetworkConditions = {
  readonly latencyMs: number;
  readonly downloadKbps: number;
  readonly uploadKbps: number;
};

/** Limitación de CPU: `rate` 4 significa CPU a un cuarto de velocidad (P1). */
export type PerformanceCollectorCpuThrottling = {
  readonly rate: number;
};

export type PerformanceCollectorProfileSettings = {
  readonly profile: PerformanceBudgetProfile;
  readonly throttlingLabel: PerformanceCollectorThrottlingLabel;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly isMobile: boolean;
  readonly hasTouch: boolean;
  /** `null` si el perfil no limita la red. */
  readonly network: PerformanceCollectorNetworkConditions | null;
  /** `null` si el perfil no limita la CPU. */
  readonly cpu: PerformanceCollectorCpuThrottling | null;
};

/**
 * Perfiles de la etapa. Móvil: viewport 412 × 823 y la limitación de P1 (RTT 150 ms, 1 638,4 kbps de descarga,
 * 750 kbps de subida, CPU ×4). Escritorio: viewport 1350 × 940 sin limitación (P2).
 */
export const PERFORMANCE_COLLECTOR_PROFILES: Readonly<Record<PerformanceBudgetProfile, PerformanceCollectorProfileSettings>> =
  Object.freeze({
    mobile: Object.freeze({
      profile: "mobile",
      throttlingLabel: "mobile_slow_4g_cpu4x",
      viewport: Object.freeze({ width: 412, height: 823 }),
      isMobile: true,
      hasTouch: true,
      network: Object.freeze({ latencyMs: 150, downloadKbps: 1638.4, uploadKbps: 750 }),
      cpu: Object.freeze({ rate: 4 }),
    }),
    desktop: Object.freeze({
      profile: "desktop",
      throttlingLabel: "none",
      viewport: Object.freeze({ width: 1350, height: 940 }),
      isMobile: false,
      hasTouch: false,
      network: null,
      cpu: null,
    }),
  });
