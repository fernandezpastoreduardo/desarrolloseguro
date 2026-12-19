/**
 * Script de observación que se instala en la página antes de cualquier script suyo (tarea 6, punto c de la petición:
 * PerformanceObserver de paint, LCP, layout-shift, longtask y navegación). Solo recoge entradas en memoria y expone
 * una función de lectura; no envía nada fuera de la página ni toca el DOM.
 *
 * Los tipos observados se registran solo si `observe` tiene éxito. Así, un navegador sin soporte de algún tipo
 * no produce una lista vacía que parezca una medición válida: el colector lo detecta por `observedTypes`.
 */
export const PERFORMANCE_CAPTURE_INIT_SCRIPT = `
(() => {
  const buffers = { paint: [], largestContentfulPaint: [], layoutShift: [], longTask: [] };
  const observedTypes = [];
  const observe = (type, bucket) => {
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) buffers[bucket].push(entry);
      }).observe({ type, buffered: true });
      observedTypes.push(type);
    } catch (error) {
      // Sin registro, el tipo queda fuera de observedTypes y el colector lo informa como no soportado.
    }
  };
  observe("paint", "paint");
  observe("largest-contentful-paint", "largestContentfulPaint");
  observe("layout-shift", "layoutShift");
  observe("longtask", "longTask");
  Object.defineProperty(window, "__dsPerformanceCapture", {
    value: () => ({
      observedTypes: observedTypes.slice(),
      paints: buffers.paint.map((entry) => ({ name: entry.name, startTime: entry.startTime })),
      largestContentfulPaints: buffers.largestContentfulPaint.map((entry) => ({ startTime: entry.startTime })),
      layoutShifts: buffers.layoutShift.map((entry) => ({
        startTime: entry.startTime,
        value: entry.value,
        hadRecentInput: entry.hadRecentInput,
      })),
      longTasks: buffers.longTask.map((entry) => ({ startTime: entry.startTime, duration: entry.duration })),
      navigations: performance.getEntriesByType("navigation").map((entry) => ({
        startTime: entry.startTime,
        responseStart: entry.responseStart,
        loadEventEnd: entry.loadEventEnd,
      })),
    }),
  });
})();
`;

/** Expresión que la etapa evalúa en la página tras la ventana de medición. Devuelve `null` si el script no se instaló. */
export const PERFORMANCE_CAPTURE_READ_EXPRESSION =
  "window.__dsPerformanceCapture ? window.__dsPerformanceCapture() : null";
