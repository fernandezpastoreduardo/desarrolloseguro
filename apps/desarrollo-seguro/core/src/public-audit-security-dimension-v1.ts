/**
 * Dimensión de seguridad V1: controles C1 a C6, penalizaciones, tope de certificado y crédito parcial.
 * Implementa la tarea I1 de agentic-guidelines/desarrollo-seguro/public-audit-v2-security-dimension.md (sección 13.1),
 * con las reglas del anexo A y la fórmula de la sección 8.2 (dictámenes 30, 31, 33 y C.bis).
 *
 * Módulo puro: recibe hechos ya medidos en la fase antes de elegir y devuelve estados, penalizaciones y crédito.
 * Está apagado por defecto (`PUBLIC_AUDIT_SECURITY_DIMENSION_FLAG_DEFAULT_V1`); con la bandera encendida el worker
 * publica su nota propia como `securityDimension` (public-audit-v2-security-dimension-view.md). La nota global y la
 * rúbrica vigente (`public-audit-rubric-v3-score.ts`) no cambian.
 *
 * Lo que la spec deja «sin decidir» falla cerrado: el control queda no medido con su motivo, sin inventar valores.
 */

export const PUBLIC_AUDIT_SECURITY_DIMENSION_VERSION_V1 = "public-audit-security-dimension-v1" as const;

/** Bandera apagada por defecto. Sin bandera explícita encendida, la dimensión no se evalúa. */
export const PUBLIC_AUDIT_SECURITY_DIMENSION_FLAG_DEFAULT_V1 = false;

/** Peso fijo de seguridad en la evaluación global (dictamen 31; congelado por el dictamen 33). */
export const SECURITY_DIMENSION_FIXED_WEIGHT_V1 = 20;

/** Penalizaciones fijadas por la spec (sección 4.1). Un control medido aporta su penalización; los topes acotan la suma. */
export const SECURITY_PENALTY_V1 = {
  c1CertificateInvalid: 40,
  c2ObsoleteProtocol: 8,
  c3NoHttpsRedirect: 40,
  c4HstsAbsentOrInvalid: 5,
  c5CspAbsent: 5,
  c5NosniffAbsent: 3,
  c5FrameProtectionAbsent: 3,
  c5ReferrerPolicyAbsent: 3,
  c5Cap: 20,
  c6SecureAbsent: 5,
  c6HttpOnlyAbsent: 3,
  c6SameSiteAbsent: 3,
  c6Cap: 15,
} as const;

/** Valor del tope de certificado sobre la evaluación global (sección 6.1, dictamen 33). */
export const TLS_CERTIFICATE_CAP_VALUE_V1 = 50;

/** Texto común aprobado del tope TLS (dictamen 34, E3): una vez por informe. */
export const TLS_CAP_TEXT_V1 =
  "La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica TLS acreditada y con exposición efectiva en el flujo observado." as const;

/** Cobertura mínima para publicar una cifra provisional (sección 7.4, dictamen 31). */
export const PROVISIONAL_MIN_COVERAGE_V1 = 0.5;

/** Literal aprobado para la cobertura insuficiente (sección 7.4). */
export const PROVISIONAL_UNAVAILABLE_TEXT_V1 = "Nota provisional no disponible." as const;

const INVALID_FLAG = "public_audit_security_dimension_invalid_flag";
const INVALID_INPUT = "public_audit_security_dimension_invalid_input";

/** Interpreta el valor de la bandera. Ausente: el valor aprobado por defecto (apagada). Valor no reconocido: error. */
export function resolveSecurityDimensionFlagV1(raw: string | undefined): boolean {
  if (raw === undefined) return PUBLIC_AUDIT_SECURITY_DIMENSION_FLAG_DEFAULT_V1;
  if (raw === "1" || raw === "true") return true;
  if (raw === "0" || raw === "false") return false;
  throw new Error(INVALID_FLAG);
}

export type SecurityControlIdV1 = "C1" | "C2" | "C3" | "C4" | "C5" | "C6";

/** Motivos por los que un control no se mide. */
export type NotMeasuredReasonV1 =
  | "inconclusive"
  | "budget_or_failure"
  | "https_not_evaluable"
  | "header_not_observed"
  /** La regla del control no está cerrada (cookies: P4 agrupación y P9 medición). Sin decidir, no se mide. */
  | "rule_pending_decision";

/** Observación de un control: medido con hechos, no medido con motivo, o no aplica. */
export type ObservationV1<T> =
  | { readonly kind: "measured"; readonly fact: T }
  | { readonly kind: "not_measured"; readonly reason: NotMeasuredReasonV1 }
  | { readonly kind: "not_applicable" };

export type TlsFailureCategoryV1 = "expired" | "not_verifiable" | "hostname_mismatch" | "self_signed";

/**
 * Exposición efectiva por HTTP en el flujo observado (dictamen 34, D2). Un 3xx a http:// sin contenido, navegación
 * ni transmisión por HTTP no es exposición.
 */
export type ExposureCircumstanceV1 =
  | "content_over_http"
  | "navigation_ends_http"
  | "data_in_http_request"
  | "resources_over_http";

/** Hechos para decidir el tope de certificado (sección 6.2 y 6.3). `null` en equivalentRouteCorrect: sin hechos. */
export type TlsCapFactsV1 = {
  readonly reproducedOnExaminedHost: boolean;
  readonly evidenceComplete: boolean;
  readonly failingHostUsedByFlow: boolean;
  readonly httpsNotAuthenticable: boolean;
  readonly equivalentRouteCorrect: boolean | null;
  readonly secondaryPathOnly: boolean;
  readonly auxiliaryValidationOnly: boolean;
  /** null: la validez del certificado de la navegación no se observó; el tope no se aplica (falla cerrado). */
  readonly navigationCertificateValid: boolean | null;
  readonly hostFailsReproducibly: boolean;
  readonly exposureCircumstance: ExposureCircumstanceV1 | null;
};

export type CertificateFactV1 =
  | { readonly kind: "valid" }
  | {
    readonly kind: "failure";
    readonly category: TlsFailureCategoryV1;
    readonly certainty: "confirmed" | "candidate";
    readonly cap: TlsCapFactsV1;
  };

export type ProtocolFactV1 = { readonly tls10Accepted: boolean; readonly tls11Accepted: boolean };

export type HttpRedirectOutcomeV1 =
  | "redirect_to_https"
  | "redirect_to_other_domain_ending_https"
  | "http_2xx_without_redirect"
  | "navigation_ends_http"
  | "https_to_http";

export type HstsHeaderStateV1 = "absent" | "only_in_http" | "max_age_zero" | "non_conforming" | "conforming";

/** `conforming`: cabecera con sintaxis correcta y max-age mayor que cero (dictamen 34, D3.1). */
export type HstsFactV1 = {
  readonly httpsEvaluable: boolean;
  readonly header: HstsHeaderStateV1;
};

/** Solo la ausencia penaliza (dictamen 34, D3.2). `not_observed`: fallo de la sonda, no medido. */
export type HeaderPresenceV1 = "present" | "absent" | "not_observed";

export type SecurityHeadersFactV1 = {
  readonly csp: HeaderPresenceV1;
  readonly nosniff: HeaderPresenceV1;
  readonly referrerPolicy: HeaderPresenceV1;
  readonly xFrameOptions: HeaderPresenceV1;
  readonly frameAncestors: HeaderPresenceV1;
};

export type CookiePurposeV1 = "session" | "identification" | "authentication" | "preferences" | "cmp";

export type CookieFactV1 = {
  readonly domain: string;
  readonly purpose: CookiePurposeV1;
  /** false: la cookie no se establece por HTTPS y la bandera Secure no se evalúa. */
  readonly setOverHttps: boolean;
  readonly secure: boolean;
  readonly httpOnly: boolean;
  readonly sameSite: "Strict" | "Lax" | "None" | "absent";
};

/** Hechos de los seis controles obligatorios (anexo A, C1 a C6). */
export type SecurityDimensionFactsV1 = {
  readonly certificate: ObservationV1<CertificateFactV1>;
  readonly protocols: ObservationV1<ProtocolFactV1>;
  readonly redirect: ObservationV1<HttpRedirectOutcomeV1>;
  readonly hsts: ObservationV1<HstsFactV1>;
  readonly headers: ObservationV1<SecurityHeadersFactV1>;
  readonly cookies: ObservationV1<readonly CookieFactV1[]>;
};

export const TLS_CAP_CONDITIONS_V1 = [
  "https_not_authenticable",
  "reproduced_on_examined_host",
  "evidence_complete",
  "host_used_by_flow",
  "no_equivalent_route",
  "not_secondary_path_only",
  "not_auxiliary_validation_only",
  "navigation_certificate_not_valid",
  "exposure_host_fails",
  "exposure_circumstance",
] as const;

export type TlsCapConditionV1 = (typeof TLS_CAP_CONDITIONS_V1)[number];

export type TlsCapDecisionV1 = {
  readonly value: typeof TLS_CERTIFICATE_CAP_VALUE_V1;
  readonly applies: boolean;
  /** Condiciones que no constan. Vacío solo si el tope aplica. */
  readonly unmetConditions: readonly TlsCapConditionV1[];
};

export type ControlStatusV1 = "accredited" | "candidate" | "measured_no_finding" | "not_applicable" | "not_measured";

export type ControlResultV1 = {
  readonly control: SecurityControlIdV1;
  readonly status: ControlStatusV1;
  readonly penalty: number;
  readonly reason?: NotMeasuredReasonV1;
};

export type SecurityDimensionEvaluationV1 = "disabled" | "not_applicable" | "not_evaluated" | "scored";

export type SecurityDimensionResultV1 = {
  readonly evaluation: SecurityDimensionEvaluationV1;
  /** Puntuación calculada sobre los controles medidos. */
  readonly score: number | null;
  /** Cifra que se puede publicar: completa, o provisional con cobertura de al menos el 50 %. */
  readonly publishedScore: number | null;
  readonly provisionalNoteText: typeof PROVISIONAL_UNAVAILABLE_TEXT_V1 | null;
  readonly controls: readonly ControlResultV1[];
  /** `n`: controles obligatorios que no son «no aplica». */
  readonly applicable: number;
  /** `m`: controles medidos (acreditados, candidatos o medidos sin hallazgo). */
  readonly measured: number;
  readonly coverage: number;
  /** Peso efectivo `20 × m / n` que entra en la evaluación global. 0 si no hay controles medidos. */
  readonly weight: number;
  readonly provisional: boolean;
  /** Decisión del tope de certificado; null si el certificado no está acreditado. */
  readonly tlsCap: TlsCapDecisionV1 | null;
};

type Evaluation = {
  readonly result: ControlResultV1;
  readonly tlsCap?: TlsCapDecisionV1;
};

/** Evalúa la dimensión de seguridad. Con la bandera apagada no hace nada y lo declara. */
export function evaluatePublicAuditSecurityDimensionV1(
  facts: SecurityDimensionFactsV1,
  enabled: boolean,
): SecurityDimensionResultV1 {
  if (!enabled) return disabledResult();
  const evaluations: readonly Evaluation[] = [
    evaluateCertificate(facts.certificate),
    evaluateProtocols(facts.protocols),
    evaluateRedirect(facts.redirect),
    evaluateHsts(facts.hsts),
    evaluateHeaders(facts.headers),
    evaluateCookies(facts.cookies),
  ];
  const controls = evaluations.map((evaluation) => evaluation.result);
  const applicableRows = controls.filter((row) => row.status !== "not_applicable");
  const measuredRows = applicableRows.filter((row) => row.status !== "not_measured");
  const applicable = applicableRows.length;
  const measured = measuredRows.length;
  const tlsCap = evaluations.find((evaluation) => evaluation.tlsCap !== undefined)?.tlsCap ?? null;
  const base = { controls, applicable, measured, tlsCap };

  if (applicable === 0) {
    return { ...base, evaluation: "not_applicable", score: null, publishedScore: null, provisionalNoteText: null,
      coverage: 0, weight: 0, provisional: false };
  }
  const coverage = measured / applicable;
  const provisional = measured < applicable;
  if (measured === 0) {
    return { ...base, evaluation: "not_evaluated", score: null, publishedScore: null,
      provisionalNoteText: PROVISIONAL_UNAVAILABLE_TEXT_V1, coverage, weight: 0, provisional: true };
  }
  const penalty = measuredRows.reduce((sum, row) => sum + row.penalty, 0);
  const score = Math.max(0, 100 - penalty);
  const published = !provisional || coverage >= PROVISIONAL_MIN_COVERAGE_V1 ? score : null;
  return {
    ...base,
    evaluation: "scored",
    score,
    publishedScore: published,
    provisionalNoteText: published === null ? PROVISIONAL_UNAVAILABLE_TEXT_V1 : null,
    coverage,
    weight: SECURITY_DIMENSION_FIXED_WEIGHT_V1 * measured / applicable,
    provisional,
  };
}

export type GlobalCreditInputV1 = {
  readonly fixedWeight: number;
  readonly measured: number;
  readonly applicable: number;
  /** Puntuación de la dimensión sobre sus controles medidos; null exactamente cuando no hay controles medidos. */
  readonly score: number | null;
};

export type GlobalCreditResultV1 = {
  readonly score: number | null;
  /** Σ peso efectivo / Σ peso fijo de todas las dimensiones recibidas. */
  readonly coverage: number;
};

/**
 * Evaluación global con crédito parcial (sección 8.2): N = Σ w'·S / Σ w', con w' = w·m/n. Redondeo una sola vez,
 * mitad hacia arriba. Una dimensión sin controles medidos sale del cálculo.
 */
export function combinePublicAuditGlobalScoreWithCreditV1(inputs: readonly GlobalCreditInputV1[]): GlobalCreditResultV1 {
  let totalFixed = 0;
  let effectiveSum = 0;
  let weightedSum = 0;
  for (const input of inputs) {
    validateCreditInput(input);
    totalFixed += input.fixedWeight;
    if (input.measured === 0) continue;
    const effective = input.fixedWeight * input.measured / input.applicable;
    effectiveSum += effective;
    weightedSum += effective * (input.score ?? 0);
  }
  const coverage = totalFixed === 0 ? 0 : effectiveSum / totalFixed;
  const score = effectiveSum === 0 ? null : Math.floor(weightedSum / effectiveSum + 0.5);
  return { score, coverage };
}

function validateCreditInput(input: GlobalCreditInputV1): void {
  if (!Number.isFinite(input.fixedWeight) || input.fixedWeight <= 0) throw new Error(INVALID_INPUT);
  if (!Number.isInteger(input.applicable) || input.applicable <= 0) throw new Error(INVALID_INPUT);
  if (!Number.isInteger(input.measured) || input.measured < 0 || input.measured > input.applicable) {
    throw new Error(INVALID_INPUT);
  }
  if (input.measured === 0) {
    if (input.score !== null) throw new Error(INVALID_INPUT);
    return;
  }
  if (input.score === null || !Number.isFinite(input.score) || input.score < 0 || input.score > 100) {
    throw new Error(INVALID_INPUT);
  }
}

/**
 * Decide el tope de certificado (sección 6.2 y 6.3). Las cuatro categorías de certificado inválido tienen tope con
 * estas condiciones (dictamen 31, confirmado por el abogado).
 */
export function evaluateTlsCapV1(facts: TlsCapFactsV1): TlsCapDecisionV1 {
  const unmet: TlsCapConditionV1[] = [];
  if (!facts.httpsNotAuthenticable) unmet.push("https_not_authenticable");
  if (!facts.reproducedOnExaminedHost) unmet.push("reproduced_on_examined_host");
  if (!facts.evidenceComplete) unmet.push("evidence_complete");
  if (!facts.failingHostUsedByFlow) unmet.push("host_used_by_flow");
  if (facts.equivalentRouteCorrect !== false) unmet.push("no_equivalent_route");
  if (facts.secondaryPathOnly) unmet.push("not_secondary_path_only");
  if (facts.auxiliaryValidationOnly) unmet.push("not_auxiliary_validation_only");
  if (facts.navigationCertificateValid !== false) unmet.push("navigation_certificate_not_valid");
  if (!facts.hostFailsReproducibly) unmet.push("exposure_host_fails");
  if (facts.exposureCircumstance === null) unmet.push("exposure_circumstance");
  return { value: TLS_CERTIFICATE_CAP_VALUE_V1, applies: unmet.length === 0, unmetConditions: unmet };
}

function evaluateCertificate(observation: ObservationV1<CertificateFactV1>): Evaluation {
  return observe("C1", observation, (fact) => {
    if (fact.kind === "valid") return { result: row("C1", "measured_no_finding", 0) };
    if (fact.certainty === "candidate") return { result: row("C1", "candidate", 0) };
    return {
      result: row("C1", "accredited", SECURITY_PENALTY_V1.c1CertificateInvalid),
      tlsCap: evaluateTlsCapV1(fact.cap),
    };
  });
}

function evaluateProtocols(observation: ObservationV1<ProtocolFactV1>): Evaluation {
  return observe("C2", observation, (fact) => {
    const accepted = fact.tls10Accepted || fact.tls11Accepted;
    return { result: findingRow("C2", accepted, SECURITY_PENALTY_V1.c2ObsoleteProtocol) };
  });
}

function evaluateRedirect(observation: ObservationV1<HttpRedirectOutcomeV1>): Evaluation {
  return observe("C3", observation, (outcome) => {
    const failing = outcome === "http_2xx_without_redirect" || outcome === "navigation_ends_http" ||
      outcome === "https_to_http";
    return { result: findingRow("C3", failing, SECURITY_PENALTY_V1.c3NoHttpsRedirect) };
  });
}

function evaluateHsts(observation: ObservationV1<HstsFactV1>): Evaluation {
  return observe("C4", observation, (fact) => {
    if (!fact.httpsEvaluable) return { result: unmeasured("C4", "https_not_evaluable") };
    switch (fact.header) {
      case "absent":
      case "only_in_http":
      case "max_age_zero":
      case "non_conforming":
        return { result: findingRow("C4", true, SECURITY_PENALTY_V1.c4HstsAbsentOrInvalid) };
      case "conforming":
        return { result: findingRow("C4", false, SECURITY_PENALTY_V1.c4HstsAbsentOrInvalid) };
      default:
        return assertNever(fact.header);
    }
  });
}

function evaluateHeaders(observation: ObservationV1<SecurityHeadersFactV1>): Evaluation {
  return observe("C5", observation, (fact) => {
    const all = [fact.csp, fact.nosniff, fact.referrerPolicy, fact.xFrameOptions, fact.frameAncestors];
    if (all.includes("not_observed")) return { result: unmeasured("C5", "header_not_observed") };
    const frameMissing = fact.xFrameOptions !== "present" && fact.frameAncestors !== "present";
    const penalty = (fact.csp === "absent" ? SECURITY_PENALTY_V1.c5CspAbsent : 0) +
      (fact.nosniff === "absent" ? SECURITY_PENALTY_V1.c5NosniffAbsent : 0) +
      (frameMissing ? SECURITY_PENALTY_V1.c5FrameProtectionAbsent : 0) +
      (fact.referrerPolicy === "absent" ? SECURITY_PENALTY_V1.c5ReferrerPolicyAbsent : 0);
    return { result: findingRow("C5", penalty > 0, Math.min(penalty, SECURITY_PENALTY_V1.c5Cap)) };
  });
}

function evaluateCookies(observation: ObservationV1<readonly CookieFactV1[]>): Evaluation {
  return observe("C6", observation, (cookies) => {
    // Dictamen 34 (D3.3 y D3.4): la autenticación cuenta como sesión o identificación, y cada protección
    // ausente penaliza una vez en el conjunto del sitio, sin multiplicarse por cookie ni por dominio.
    const relevant = cookies.filter((cookie) => cookie.purpose !== "preferences" && cookie.purpose !== "cmp");
    if (relevant.length === 0) return { result: { control: "C6", status: "not_applicable", penalty: 0 } };
    const secureFailing = relevant.filter((cookie) => cookie.setOverHttps && !cookie.secure);
    const httpOnlyFailing = relevant.filter((cookie) => !cookie.httpOnly);
    const sameSiteFailing = relevant.filter((cookie) => cookie.sameSite === "absent" ||
      (cookie.sameSite === "None" && !cookie.secure));
    const penalty = (secureFailing.length > 0 ? SECURITY_PENALTY_V1.c6SecureAbsent : 0) +
      (httpOnlyFailing.length > 0 ? SECURITY_PENALTY_V1.c6HttpOnlyAbsent : 0) +
      (sameSiteFailing.length > 0 ? SECURITY_PENALTY_V1.c6SameSiteAbsent : 0);
    return { result: findingRow("C6", penalty > 0, Math.min(penalty, SECURITY_PENALTY_V1.c6Cap)) };
  });
}

function observe<T>(
  control: SecurityControlIdV1,
  observation: ObservationV1<T>,
  rule: (fact: T) => Evaluation,
): Evaluation {
  switch (observation.kind) {
    case "measured":
      return rule(observation.fact);
    case "not_measured":
      return { result: unmeasured(control, observation.reason) };
    case "not_applicable":
      return { result: { control, status: "not_applicable", penalty: 0 } };
    default:
      return assertNever(observation);
  }
}

function row(control: SecurityControlIdV1, status: ControlStatusV1, penalty: number): ControlResultV1 {
  return { control, status, penalty };
}

function findingRow(control: SecurityControlIdV1, finding: boolean, penalty: number): ControlResultV1 {
  return finding ? row(control, "accredited", penalty) : row(control, "measured_no_finding", 0);
}

function unmeasured(control: SecurityControlIdV1, reason: NotMeasuredReasonV1): ControlResultV1 {
  return { control, status: "not_measured", penalty: 0, reason };
}

function disabledResult(): SecurityDimensionResultV1 {
  return {
    evaluation: "disabled",
    score: null,
    publishedScore: null,
    provisionalNoteText: null,
    controls: [],
    applicable: 0,
    measured: 0,
    coverage: 0,
    weight: 0,
    provisional: false,
    tlsCap: null,
  };
}

function assertNever(value: never): never {
  throw new Error(`${INVALID_INPUT}: ${String(value)}`);
}
