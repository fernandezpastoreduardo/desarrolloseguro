import type { ScanCheck } from "@desarrolloseguro/persistence";
import type { PrivacyBrowserObservation } from "./privacy-browser-observer.js";

const PERFORMANCE_DIAGNOSTIC_FIELDS = [
  "fcpMs", "speedIndexMs", "lcpMs", "cls", "tbtMs", "ttfbMs", "transferBytes", "score",
] as const;

const PERFORMANCE_METRIC_LABELS = {
  fcpMs: "FCP",
  speedIndexMs: "Speed Index",
  lcpMs: "LCP",
  cls: "CLS",
  tbtMs: "TBT",
  ttfbMs: "TTFB",
  transferBytes: "bytes transferidos",
  score: "puntuación",
} as const;

/** Projects the two measured browser profiles into the public performance check. */
export function projectPrivacyPerformanceCheck(
  check: ScanCheck,
  observation: PrivacyBrowserObservation,
): ScanCheck | null {
  if (check.controlId !== "DS-QUAL-02" || !observation.performance) return null;

  const profileEvidence = Object.fromEntries(observation.performance.profiles.flatMap((profile) => {
    const prefix = profile.profile;
    const metricEvidence = [
      [`${prefix}FcpMs`, profile.fcpMs], ...(prefix === "mobile" ? [["mobileSpeedIndexMs", profile.speedIndexMs] as const] : []),
      [`${prefix}LcpMs`, profile.lcpMs],
      [`${prefix}ClsMilli`, profile.cls === null ? null : Math.round(profile.cls * 1_000)],
      [`${prefix}TbtMs`, profile.tbtMs], [`${prefix}TtfbMs`, profile.ttfbMs],
      [`${prefix}TransferBytes`, profile.transferBytes], [`${prefix}Score`, profile.score],
    ].filter(([, value]) => typeof value === "number") as Array<[string, number | string]>;
    if (!profile.diagnostic) return metricEvidence;
    const missingMask = (profile.diagnostic.missingMetrics ?? []).reduce((mask, field) => {
      const index = PERFORMANCE_DIAGNOSTIC_FIELDS.indexOf(field);
      return index < 0 ? mask : mask | (1 << index);
    }, 0);
    return [
      ...metricEvidence,
      [`${prefix}DiagnosticCode`, profile.diagnostic.code],
      [`${prefix}MissingMetricsMask`, missingMask],
    ];
  }));
  if (typeof observation.performance.profiles[0]?.score === "number") {
    profileEvidence.mobileScoreModelVersion = "lighthouse-13.6.0";
  }
  const complete = observation.performance.profiles.every(({ status }) => status === "complete");
  const responseTimeMs = check.evidence.responseTimeMs;
  const responseBytes = check.evidence.responseBytes;
  const httpObserved = check.evidence.inspected === true &&
    typeof responseTimeMs === "number" && Number.isSafeInteger(responseTimeMs) &&
    typeof responseBytes === "number" && Number.isSafeInteger(responseBytes);
  const status = httpObserved && responseTimeMs > 2_500
    ? "fail"
    : complete ? "pass" : "unknown";
  return {
    ...check,
    status,
    summary: performanceSummary(
      status,
      httpObserved,
      typeof responseTimeMs === "number" ? responseTimeMs : undefined,
      typeof check.evidence.probeErrorCode === "string" ? check.evidence.probeErrorCode : undefined,
      observation.performance.profiles,
    ),
    evidence: { ...check.evidence, ...profileEvidence },
  };
}

function performanceSummary(
  status: "pass" | "fail" | "unknown",
  httpObserved: boolean,
  responseTimeMs: number | undefined,
  probeErrorCode: string | undefined,
  profiles: NonNullable<PrivacyBrowserObservation["performance"]>["profiles"],
): string {
  if (status === "pass") {
    return httpObserved
      ? "Respuesta inicial y perfiles de móvil y escritorio medidos."
      : `Perfiles de móvil y escritorio medidos; la respuesta HTTP inicial no pudo medirse${probeErrorCode ? ` (${probeErrorCode})` : ""}.`;
  }
  if (status === "fail") {
    return `Respuesta inicial: ${responseTimeMs ?? "más de 2.500"} ms; supera el umbral de 2.500 ms.`;
  }

  const missing: string[] = [];
  if (!httpObserved) missing.push(`respuesta HTTP inicial (tiempo y tamaño${probeErrorCode ? `; ${probeErrorCode}` : ""})`);
  for (const profile of profiles) {
    if (profile.status === "complete") continue;
    const label = profile.profile === "mobile" ? "Móvil" : "Escritorio";
    const missingMetrics = (profile.diagnostic?.missingMetrics ?? []).map((metric) => PERFORMANCE_METRIC_LABELS[metric]);
    missing.push(missingMetrics.length > 0
      ? `${label}: faltan ${missingMetrics.join(", ")}`
      : `${label}: perfil incompleto (${profile.diagnostic?.code ?? "sin diagnóstico"})`);
  }
  return `Medición incompleta: ${missing.join("; ") || "faltan datos requeridos"}.`;
}
