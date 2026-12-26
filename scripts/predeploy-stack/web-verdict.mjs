// Veredicto de un análisis visto desde la web: solo vale un informe completo, pintado y sin errores de página.
export function verdictOf({ job, report, pageErrors }) {
  if (job?.state === "incomplete") return { ok: false, failure: "job_incomplete" };
  if (report === null) return { ok: false, failure: "report_missing" };
  if (report.status !== "complete") return { ok: false, failure: "report_incomplete" };
  if (pageErrors.length > 0) return { ok: false, failure: "page_errors" };
  return { ok: true };
}
