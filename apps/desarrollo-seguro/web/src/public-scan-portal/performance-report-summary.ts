import type { PublicCheck } from "./public-scan-contract.js";

export function getPerformanceScore(checks: PublicCheck[]): number | null {
  const evidence = checks.find(({ controlId }) => controlId === "DS-QUAL-02")?.evidence;
  if (!evidence) return null;
  for (const profile of ["mobile", "desktop"] as const) {
    const required = [
      `${profile}FcpMs`, `${profile}LcpMs`, `${profile}ClsMilli`, `${profile}TbtMs`,
      `${profile}TtfbMs`, `${profile}TransferBytes`, `${profile}Score`,
    ];
    if (!required.every((key) => typeof evidence[key] === "number" && Number.isFinite(evidence[key]))) {
      return null;
    }
  }
  const mobile = evidence.mobileScore;
  const desktop = evidence.desktopScore;
  if (typeof mobile !== "number" || typeof desktop !== "number") return null;
  return Math.round((mobile + desktop) / 2);
}

export function getPerformanceProfileScore(
  checks: PublicCheck[],
  profile: "mobile" | "desktop",
): number | null {
  const score = checks.find(({ controlId }) => controlId === "DS-QUAL-02")?.evidence?.[`${profile}Score`];
  return typeof score === "number" && Number.isFinite(score) ? score : null;
}

export function getPerformanceProfileEvidenceSummary(
  checks: PublicCheck[],
  profile: "mobile" | "desktop",
): string {
  const evidence = checks.find(({ controlId }) => controlId === "DS-QUAL-02")?.evidence;
  const profileLabel = profile === "mobile" ? "Móvil" : "Escritorio";
  if (!evidence) return `${profileLabel}: sin métricas publicadas`;
  const suffixes = profile === "mobile"
    ? ["FcpMs", "SpeedIndexMs", "LcpMs", "ClsMilli", "TbtMs", "TtfbMs", "TransferBytes", "Score"]
    : ["FcpMs", "LcpMs", "ClsMilli", "TbtMs", "TtfbMs", "TransferBytes", "Score"];
  const metrics = suffixes.flatMap((suffix) => {
    const key = `${profile}${suffix}`;
    const value = evidence[key];
    if (typeof value !== "number" || !Number.isFinite(value)) return [];
    const label = suffix === "FcpMs" ? "FCP"
      : suffix === "SpeedIndexMs" ? "Speed Index"
        : suffix === "LcpMs" ? "LCP"
          : suffix === "ClsMilli" ? "CLS"
            : suffix === "TbtMs" ? "TBT"
              : suffix === "TtfbMs" ? "TTFB"
                : suffix === "TransferBytes" ? "Datos" : "Puntuación";
    return [`${label}: ${formatPerformanceEvidenceValue(value, key)}`];
  });
  const diagnosticCode = evidence[`${profile}DiagnosticCode`];
  const missingMask = evidence[`${profile}MissingMetricsMask`];
  const diagnosticLabels: Record<string, string> = {
    observation_budget_exhausted: "presupuesto de observación agotado",
    observation_stopped_early: "observación detenida antes de tiempo",
    request_budget_exceeded: "límite de solicitudes alcanzado",
    required_measurement_missing: "faltan mediciones obligatorias",
    browser_timeout: "tiempo de espera de Chromium agotado",
    browser_observation_error: "error de observación de Chromium",
  };
  const metricLabels = ["FCP", "Speed Index", "LCP", "CLS", "TBT", "TTFB", "datos transferidos", "puntuación"];
  const missing = typeof missingMask === "number"
    ? metricLabels.filter((_, index) => (missingMask & (1 << index)) !== 0)
    : [];
  const diagnosis = typeof diagnosticCode === "string"
    ? `${diagnosticLabels[diagnosticCode] ?? "falló la observación"}${missing.length ? `; faltan ${missing.join(", ")}` : ""}`
    : null;
  if (metrics.length === 0) return `${profileLabel}: ${diagnosis ?? "sin métricas publicadas"}`;
  return `${profileLabel}: ${metrics.join(" · ")}${diagnosis ? ` · Diagnóstico: ${diagnosis}` : ""}`;
}

export function getPerformanceScoreLabel(score: number | null): string {
  return score === null
    ? "Sin datos suficientes"
    : `${score}/100 · media de móvil y escritorio`;
}

function formatPerformanceEvidenceValue(value: number, key: string): string {
  if (["mobileFcpMs", "mobileSpeedIndexMs", "mobileLcpMs", "mobileTbtMs", "mobileTtfbMs", "desktopFcpMs", "desktopLcpMs", "desktopTbtMs", "desktopTtfbMs"].includes(key)) return `${value} ms`;
  if (key === "mobileClsMilli" || key === "desktopClsMilli") return new Intl.NumberFormat("es-ES", { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(value / 1_000);
  if (key === "mobileTransferBytes" || key === "desktopTransferBytes") return `${new Intl.NumberFormat("es-ES").format(value)} bytes (${formatByteCount(value)})`;
  if (key === "mobileScore" || key === "desktopScore") return `${value}/100`;
  return String(value);
}

function formatByteCount(value: number): string {
  if (value < 1_000) return `${value} bytes`;
  return `${(value / 1_000).toFixed(1)} kB`;
}
