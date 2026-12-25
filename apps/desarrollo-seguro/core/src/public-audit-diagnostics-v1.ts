import { PUBLIC_AUDIT_PHASES_V1, type PublicAuditPhaseV1, type PublicAuditStageV1 } from "./public-audit-contract-v1.js";

export const PUBLIC_AUDIT_DIAGNOSTICS_VERSION = "public-audit-diagnostics-v1" as const;

const STAGES: readonly PublicAuditStageV1[] = [
  "target_resolution", "navigation", "capture", "consent",
  "deterministic_checks", "luna_analysis", "persistence",
];
const DIAGNOSTIC_CODES = [
  "dns_resolution_failed", "connection_failed", "tls_certificate_invalid",
  "tls_handshake_failed", "http_request_failed", "invalid_http_response",
  "redirect_limit_exceeded", "redirect_origin_not_allowlisted",
  "browser_runtime_unavailable", "response_size_limit_exceeded",
  "cross_origin_frame_unavailable", "consent_control_unavailable",
  "essential_control_not_observed", "evidence_sanitization_failed",
  "assessment_incomplete",
  "source_unavailable", "model_unavailable", "analysis_timeout",
  "persistence_failed",
  "assisted_analysis_not_available",
] as const;
export const PUBLIC_AUDIT_LIMITATION_CODES_V1 = [
  "no_real_submission", "cross_origin_frame_unavailable",
  "service_identity_unverified", "jurisdiction_unverified",
  "robots_or_access_policy_blocked", "target_rate_limit",
  "browser_capability_missing", "consent_state_unavailable",
  "no_destructive_actions_performed",
  // CUB2 A3: la rama aceptar y retirar no se ejecuta en esta versión; su causa no bloquea la etapa de captura.
  "accept_withdraw_not_executed_in_version",
  // CUB2 C: dos controles candidatos a rechazar en el mismo gestor; el control de consentimiento queda no concluyente.
  "consent_reject_control_ambiguous",
  // INC56: búsqueda del control de rechazo concluida sin localizarlo (con aviso, sin aviso o sin saberlo).
  "consent_notice_not_located",
  "consent_reject_option_not_located",
  "consent_reject_control_not_located",
  // Respuesta del sitio que limita la auditoría (spec public-audit-v2-site-response). `target_rate_limit` ya existía.
  "site_without_ipv4",
  "site_certificate_expired",
  "site_certificate_invalid",
  "site_redirect_loop",
  "site_access_denied",
  "site_server_error",
  "site_homepage_not_html",
  "site_response_timeout",
  "site_connection_interrupted",
] as const;
const LIMITATION_CODES = PUBLIC_AUDIT_LIMITATION_CODES_V1;
/** `stage_skipped` solo lo usa la etapa omitida por diseño (Luna sin análisis asistido): no es un fallo. */
const EFFECTS = ["stage_failed", "stage_skipped", "coverage_gap", "essential_observation_failed"] as const;
const SKIPPED_STAGE: PublicAuditStageV1 = "luna_analysis";
const SKIPPED_CODE = "assisted_analysis_not_available" as const;
const SCOPES = ["run", "phase", "control"] as const;
const MAX_RECORDS = 100;
const CONTROL_ID = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+){1,5}$/u;
const STAGE_CODES: Record<PublicAuditStageV1, readonly (typeof DIAGNOSTIC_CODES)[number][]> = {
  target_resolution: ["dns_resolution_failed", "connection_failed", "assessment_incomplete"],
  navigation: ["connection_failed", "tls_certificate_invalid", "tls_handshake_failed", "http_request_failed", "invalid_http_response", "redirect_limit_exceeded", "redirect_origin_not_allowlisted", "assessment_incomplete"],
  capture: ["browser_runtime_unavailable", "response_size_limit_exceeded", "cross_origin_frame_unavailable", "evidence_sanitization_failed", "assessment_incomplete"],
  consent: ["consent_control_unavailable", "essential_control_not_observed", "assessment_incomplete"],
  deterministic_checks: ["dns_resolution_failed", "connection_failed", "tls_certificate_invalid", "tls_handshake_failed", "http_request_failed", "invalid_http_response", "source_unavailable", "assessment_incomplete"],
  luna_analysis: ["source_unavailable", "model_unavailable", "analysis_timeout", "assessment_incomplete", SKIPPED_CODE],
  persistence: ["persistence_failed", "assessment_incomplete"],
};
const LIMITATION_SCOPES: Record<(typeof LIMITATION_CODES)[number], readonly PublicAuditLimitationV1["scope"][]> = {
  no_real_submission: ["run"],
  cross_origin_frame_unavailable: ["phase", "control"],
  service_identity_unverified: ["run", "control"],
  jurisdiction_unverified: ["run", "control"],
  robots_or_access_policy_blocked: ["run"],
  target_rate_limit: ["run", "phase"],
  browser_capability_missing: ["run", "control"],
  consent_state_unavailable: ["phase", "control"],
  no_destructive_actions_performed: ["run"],
  accept_withdraw_not_executed_in_version: ["run"],
  consent_reject_control_ambiguous: ["control"],
  consent_notice_not_located: ["control"],
  consent_reject_option_not_located: ["control"],
  consent_reject_control_not_located: ["control"],
  site_without_ipv4: ["run"],
  site_certificate_expired: ["run"],
  site_certificate_invalid: ["run"],
  site_redirect_loop: ["run"],
  site_access_denied: ["run"],
  site_server_error: ["run"],
  site_homepage_not_html: ["run"],
  site_response_timeout: ["run"],
  site_connection_interrupted: ["run"],
};

export type PublicAuditDiagnosticV1 = {
  stage: PublicAuditStageV1;
  code: (typeof DIAGNOSTIC_CODES)[number];
  effect: (typeof EFFECTS)[number];
  controlId?: string;
};

export type PublicAuditLimitationV1 =
  | { code: (typeof LIMITATION_CODES)[number]; scope: "run" }
  | { code: (typeof LIMITATION_CODES)[number]; scope: "phase"; phase: PublicAuditPhaseV1 }
  | { code: (typeof LIMITATION_CODES)[number]; scope: "control"; controlId: string };

export type PublicAuditDiagnosticsV1 = {
  policyVersion: typeof PUBLIC_AUDIT_DIAGNOSTICS_VERSION;
  diagnostics: PublicAuditDiagnosticV1[];
  limitations: PublicAuditLimitationV1[];
};

/** Parse safe diagnostic codes; arbitrary exception text and unrecognized fields are discarded by rejection. */
export function parsePublicAuditDiagnosticsV1(input: unknown): PublicAuditDiagnosticsV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["policyVersion", "diagnostics", "limitations"]) ||
        input.policyVersion !== PUBLIC_AUDIT_DIAGNOSTICS_VERSION) invalid();
    const diagnostics = parseDiagnostics(input.diagnostics);
    const limitations = parseLimitations(input.limitations);
    if (new Set(diagnostics.map((item) => `${item.stage}:${item.code}:${item.effect}:${item.controlId ?? ""}`)).size !== diagnostics.length ||
        new Set(limitations.map((item) => `${item.code}:${item.scope}:${"phase" in item ? item.phase : "controlId" in item ? item.controlId : ""}`)).size !== limitations.length) invalid();
    return { policyVersion: PUBLIC_AUDIT_DIAGNOSTICS_VERSION, diagnostics, limitations };
  } catch {
    throw new Error("public_audit_diagnostics_invalid");
  }
}

function parseDiagnostics(input: unknown): PublicAuditDiagnosticV1[] {
  if (!Array.isArray(input) || input.length > MAX_RECORDS) invalid();
  return input.map((item) => {
    if (!isRecord(item) || !isOneOf(STAGES, item.stage) || !isOneOf(DIAGNOSTIC_CODES, item.code) ||
        !STAGE_CODES[item.stage as PublicAuditStageV1].includes(item.code as (typeof DIAGNOSTIC_CODES)[number]) ||
        !isOneOf(EFFECTS, item.effect)) invalid();
    // El código de omisión solo vale con su efecto y su etapa; el efecto de omisión solo con ese código.
    const skipped = item.effect === "stage_skipped";
    if (skipped !== (item.code === SKIPPED_CODE) || (skipped && item.stage !== SKIPPED_STAGE)) invalid();
    const needsControl = item.effect === "coverage_gap" || item.effect === "essential_observation_failed";
    if (needsControl !== (typeof item.controlId === "string" && CONTROL_ID.test(item.controlId)) ||
        !hasExactKeys(item, ["stage", "code", "effect"], needsControl ? ["controlId"] : [])) invalid();
    return {
      stage: item.stage as PublicAuditStageV1,
      code: item.code as PublicAuditDiagnosticV1["code"],
      effect: item.effect as PublicAuditDiagnosticV1["effect"],
      ...(needsControl ? { controlId: item.controlId as string } : {}),
    };
  });
}

function parseLimitations(input: unknown): PublicAuditLimitationV1[] {
  if (!Array.isArray(input) || input.length > MAX_RECORDS) invalid();
  return input.map((item) => {
    if (!isRecord(item) || !isOneOf(LIMITATION_CODES, item.code) || !isOneOf(SCOPES, item.scope) ||
        !LIMITATION_SCOPES[item.code as (typeof LIMITATION_CODES)[number]].includes(item.scope as PublicAuditLimitationV1["scope"])) invalid();
    if (item.scope === "run" && hasExactKeys(item, ["code", "scope"])) {
      return { code: item.code as PublicAuditLimitationV1["code"], scope: "run" };
    }
    if (item.scope === "phase" && hasExactKeys(item, ["code", "scope", "phase"]) &&
        isOneOf(PUBLIC_AUDIT_PHASES_V1, item.phase)) {
      return { code: item.code as PublicAuditLimitationV1["code"], scope: "phase", phase: item.phase };
    }
    if (item.scope === "control" && hasExactKeys(item, ["code", "scope", "controlId"]) &&
        typeof item.controlId === "string" && CONTROL_ID.test(item.controlId)) {
      return { code: item.code as PublicAuditLimitationV1["code"], scope: "control", controlId: item.controlId };
    }
    return invalid();
  });
}

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === "string" && values.includes(value as T);
}

function hasExactKeys(record: Record<string, unknown>, required: string[], optional: string[] = []): boolean {
  const allowed = new Set([...required, ...optional]);
  return required.every((key) => Object.hasOwn(record, key)) && Object.keys(record).every((key) => allowed.has(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(): never {
  throw new Error("invalid_public_audit_diagnostics");
}
