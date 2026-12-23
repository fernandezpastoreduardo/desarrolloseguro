import { useCallback, useEffect, useRef, useState } from "react";
import { PublicAuditV2AdmissionApiError, type PublicAuditV2AdmissionApi, type PublicAuditV2Job } from "./public-audit-v2-admission-api.js";
import {
  applyFailure,
  applySnapshot,
  resumeTracking,
  startTracking,
  type TrackedPublicAuditV2Job,
} from "./public-audit-v2-job-tracking.js";
import { DEFAULT_INITIAL_DELAY_MS, pollDelayMs } from "./public-audit-v2-poll-schedule.js";

export type PublicAuditV2JobLoader = Pick<PublicAuditV2AdmissionApi, "loadJob">;
/** `intervalMs` es la espera inicial (el resto escala con ella); `maxPolls`, un límite opcional de consultas. */
export type PublicAuditV2JobOptions = { intervalMs?: number; maxPolls?: number };

const PERMANENT_ERRORS = ["unavailable", "invalid_response", "invalid_input"];

type PendingLoad = { jobId: string; hostname: string; promise: Promise<PublicAuditV2Job> };

/** Sondea un único trabajo: consulta al montar (una recarga reanuda) y programa la siguiente al terminar la anterior; nada se guarda en el navegador. */
export function usePublicAuditV2Job(
  api: PublicAuditV2JobLoader,
  target: { jobId: string; hostname: string },
  options: PublicAuditV2JobOptions = {},
) {
  const { jobId, hostname } = target;
  const initialMs = options.intervalMs ?? DEFAULT_INITIAL_DELAY_MS;
  const maxPolls = options.maxPolls;
  const [tracked, setTracked] = useState<TrackedPublicAuditV2Job>(() => startTracking(target));
  const [run, setRun] = useState(0);
  const latest = useRef(tracked);
  const apiRef = useRef(api);
  const pending = useRef<PendingLoad | null>(null);

  useEffect(() => {
    apiRef.current = api;
  }, [api]);

  /** Reutiliza la consulta en vuelo del mismo trabajo (StrictMode monta dos veces). */
  const load = useCallback((jobId: string, hostname: string) => {
    const current = pending.current;
    if (current?.jobId === jobId && current.hostname === hostname) return current.promise;
    const promise = apiRef.current.loadJob(hostname, jobId).finally(() => {
      if (pending.current?.promise === promise) pending.current = null;
    });
    pending.current = { jobId, hostname, promise };
    return promise;
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limits = { initialMs, maxPolls };
    const commit = (next: TrackedPublicAuditV2Job) => {
      latest.current = next;
      setTracked(next);
    };
    const poll = async () => {
      let apply: (current: TrackedPublicAuditV2Job) => TrackedPublicAuditV2Job;
      try {
        const job = await load(jobId, hostname);
        apply = (current) => applySnapshot(current, job, limits);
      } catch (error) {
        const permanent = error instanceof PublicAuditV2AdmissionApiError && PERMANENT_ERRORS.includes(error.code);
        apply = (current) => applyFailure(current, permanent, limits);
      }
      // Respuesta tardía (desmontado u otro trabajo): ni estado ni nueva consulta.
      if (cancelled) return;
      const next = apply(latest.current);
      commit(next);
      if (next.tracking === "active") timer = setTimeout(() => void poll(), pollDelayMs(next.unchanged, initialMs));
    };
    if (latest.current.jobId !== jobId || latest.current.hostname !== hostname) commit(startTracking({ jobId, hostname }));
    if (latest.current.tracking === "active") void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [hostname, initialMs, jobId, load, maxPolls, run]);

  const resume = useCallback(() => {
    if (latest.current.tracking !== "stopped") return;
    latest.current = resumeTracking(latest.current);
    setTracked(latest.current);
    setRun((value) => value + 1);
  }, []);

  // Al cambiar de trabajo no se muestra ni por un instante el anterior.
  const sameTarget = tracked.jobId === jobId && tracked.hostname === hostname;
  return { tracked: sameTarget ? tracked : startTracking(target), resume };
}
