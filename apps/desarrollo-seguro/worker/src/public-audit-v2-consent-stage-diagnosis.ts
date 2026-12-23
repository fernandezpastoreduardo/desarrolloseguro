/**
 * Diagnóstico de la etapa de consentimiento (spec `public-audit-v2-consent-not-applicable.md`, sección 22). Solo traduce
 * lo que ya calculan las cargas, la política y el glue a códigos cerrados. No decide nada: el veredicto sigue en
 * `decideConsentStage` y no cambia por este módulo.
 */
import {
  diagnoseBrowserFailure,
  PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES,
  type PublicAuditV2BrowserDiagnosticCode,
} from "./public-audit-v2-browser-diagnostic.js";
import type { ConsentStageDiagnostic, ConsentStagePublicationLoad } from "./public-audit-v2-consent-stage-publication-types.js";
import { PUBLIC_AUDIT_V2_NOTICE_TRUNCATION_REASONS } from "./public-audit-v2-notice-snapshot.js";
import { isPublicAuditV2ResponseShape, type PublicAuditV2ResponseShape } from "./public-audit-v2-browser-response-shape.js";
import {
  PUBLISHED_CONSENT_STAGE_MOTIVES_V2,
  PUBLISHED_CONSENT_STAGE_STATUSES_V2,
  type PublishedConsentStageMotiveV2,
  type PublishedConsentStageStatusV2,
} from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";

/** Decisión publicada de la etapa, con el código de detalle cerrado si lo hubo. */
export type PublicAuditV2ConsentDecisionSummary = {
  readonly status: PublishedConsentStageStatusV2;
  readonly motive: PublishedConsentStageMotiveV2;
  readonly detail: PublicAuditV2BrowserDiagnosticCode | null;
};

/**
 * Diagnóstico de consentimiento que viaja con el resultado del procesador. `codes` puede estar vacía (sin problemas de
 * carga). `decision` solo existe cuando la etapa se ejecutó y publicó su valor.
 */
export type PublicAuditV2ConsentDiagnosis = {
  readonly codes: readonly PublicAuditV2BrowserDiagnosticCode[];
  readonly decision: PublicAuditV2ConsentDecisionSummary | null;
  /** Solo con `coordinator_response_invalid`: forma segura de la respuesta no JSON de una carga. */
  readonly responseShape?: PublicAuditV2ResponseShape;
};

const BROWSER_CODE_SET: ReadonlySet<string> = new Set(PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES);
const TRUNCATION_REASON_SET: ReadonlySet<string> = new Set(PUBLIC_AUDIT_V2_NOTICE_TRUNCATION_REASONS);
const CONSENT_DIAGNOSIS_KEYS = ["codes", "decision", "responseShape"] as const;
const DECISION_KEYS = ["status", "motive", "detail"] as const;
const MAX_CODES = PUBLIC_AUDIT_V2_BROWSER_DIAGNOSTIC_CODES.length;

/**
 * Códigos cerrados de las cargas y de la decisión. Una carga fallida conserva su código de fallo y su causa de
 * navegación; una carga observada sin lectura completa de almacenamiento emite `consent_storage_read_incomplete`.
 */
export function consentStageCodesOf(input: {
  readonly loads: readonly ConsentStagePublicationLoad[];
  readonly policyFailed: boolean;
  readonly diagnostic: ConsentStageDiagnostic | null;
}): PublicAuditV2BrowserDiagnosticCode[] {
  const codes: PublicAuditV2BrowserDiagnosticCode[] = [];
  for (const load of input.loads) codes.push(...loadCodesOf(load));
  if (input.policyFailed) codes.push("consent_policy_failed");
  const detail = consentDecisionDetailOf(input.diagnostic);
  if (detail !== null) codes.push(detail);
  return [...new Set(codes)];
}

/** Código de detalle de la decisión: el de la etapa que falló o el límite que truncó. `null` sin diagnóstico. */
export function consentDecisionDetailOf(diagnostic: ConsentStageDiagnostic | null): PublicAuditV2BrowserDiagnosticCode | null {
  if (diagnostic === null) return null;
  const { code } = diagnostic;
  if (TRUNCATION_REASON_SET.has(code)) return "consent_observation_truncated";
  if (code === "unexpected_error") return "consent_stage_unexpected_error";
  // Los códigos de fallo de navegador y los de contrato del glue ya forman parte de la lista cerrada.
  return BROWSER_CODE_SET.has(code) ? (code as PublicAuditV2BrowserDiagnosticCode) : "consent_stage_unexpected_error";
}

function loadCodesOf(load: ConsentStagePublicationLoad): PublicAuditV2BrowserDiagnosticCode[] {
  const browser = load.browser;
  if (browser.status === "failed") {
    if (browser.failureCode === null) return ["consent_stage_load_failed_without_failure_code"];
    return diagnoseBrowserFailure(browser.failureCode, browser.navigationCauseCode).codes;
  }
  return load.storageReadComplete ? [] : ["consent_storage_read_incomplete"];
}

/** Lee un diagnóstico de consentimiento recibido de otra capa: forma exacta, códigos cerrados y sin repetir. */
export function readPublicAuditV2ConsentDiagnosis(value: unknown): PublicAuditV2ConsentDiagnosis | null {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, CONSENT_DIAGNOSIS_KEYS) || !Object.hasOwn(value, "codes")) return null;
  const codes = value.codes;
  if (!Array.isArray(codes) || codes.length > MAX_CODES || new Set(codes).size !== codes.length) return null;
  if (!codes.every((code): code is PublicAuditV2BrowserDiagnosticCode => typeof code === "string" && BROWSER_CODE_SET.has(code))) {
    return null;
  }
  const decision = Object.hasOwn(value, "decision") ? value.decision : null;
  if (decision !== null && !isDecisionSummary(decision)) return null;
  if (!Object.hasOwn(value, "responseShape")) return { codes: [...codes], decision };
  const responseShape = value.responseShape;
  if (!codes.includes("coordinator_response_invalid") || !isPublicAuditV2ResponseShape(responseShape)) return null;
  return { codes: [...codes], decision, responseShape };
}

function isDecisionSummary(value: unknown): value is PublicAuditV2ConsentDecisionSummary {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, DECISION_KEYS)) return false;
  if (!Object.hasOwn(value, "status") || !Object.hasOwn(value, "motive") || !Object.hasOwn(value, "detail")) return false;
  const { status, motive, detail } = value;
  if (!(PUBLISHED_CONSENT_STAGE_STATUSES_V2 as readonly unknown[]).includes(status)) return false;
  if (!(PUBLISHED_CONSENT_STAGE_MOTIVES_V2 as readonly unknown[]).includes(motive)) return false;
  return detail === null || (typeof detail === "string" && BROWSER_CODE_SET.has(detail));
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input) && Object.getPrototypeOf(input) === Object.prototype;
}

function hasOnlyKeys(input: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(input).every((key) => allowed.includes(key));
}
