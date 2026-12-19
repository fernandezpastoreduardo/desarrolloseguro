import type { PerformanceCollectorProfileSettings } from "./public-audit-v2-performance-collector-profiles.js";

/**
 * Contratos mínimos entre el colector y el navegador (tarea 6). El colector solo conoce estas interfaces; el
 * adaptador de Playwright (`public-audit-v2-performance-collector-playwright.ts`) las implementa y en pruebas se
 * usan dobles.
 */

/** Cupo de peticiones: el adaptador pregunta antes de servir cada petición. `false` bloquea la petición. */
export interface PerformanceRequestSink {
  countRequest(): boolean;
}

/** Cupo de bytes: el adaptador informa de cada petición terminada. `false` indica que el cupo se agotó. */
export interface PerformanceByteSink {
  recordReceivedBytes(bytes: number): boolean;
}

export type PerformanceProfileSessionOptions = {
  readonly settings: PerformanceCollectorProfileSettings;
  /** Hostname normalizado del objetivo: distingue propio de tercero en la puerta de peticiones. */
  readonly targetHostname: string;
  readonly requests: PerformanceRequestSink;
  readonly bytes: PerformanceByteSink;
};

/** Lectura cruda de la página, sin validar. `byteCountsComplete` es `false` si algún recuento de bytes falló. */
export type PerformanceCaptureReading = {
  readonly raw: unknown;
  readonly byteCountsComplete: boolean;
};

/** Sesión de un perfil: un contexto de navegador nuevo, cerrado siempre por el colector. */
export interface PerformanceProfileSession {
  /** Aplica la limitación del perfil antes de navegar. */
  applyThrottling(): Promise<void>;
  /** Navega hasta el evento `load`. Lanza si falla o si se supera `timeoutMs`. */
  navigate(url: string, timeoutMs: number): Promise<void>;
  /** Espera sin interactuar con la página. */
  waitMs(ms: number): Promise<void>;
  /** Lee las entradas observadas. Espera antes los recuentos de bytes pendientes. */
  readCapture(): Promise<PerformanceCaptureReading>;
  /** Cierra el contexto. Debe poder llamarse una sola vez; lanza si el cierre falla. */
  close(): Promise<void>;
}

/** Abre sesiones de perfil. Una sesión por medición: contexto limpio nuevo. */
export interface PerformanceSessionPort {
  openProfileSession(options: PerformanceProfileSessionOptions): Promise<PerformanceProfileSession>;
}
