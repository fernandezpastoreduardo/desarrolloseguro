import { useEffect, useRef, type RefObject } from "react";

/** Tras un scroll manual, el seguimiento automático espera este tiempo para no arrancar al usuario de su lectura. */
export const MANUAL_SCROLL_GRACE_MS = 3_000;

const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);

/**
 * Mantiene visible la etapa activa: cuando cambia, la desplaza a la vista con `scrollIntoView({ block: "nearest" })`.
 * No mueve el foco del teclado (un cambio de foco repetido interrumpiría a lectores de pantalla y a quien navega
 * con teclado; el anuncio ya lo hace la región aria-live). No desplaza en la primera pintura ni si el usuario
 * ha hecho scroll a mano en los últimos MANUAL_SCROLL_GRACE_MS.
 */
export function useFollowActiveStage(containerRef: RefObject<HTMLElement | null>, activeStage: string | null): void {
  const previousStage = useRef<string | null | undefined>(undefined);
  const lastManualScroll = useRef(Number.NEGATIVE_INFINITY);

  useEffect(() => {
    const mark = () => { lastManualScroll.current = Date.now(); };
    const markKey = (event: KeyboardEvent) => { if (SCROLL_KEYS.has(event.key)) mark(); };
    window.addEventListener("wheel", mark, { passive: true });
    window.addEventListener("touchmove", mark, { passive: true });
    window.addEventListener("keydown", markKey);
    return () => {
      window.removeEventListener("wheel", mark);
      window.removeEventListener("touchmove", mark);
      window.removeEventListener("keydown", markKey);
    };
  }, []);

  useEffect(() => {
    const first = previousStage.current === undefined;
    const changed = previousStage.current !== activeStage;
    previousStage.current = activeStage;
    if (first || !changed || activeStage === null) return;
    if (Date.now() - lastManualScroll.current < MANUAL_SCROLL_GRACE_MS) return;
    const target = containerRef.current?.querySelector<HTMLElement>("[aria-current='step']");
    if (!target || typeof target.scrollIntoView !== "function") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [containerRef, activeStage]);
}
