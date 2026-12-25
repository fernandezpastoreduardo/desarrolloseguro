/** Resultado de intentar llevar la atención a un elemento del informe. */
export type FocusReportTargetResult = "focused" | "not-found";

type FocusReportTargetOptions = {
  readonly doc: Document;
  /** `prefers-reduced-motion: reduce`: el desplazamiento no se anima. */
  readonly reducedMotion: boolean;
};

/**
 * Desplaza el elemento con ese id al inicio de la vista y le da el foco sin volver a desplazar. No toca la URL ni el
 * historial. El elemento es un título: se hace enfocable por programa (`tabindex="-1"`) sin entrar en el orden de tabulación.
 * Si está dentro de un `<details>` cerrado, abre antes esos plegables (nativos y sin estado de React) para que sea visible.
 */
export function focusReportTarget(id: string, { doc, reducedMotion }: FocusReportTargetOptions): FocusReportTargetResult {
  const target = doc.getElementById(id);
  if (target === null) return "not-found";
  openClosedAncestors(target);
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
  target.focus({ preventScroll: true });
  return "focused";
}

/** Cuánto se espera a una tarjeta de los bloques diferidos antes de desistir. */
const TARGET_WAIT_MS = 10_000;

/** Como `focusReportTarget`, pero si el destino aún no está pintado (bloques diferidos) lo espera. */
export function focusReportTargetWhenPresent(id: string, options: FocusReportTargetOptions): void {
  if (focusReportTarget(id, options) === "focused") return;
  const view = options.doc.defaultView;
  if (view === null) return;
  const observer = new view.MutationObserver(() => {
    if (focusReportTarget(id, options) === "focused") stop();
  });
  const timer = view.setTimeout(() => observer.disconnect(), TARGET_WAIT_MS);
  const stop = () => { observer.disconnect(); view.clearTimeout(timer); };
  observer.observe(options.doc.body, { childList: true, subtree: true });
}

function openClosedAncestors(target: HTMLElement): void {
  for (let ancestor = target.parentElement?.closest("details"); ancestor; ancestor = ancestor.parentElement?.closest("details")) {
    if (!ancestor.open) ancestor.open = true;
  }
}

/** Lee la preferencia de movimiento del navegador. */
export function prefersReducedMotion(win: Window): boolean {
  return win.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
