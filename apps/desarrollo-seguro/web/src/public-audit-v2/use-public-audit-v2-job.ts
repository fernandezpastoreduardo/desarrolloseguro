import { useCallback, useEffect, useRef, useState } from "react";
import { PublicAuditV2AdmissionApiError, type PublicAuditV2AdmissionApi } from "./public-audit-v2-admission-api.js";
import {
  applyFailure,
  applySnapshot,
  nextDelayMs,
  resumeTracking,
  startTracking,
  type TrackedPublicAuditV2Job,
} from "./public-audit-v2-job-tracking.js";

export type PublicAuditV2JobLoader = Pick<PublicAuditV2AdmissionApi, "loadJob">;
export type PublicAuditV2JobOptions = { intervalMs?: number; budgetMs?: number };

const DEFAULT_INTERVAL_MS = 5_000;
const DEFAULT_BUDGET_MS = 10 * 60_000;
const PERMANENT_ERRORS = ["unavailable", "invalid_response", "invalid_input"];

/** Sondea un único trabajo: consulta al montar (una recarga reanuda) y luego con espera creciente; nada se guarda en el navegador. */
export function usePublicAuditV2Job(
  api: PublicAuditV2JobLoader,
  target: { jobId: string; hostname: string },
  options: PublicAuditV2JobOptions = {},
) {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const budgetMs = options.budgetMs ?? DEFAULT_BUDGET_MS;
  const [tracked, setTracked] = useState<TrackedPublicAuditV2Job>(() => startTracking(target));
  const inFlight = useRef(false);
  const deadline = useRef(0);
  const { polls, unchangedPolls } = tracked;
  const active = tracked.tracking === "active";

  const poll = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const job = await api.loadJob(target.hostname, target.jobId);
      const expired = Date.now() >= deadline.current;
      setTracked((current) => applySnapshot(current, job, expired));
    } catch (error) {
      const permanent = error instanceof PublicAuditV2AdmissionApiError && PERMANENT_ERRORS.includes(error.code);
      const expired = Date.now() >= deadline.current;
      setTracked((current) => applyFailure(current, permanent, expired));
    } finally {
      inFlight.current = false;
    }
  }, [api, target.hostname, target.jobId]);

  useEffect(() => {
    if (!active) return undefined;
    if (polls === 0) {
      deadline.current = Date.now() + budgetMs;
      void poll();
      return undefined;
    }
    // Cada respuesta aplicada programa la siguiente consulta: no hay solapes. La última cae al cumplirse el plazo.
    const delay = Math.min(nextDelayMs(unchangedPolls, intervalMs), Math.max(deadline.current - Date.now(), 0));
    const timer = setTimeout(() => void poll(), delay);
    return () => clearTimeout(timer);
  }, [active, polls, unchangedPolls, intervalMs, budgetMs, poll]);

  const resume = useCallback(() => setTracked(resumeTracking), []);

  return { tracked, resume };
}
