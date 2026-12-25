import type { PublicAuditPerformanceMetricKeyV1 } from "@desarrolloseguro/core/public-audit-performance-measurement-v1";
import type { PerformanceRating } from "../report/blocks/performance-rating.js";

/** Textos provisionales (lenguaje llano) de la valoración de cada cifra; pendientes de revisión del abogado. */
export const PERFORMANCE_RATING_LABELS: Readonly<Record<PerformanceRating, string>> = { good: "Buena", improvable: "Mejorable", poor: "Mala" };

export const PERFORMANCE_RATING_NOTE =
  "Buena, mejorable o mala según los umbrales públicos de Core Web Vitals (web.dev). Es una ayuda para leer la cifra; no cambia la nota.";

/** Dónde se publican los umbrales de cada cifra valorada (dictamen 52: sin enlace no hay valoración). */
export const PERFORMANCE_RATING_SOURCES: readonly { readonly key: PublicAuditPerformanceMetricKeyV1; readonly label: string; readonly href: string }[] = [
  { key: "fcpMs", label: "FCP", href: "https://web.dev/articles/fcp" },
  { key: "lcpMs", label: "LCP", href: "https://web.dev/articles/lcp" },
  { key: "cls", label: "CLS", href: "https://web.dev/articles/cls" },
  { key: "tbtMs", label: "TBT", href: "https://developer.chrome.com/docs/lighthouse/performance/lighthouse-total-blocking-time" },
  { key: "ttfbMs", label: "TTFB", href: "https://web.dev/articles/ttfb" },
];

export const PERFORMANCE_RATING_SOURCES_LABEL = "Umbrales:";

/** Qué significa cada cifra para quien visita la web. */
export const PERFORMANCE_METRIC_MEANING: Readonly<Record<PublicAuditPerformanceMetricKeyV1, string>> = {
  fcpMs: "Cuánto tarda en aparecer lo primero en pantalla.",
  lcpMs: "Cuánto tarda en verse lo principal de la página.",
  cls: "Cuánto se mueve el contenido mientras carga; menos es mejor.",
  tbtMs: "Cuánto rato la página no responde a clics mientras carga.",
  ttfbMs: "Cuánto tarda el servidor en empezar a contestar.",
  transferBytes: "Cuántos datos se descargan para ver la página (sin valoración: no hay umbral público).",
};
