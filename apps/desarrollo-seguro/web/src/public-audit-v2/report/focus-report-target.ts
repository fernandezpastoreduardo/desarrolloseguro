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
 */
export function focusReportTarget(id: string, { doc, reducedMotion }: FocusReportTargetOptions): FocusReportTargetResult {
  const target = doc.getElementById(id);
  if (target === null) return "not-found";
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
  target.focus({ preventScroll: true });
  return "focused";
}

/** Lee la preferencia de movimiento del navegador. */
export function prefersReducedMotion(win: Window): boolean {
  return win.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
