// Revelado de secciones al hacer scroll (T7, SPEC §4.3 y §4.5). Marca con js-reveal la raíz <html>
// y, cuando un elemento [data-reveal] entra en pantalla, añade is-visible y deja de observarlo.
// Solo actúa si hay IntersectionObserver y no se pide reduced-motion: sin JS o con esa preferencia
// todo el contenido queda visible desde el inicio. Todo vive en una IIFE para no declarar nombres globales.
(function revealOnScroll() {
  const prefersReducedMotion = typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReducedMotion || !("IntersectionObserver" in window)) return;

  const targets = document.querySelectorAll("[data-reveal]");
  if (targets.length === 0) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
    });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });

  document.documentElement.classList.add("js-reveal");
  targets.forEach((target) => observer.observe(target));
})();
