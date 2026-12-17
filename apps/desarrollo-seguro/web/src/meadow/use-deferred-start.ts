import { useEffect, useState } from "react";

export const ANIMATION_START_DELAY_MS = 1000;

// La hierba y el erizo empiezan a moverse cuando la página ya ha cargado y un breve margen después,
// para no competir con la primera pintura ni con la carga inicial. La posición inicial es estática.
export function useDeferredStart(delayMs: number = ANIMATION_START_DELAY_MS): boolean {
  const [started, setStarted] = useState(false);
  useEffect(() => {
    let timer = 0;
    const schedule = () => {
      timer = window.setTimeout(() => setStarted(true), delayMs);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      window.clearTimeout(timer);
    };
  }, [delayMs]);
  return started;
}
