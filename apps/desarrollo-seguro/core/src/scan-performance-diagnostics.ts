const PERFORMANCE_DIAGNOSTIC_FIELDS = [
  ["fcpMs", "FCP"],
  ["speedIndexMs", "Speed Index"],
  ["lcpMs", "LCP"],
  ["cls", "CLS"],
  ["tbtMs", "TBT"],
  ["ttfbMs", "TTFB"],
  ["transferBytes", "bytes transferidos"],
  ["score", "puntuación"],
] as const;

const PERFORMANCE_DIAGNOSTIC_LABELS: Readonly<Record<string, string>> = {
  observation_budget_exhausted: "se agotó el presupuesto de observación",
  observation_stopped_early: "la observación se detuvo antes de completar el perfil",
  request_budget_exceeded: "se superó el presupuesto de solicitudes",
  required_measurement_missing: "faltan mediciones requeridas",
  browser_timeout: "se agotó el tiempo de espera del navegador",
  browser_observation_error: "falló la observación del navegador",
};

/** Projects allowlisted browser diagnostics into safe, profile-ordered summaries. */
export function getPerformanceDiagnosticSummaries(
  evidence: Record<string, boolean | number | string>,
): string[] {
  return (["mobile", "desktop"] as const).flatMap((profile) => {
    const code = evidence[`${profile}DiagnosticCode`];
    if (typeof code !== "string") return [];

    const label = profile === "mobile" ? "Móvil" : "Escritorio";
    const mask = Number(evidence[`${profile}MissingMetricsMask`] ?? 0);
    const missingMetrics = PERFORMANCE_DIAGNOSTIC_FIELDS.flatMap(([, metric], index) =>
      (mask & (1 << index)) !== 0 ? [metric] : []);
    const detail = code === "required_measurement_missing" && missingMetrics.length > 0
      ? `faltan ${missingMetrics.join(", ")}`
      : PERFORMANCE_DIAGNOSTIC_LABELS[code] ?? "la medición no pudo completarse";
    return [`${label}: ${detail}`];
  });
}
