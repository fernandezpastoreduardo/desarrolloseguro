// Brillo que sigue al cursor sobre las celdas marcadas con data-pointer-glow (lámina v3, .cell).
// Solo con puntero fino (ratón): no actúa en dispositivos táctiles ni con prefers-reduced-motion.
// Todo vive en una IIFE para no declarar nombres globales en los scripts clásicos compartidos.
(function followPointerGlow() {
  const hasFinePointer = typeof window.matchMedia === "function"
    && window.matchMedia("(pointer: fine)").matches;
  const prefersReducedMotion = typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!hasFinePointer || prefersReducedMotion) return;

  document.querySelectorAll("[data-pointer-glow]").forEach((cell) => {
    cell.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const bounds = cell.getBoundingClientRect();
      cell.style.setProperty("--mx", `${event.clientX - bounds.left}px`);
      cell.style.setProperty("--my", `${event.clientY - bounds.top}px`);
    });
  });
})();
