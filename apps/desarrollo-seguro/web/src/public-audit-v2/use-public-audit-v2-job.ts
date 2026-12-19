import { useCallback, useEffect, useRef, useState } from "react";
import { PublicAuditV2AdmissionApiError, type PublicAuditV2AdmissionApi } from "./public-audit-v2-admission-api.js";
import {
  applyFailure,
  applySnapshot,
  resumeTracking,
  startTracking,
  type TrackedPublicAuditV2Job,
} from "./public-audit-v2-job-tracking.js";

export type PublicAuditV2JobLoader = Pick<PublicAuditV2AdmissionApi, "loadJob">;
export type PublicAuditV2JobOptions = { intervalMs?: number; maxPolls?: number };

const DEFAULT_INTERVAL_MS = 5_000;
const DEFAULT_MAX_POLLS = 120;
const PERMANENT_ERRORS = ["unavailable", "invalid_response", "invalid_input"];

/** Sondea un único trabajo: consulta al montar (una recarga reanuda) y luego cada intervalo; nada se guarda en el navegador. */
export function usePublicAuditV2Job(
  api: PublicAuditV2JobLoader,
  target: { jobId: string; hostname: string },
  options: PublicAuditV2JobOptions = {},
) {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
  const [tracked, setTracked] = useState<TrackedPublicAuditV2Job>(() => startTracking(target));
  const inFlight = useRef(false);
  const active = tracked.tracking === "active";

  const poll = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const job = await api.loadJob(target.hostname, target.jobId);
      setTracked((current) => applySnapshot(current, job, maxPolls));
    } catch (error) {
      const permanent = error instanceof PublicAuditV2AdmissionApiError && PERMANENT_ERRORS.includes(error.code);
      setTracked((current) => applyFailure(current, permanent, maxPolls));
    } finally {
      inFlight.current = false;
    }
  }, [api, maxPolls, target.hostname, target.jobId]);

  useEffect(() => {
    if (!active) return undefined;
    void poll();
    const timer = setInterval(() => void poll(), intervalMs);
    return () => clearInterval(timer);
  }, [active, intervalMs, poll]);

  const resume = useCallback(() => setTracked(resumeTracking), []);

  return { tracked, resume };
}
