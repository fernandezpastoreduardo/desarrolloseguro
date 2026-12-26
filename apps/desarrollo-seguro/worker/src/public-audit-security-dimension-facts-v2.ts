/**
 * Proyección de los hechos medidos antes de elegir a los seis controles de la dimensión de seguridad V2 (SEC2, I2 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-security-dimension.md, sección 13.1 y anexo A).
 *
 * Módulo puro: lee la evidencia determinista de la run (fase `before_consent`, checkpoint `initial`) y devuelve
 * `SecurityDimensionFactsV1` para `evaluatePublicAuditSecurityDimensionV1`. Lo que no consta se declara como no medido
 * con su motivo; nunca se rellena por inferencia.
 *
 * Límites de esta proyección (falla cerrado):
 * - C3 solo puede ser «medido» con la portada HTTP 2xx (sin redirección) o con una redirección http→https observada en
 *   la navegación. Un 3xx sin destino observado no se mide.
 * - C4: el hecho `transport_hsts_policy` colapsa ausente, inválida, `max-age=0` y solo-HTTP en `not_observed`. Todas
 *   penalizan 5 con HTTPS evaluable, así que la penalización es la misma.
 * - C5: el hecho de cabeceras mide X-Frame-Options y frame-ancestors juntos (`frameProtection`).
 * - C6: las reglas de cookies dependen de P4 (agrupación) y P9 (medición): no medido, motivo `rule_pending_decision`.
 * - Tope TLS: la condición de navegación no se observa; `navigationCertificateValid` va a `null`, así que el tope no
 *   se aplica hasta que existan esos hechos.
 */
import {
  classifyTlsCertificateFactV1,
  parseTransportHttpHomepageEvidenceV2,
  parseTransportHstsPolicyEvidenceV2,
  type PublicAuditCaptureDeterministicFactsV2,
  type PublicAuditRunV2,
  type TransportHttpHomepageEvidenceV2,
  type TransportHstsPolicyEvidenceV2,
} from "@desarrolloseguro/core";
import { recognizeSessionCookieV1 } from "@desarrolloseguro/core/public-audit-recognized-session-cookies-v1";
import type {
  CertificateFactV1,
  CookieFactV1,
  HeaderPresenceV1,
  HttpRedirectOutcomeV1,
  NotMeasuredReasonV1,
  ObservationV1,
  ProtocolFactV1,
  SecurityDimensionFactsV1,
  SecurityHeadersFactV1,
  TlsCapFactsV1,
  TlsFailureCategoryV1,
  HstsFactV1,
} from "@desarrolloseguro/core/public-audit-security-dimension-v1";

type Evidence = PublicAuditRunV2["deterministicMeasurements"]["evidence"][number];
type TlsRow = Extract<Evidence, { kind: "tls" }>;
type HeadersRow = Extract<Evidence, { kind: "headers" }>;
type HttpRow = Extract<Evidence, { kind: "http" }>;

export type SecurityDimensionFactsInputV2 = {
  readonly evidence: readonly Evidence[];
  /**
   * Hechos de captura de la run. Con ellos, una fase «antes de elegir» observada con la carga completa y sin ninguna fila
   * de cookie hace C6 «no aplica» (sin cookies de sesión o identificación, spec sección 7.3, C6). Sin ellos, C6 sigue sin medir.
   */
  readonly facts?: PublicAuditCaptureDeterministicFactsV2;
};

type TlsCode = NonNullable<ReturnType<typeof classifyTlsCertificateFactV1>>;

const CATEGORY_BY_CODE: Record<TlsCode, TlsFailureCategoryV1> = {
  tls_certificate_expired: "expired",
  tls_certificate_self_signed: "self_signed",
  tls_certificate_hostname_mismatch: "hostname_mismatch",
  tls_certificate_not_verifiable: "not_verifiable",
};

/** Proyecta la evidencia medida antes de elegir a los hechos de los seis controles de la dimensión de seguridad. */
export function projectSecurityDimensionFactsV2(input: SecurityDimensionFactsInputV2): SecurityDimensionFactsV1 {
  const initial = input.evidence.filter((row) => "phase" in row && row.phase === "before_consent" &&
    "checkpoint" in row && row.checkpoint === "initial");
  const tlsRows = initial.filter((row): row is TlsRow => row.kind === "tls");
  const headerRows = initial.filter((row): row is HeadersRow => row.kind === "headers");
  const transportRows = input.evidence
    .filter((row) => row.kind === "transport_http_homepage")
    .map((row) => parseTransportHttpHomepageEvidenceV2(row));
  const hstsRows = input.evidence
    .filter((row) => row.kind === "transport_hsts_policy")
    .map((row) => parseTransportHstsPolicyEvidenceV2(row));
  const httpRows = input.evidence.filter((row): row is HttpRow => row.kind === "http");
  return {
    certificate: certificateObservation(tlsRows, transportRows),
    protocols: protocolsObservation(tlsRows),
    redirect: redirectObservation(transportRows, httpRows),
    hsts: hstsObservation(hstsRows),
    headers: headersObservation(headerRows),
    cookies: cookiesObservation(input),
  };
}

/**
 * C6. Sin ninguna cookie antes de elegir (fase observada con la carga completa) no hay cookie de sesión o identificación
 * que evaluar: se mide la lista vacía y el control sale del denominador. Con cookies, clasificarlas como sesión,
 * autenticación o identificación (dictamen 31, definición pendiente en autenticación) sigue sin decidir: no medido.
 */
function cookiesObservation(input: SecurityDimensionFactsInputV2): ObservationV1<readonly CookieFactV1[]> {
  const beforeChoiceObserved = input.facts?.branches.some((branch) => branch.phases.some((entry) =>
    entry.phase === "before_consent" && entry.browserLoadComplete !== false)) === true;
  if (!beforeChoiceObserved) return notMeasured("rule_pending_decision");
  // Decisión 2026-12-25: solo cuentan las cookies de sesión o autenticación reconocidas en el catálogo técnico.
  const found = new Map<string, CookieFactV1>();
  for (const row of input.evidence) {
    if (row.kind !== "cookie" || row.phase !== "before_consent") continue;
    const recognized = recognizeSessionCookieV1(row.name);
    if (recognized === null) continue;
    found.set(`${row.hostname}|${row.name}`, {
      domain: row.hostname, purpose: recognized.purpose, setOverHttps: true, secure: row.secure,
      httpOnly: row.httpOnly,
      sameSite: row.sameSite === "strict" ? "Strict" : row.sameSite === "lax" ? "Lax" : row.sameSite === "none" ? "None" : "absent",
    });
  }
  return { kind: "measured", fact: [...found.values()] };
}

function notMeasured<T>(reason: NotMeasuredReasonV1): ObservationV1<T> {
  return { kind: "not_measured", reason };
}

function certificateObservation(
  rows: readonly TlsRow[],
  transport: readonly TransportHttpHomepageEvidenceV2[],
): ObservationV1<CertificateFactV1> {
  if (rows.length === 0) return notMeasured("budget_or_failure");
  // Un nombre examinado sin conexión (todo desconocido) impide dar el conjunto por válido, pero no borra el fallo
  // acreditado de otro nombre.
  const unexamined = (row: TlsRow) => row.protocol === null && row.certificate === "unknown" && row.hostnameMatch === "unknown";
  if (rows.some((row) => !unexamined(row) && (row.certificate === "unknown" || row.hostnameMatch === "unknown"))) {
    return notMeasured("inconclusive");
  }
  const failures: { row: TlsRow; code: TlsCode }[] = [];
  for (const row of rows) {
    const code = classifyTlsCertificateFactV1(row);
    if (code !== null) failures.push({ row, code });
  }
  if (failures.length === 0) {
    return rows.some(unexamined) ? notMeasured("inconclusive") : { kind: "measured", fact: { kind: "valid" } };
  }
  const first = failures[0];
  const category = CATEGORY_BY_CODE[first.code];
  const sameCode = failures.filter((failure) => failure.code === first.code);
  const failingBranches = new Set(sameCode.map(({ row }) => row.branch)).size;
  const cap: TlsCapFactsV1 = {
    reproducedOnExaminedHost: failingBranches >= 2,
    evidenceComplete: true,
    failingHostUsedByFlow: true,
    httpsNotAuthenticable: failures.length === rows.length,
    equivalentRouteCorrect: null,
    secondaryPathOnly: false,
    auxiliaryValidationOnly: false,
    navigationCertificateValid: null,
    hostFailsReproducibly: failingBranches >= 2 && failures.length === rows.length,
    exposureCircumstance: transport.some(({ statusCode }) => statusCode >= 200 && statusCode <= 299)
      ? "content_over_http"
      : null,
  };
  return {
    kind: "measured",
    fact: { kind: "failure", category, certainty: "confirmed", cap },
  };
}

function protocolsObservation(rows: readonly TlsRow[]): ObservationV1<ProtocolFactV1> {
  const probed = rows.filter((row) => typeof row.tls10Accepted === "boolean" && typeof row.tls11Accepted === "boolean");
  if (probed.length === 0) return notMeasured("budget_or_failure");
  return {
    kind: "measured",
    fact: {
      tls10Accepted: probed.some((row) => row.tls10Accepted === true),
      tls11Accepted: probed.some((row) => row.tls11Accepted === true),
    },
  };
}

function redirectObservation(
  transport: readonly TransportHttpHomepageEvidenceV2[],
  http: readonly HttpRow[],
): ObservationV1<HttpRedirectOutcomeV1> {
  if (transport.length === 0) return notMeasured("budget_or_failure");
  if (transport.some(({ statusCode }) => statusCode >= 200 && statusCode <= 299)) {
    return { kind: "measured", fact: "http_2xx_without_redirect" };
  }
  if (transport.some(({ redirectsToHttps }) => redirectsToHttps === true)) {
    return { kind: "measured", fact: "redirect_to_https" };
  }
  const redirectedToHttps = http.some((row) => row.scheme === "http" && row.transition === "http_redirect" &&
    row.toScheme === "https" && row.statusCode !== null && row.statusCode >= 300 && row.statusCode <= 399);
  if (redirectedToHttps) return { kind: "measured", fact: "redirect_to_https" };
  return notMeasured("inconclusive");
}

function hstsObservation(rows: readonly TransportHstsPolicyEvidenceV2[]): ObservationV1<HstsFactV1> {
  if (rows.length === 0) return notMeasured("budget_or_failure");
  const [first] = rows;
  if (rows.some((row) => row.state !== first.state)) return notMeasured("inconclusive");
  if (first.state === "not_evaluated") return notMeasured("https_not_evaluable");
  return {
    kind: "measured",
    fact: { httpsEvaluable: true, header: first.state === "active" ? "conforming" : "non_conforming" },
  };
}

function headersObservation(rows: readonly HeadersRow[]): ObservationV1<SecurityHeadersFactV1> {
  const [first] = rows;
  if (first === undefined) return notMeasured("header_not_observed");
  const presence = (present: boolean): HeaderPresenceV1 => (present ? "present" : "absent");
  return {
    kind: "measured",
    fact: {
      csp: presence(first.csp),
      nosniff: presence(first.nosniff),
      referrerPolicy: presence(first.referrerPolicy),
      xFrameOptions: presence(first.frameProtection),
      frameAncestors: presence(first.frameProtection),
    },
  };
}
