// Rota dominios de ejemplo en el placeholder de los campos de análisis.
// Nunca escribe en el valor del campo; se detiene para siempre al enfocarlo
// y no se ejecuta con prefers-reduced-motion. Todo vive en una IIFE para no
// declarar nombres globales en los scripts clásicos compartidos.
(function rotateScanPlaceholders() {
  const EXAMPLE_DOMAINS = ["tu-web.example", "tienda.example", "blog.example"];
  const INTERVAL_MS = 2800;
  const prefersReducedMotion = typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReducedMotion) return;

  const fields = document.querySelectorAll(".home-scan-form__input");
  fields.forEach((field) => {
    let index = 0;
    const timer = window.setInterval(() => {
      index = (index + 1) % EXAMPLE_DOMAINS.length;
      field.placeholder = EXAMPLE_DOMAINS[index];
    }, INTERVAL_MS);
    field.addEventListener("focus", () => window.clearInterval(timer), { once: true });
  });
})();
