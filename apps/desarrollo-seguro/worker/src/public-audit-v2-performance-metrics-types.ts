/**
 * Entradas planas de la medición de rendimiento V2 (tarea 3 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-performance-lab.md). Son los datos ya recogidos de los
 * observadores del navegador; este módulo no toca el navegador ni Playwright.
 *
 * Los valores llegan de una página ajena, así que cada módulo los valida en tiempo de ejecución (fail-closed).
 */

/** Entrada de `paint` (`first-contentful-paint` u otros nombres, que se ignoran). Tiempos en ms desde el inicio. */
export type PublicAuditV2PaintEntryInput = {
  name: string;
  startTime: number;
};

/** Candidato de `largest-contentful-paint`. */
export type PublicAuditV2LargestContentfulPaintEntryInput = {
  startTime: number;
};

/** Entrada de `layout-shift`. Los cambios con `hadRecentInput` se ignoran en CLS. */
export type PublicAuditV2LayoutShiftEntryInput = {
  startTime: number;
  value: number;
  hadRecentInput: boolean;
};

/** Entrada de `longtask`. */
export type PublicAuditV2LongTaskEntryInput = {
  startTime: number;
  duration: number;
};

/** Entrada de navegación (`PerformanceNavigationTiming`): solo los dos instantes que necesita TTFB. */
export type PublicAuditV2NavigationEntryInput = {
  startTime: number;
  responseStart: number;
};

/** Petición terminada con los bytes realmente recibidos (cabeceras y cuerpo), los que cuenta el cupo. */
export type PublicAuditV2FinishedRequestInput = {
  receivedBytes: number;
};

/** Todas las entradas que necesita el agregador, más el instante de `load` de la navegación. */
export type PublicAuditV2PerformanceMetricsInput = {
  loadEventEndMs: number;
  paints: readonly PublicAuditV2PaintEntryInput[];
  largestContentfulPaints: readonly PublicAuditV2LargestContentfulPaintEntryInput[];
  layoutShifts: readonly PublicAuditV2LayoutShiftEntryInput[];
  longTasks: readonly PublicAuditV2LongTaskEntryInput[];
  navigations: readonly PublicAuditV2NavigationEntryInput[];
  finishedRequests: readonly PublicAuditV2FinishedRequestInput[];
};

/**
 * Forma de las métricas de `public-audit-performance-measurement-v1` (claves de P7). Cada valor es número cuando
 * se puede calcular y `null` cuando la entrada falta o es inválida. El núcleo no se importa desde aquí porque el
 * contrato no está en el índice raíz de `@desarrolloseguro/core`.
 */
export type PublicAuditV2PerformanceMetrics = {
  fcpMs: number | null;
  lcpMs: number | null;
  tbtMs: number | null;
  cls: number | null;
  ttfbMs: number | null;
  transferBytes: number | null;
};
