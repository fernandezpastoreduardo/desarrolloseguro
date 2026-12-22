import { useCallback, useEffect, useRef } from "react";
import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";

/**
 * Pausa entre mostrar el estado final («Superado» en las 7 fases y «Informe listo») y abrir el informe.
 * El usuario pidió «un momento breve» sin cifra: 1500 ms es un valor por defecto pendiente de confirmar.
 * No es una animación, así que `prefers-reduced-motion` no la cambia.
 */
export const FINAL_STATE_HOLD_MS = 1500;

type OpeningInput = {
  jobId: string;
  state: PublicAuditV2Job["state"] | null;
  reportId: string | null;
  onOpen: ((reportId: string) => void) | undefined;
};

/**
 * Abre el informe una sola vez por trabajo. Si la página vio el trabajo en cola o en marcha (transición en vivo),
 * espera `FINAL_STATE_HOLD_MS`; si el trabajo ya estaba terminado al cargar (recarga o enlace antiguo), abre en el
 * acto. Devuelve `openNow`, que abre en el acto y cancela la espera. El temporizador se limpia al desmontar y al
 * cambiar de trabajo.
 */
export function useReportOpening({ jobId, state, reportId, onOpen }: OpeningInput): () => void {
  const seen = useRef<{ jobId: string; live: boolean; opened: boolean }>({ jobId, live: false, opened: false });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ reportId, onOpen });
  latest.current = { reportId, onOpen };

  const clear = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const open = useCallback(() => {
    clear();
    const { reportId: id, onOpen: callback } = latest.current;
    if (seen.current.opened || !callback || id === null) return;
    seen.current.opened = true;
    callback(id);
  }, [clear]);

  useEffect(() => {
    if (seen.current.jobId !== jobId) {
      clear();
      seen.current = { jobId, live: false, opened: false };
    }
    if (state === "queued" || state === "running") seen.current.live = true;
    const finished = state === "complete" || state === "incomplete";
    if (!finished || reportId === null || seen.current.opened || timer.current !== null) return;
    if (seen.current.live) timer.current = setTimeout(open, FINAL_STATE_HOLD_MS);
    else open();
  }, [jobId, state, reportId, open, clear]);

  useEffect(() => clear, [clear]);
  return open;
}
