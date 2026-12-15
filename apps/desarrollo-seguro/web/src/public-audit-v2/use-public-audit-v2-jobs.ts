import { useCallback, useEffect, useRef, useState } from "react";
import {
  PublicAuditV2AdmissionApiError,
  type PublicAuditV2AdmissionApi,
} from "./public-audit-v2-admission-api.js";
import type { TrackedPublicAuditV2Job } from "./public-audit-v2-job-presenter.js";

export type PublicAuditV2JobsApi = Pick<PublicAuditV2AdmissionApi, "requestAnalysis" | "loadJob">;
export type SubmitResult = { ok: true } | { ok: false; message: string };
export type PublicAuditV2JobsOptions = { intervalMs?: number; maxPolls?: number };

const DEFAULT_INTERVAL_MS = 5_000;
const DEFAULT_MAX_POLLS = 120;

/** Keeps this session's analyses in memory and polls the active ones; nothing is stored in the browser. */
export function usePublicAuditV2Jobs(api: PublicAuditV2JobsApi, options: PublicAuditV2JobsOptions = {}) {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
  const [jobs, setJobs] = useState<TrackedPublicAuditV2Job[]>([]);
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;
  const inFlight = useRef(new Set<string>());
  const hasActive = jobs.some((job) => job.tracking === "active");

  const update = useCallback((jobId: string, change: (job: TrackedPublicAuditV2Job) => TrackedPublicAuditV2Job) => {
    setJobs((current) => current.map((job) => (job.jobId === jobId ? change(job) : job)));
  }, []);

  const poll = useCallback(async (tracked: TrackedPublicAuditV2Job) => {
    if (inFlight.current.has(tracked.jobId)) return;
    inFlight.current.add(tracked.jobId);
    try {
      const job = await api.loadJob(tracked.hostname, tracked.jobId);
      const finished = job.state === "complete" || job.state === "incomplete" || job.state === "failed";
      update(tracked.jobId, (current) => {
        const polls = current.polls + 1;
        return {
          ...current, job, state: job.state, polls,
          tracking: finished ? "finished" : polls >= maxPolls ? "stopped" : "active",
        };
      });
    } catch (error) {
      const permanent = error instanceof PublicAuditV2AdmissionApiError &&
        (error.code === "unavailable" || error.code === "invalid_response" || error.code === "invalid_input");
      update(tracked.jobId, (current) => {
        const polls = current.polls + 1;
        return { ...current, polls, tracking: permanent ? "error" : polls >= maxPolls ? "stopped" : "active" };
      });
    } finally {
      inFlight.current.delete(tracked.jobId);
    }
  }, [api, maxPolls, update]);

  useEffect(() => {
    if (!hasActive) return undefined;
    const timer = setInterval(() => {
      for (const job of jobsRef.current) if (job.tracking === "active") void poll(job);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [hasActive, intervalMs, poll]);

  const submit = useCallback(async (hostname: string): Promise<SubmitResult> => {
    try {
      const admitted = await api.requestAnalysis(hostname);
      setJobs((current) => current.some((job) => job.jobId === admitted.jobId)
        ? current
        : [{ hostname: admitted.hostname, jobId: admitted.jobId, state: admitted.state, job: null, tracking: "active", polls: 0 }, ...current]);
      return { ok: true };
    } catch (error) {
      return { ok: false, message: describeAdmissionError(error) };
    }
  }, [api]);

  const resume = useCallback((jobId: string) => {
    update(jobId, (job) => (job.tracking === "stopped" ? { ...job, tracking: "active", polls: 0 } : job));
  }, [update]);

  return { jobs, submit, resume };
}

export function describeAdmissionError(error: unknown): string {
  const code = error instanceof PublicAuditV2AdmissionApiError ? error.code : "http_error";
  switch (code) {
    case "invalid_input": return "Escribe un dominio público válido.";
    case "unavailable": return "El análisis V2 todavía no está disponible.";
    case "capacity": return "Hay demasiados análisis en cola. Inténtalo de nuevo en unos minutos.";
    case "domain_unavailable": return "Este dominio no admite análisis.";
    case "rate_limited": return "Has hecho demasiadas solicitudes. Espera un momento.";
    default: return "No se pudo solicitar el análisis. Inténtalo de nuevo.";
  }
}
