import type { Page } from "playwright";

/**
 * Puerto de la captura visual de Luna (LV2). Separa la lógica de instantes y validación del navegador real: las pruebas
 * unitarias inyectan un puerto simulado y la observación usa el adaptador de Playwright por defecto.
 */

/** Lectura del reloj de la página: `nowMs` y el instante del evento `load` (`null` si aún no ha ocurrido). */
export type LunaVisionLoadTimingV1 = {
  nowMs: number;
  loadEventEndMs: number | null;
};

export type LunaVisionCaptureJpegOptionsV1 = {
  /** Ancho de salida en píxeles; el navegador escala el viewport a este ancho. */
  outputWidthPx: number;
  /** Calidad JPEG de 0 a 100. */
  quality: number;
};

export type LunaVisionCapturePortV1 = {
  /** Espera a `DOMContentLoaded`. Lanza si no se alcanza dentro del plazo. */
  waitForDomContentLoaded(page: Page, timeoutMs: number): Promise<void>;
  /** Lee el reloj de la página y el instante del evento `load`. Solo lectura. */
  readLoadTiming(page: Page): Promise<LunaVisionLoadTimingV1>;
  /** Espera `ms` milisegundos; rechaza si la señal se aborta. */
  delay(ms: number, signal: AbortSignal): Promise<void>;
  /** Captura el viewport de escritorio como JPEG sin metadatos. Lanza si el navegador no puede capturarlo. */
  captureViewportJpeg(page: Page, options: LunaVisionCaptureJpegOptionsV1): Promise<Uint8Array>;
};
