import { useEffect, useState } from "react";

export const RESIZE_DEBOUNCE_MS = 120;

// Ancho de la ventana que solo cambia cuando el redimensionado se estabiliza (antirrebote).
export function useDebouncedViewportWidth(delayMs: number = RESIZE_DEBOUNCE_MS): number {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setWidth(window.innerWidth), delayMs);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.clearTimeout(timer);
    };
  }, [delayMs]);
  return width;
}
