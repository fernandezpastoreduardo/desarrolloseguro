import { PUBLIC_AUDIT_FAILURE_CAUSES_V2 } from "./public-audit-failure-category-map.js";
import { isAssemblyRejectionV2 } from "./public-audit-assembly-rejection-v2.js";
import { readPublicAuditV2BrowserDiagnostic } from "./public-audit-v2-browser-diagnostic.js";
import { readPublicAuditV2ConsentDiagnosis } from "./public-audit-v2-consent-stage-diagnosis.js";
import { isPublicAuditV2TransparencyUnmeasuredList } from "./public-audit-v2-transparency-causes.js";

/** Vocabulario cerrado de la parte rechazada. Es lo único que sale en el diagnóstico: nunca claves ni valores. */
export const PROCESSOR_RESULT_REJECTIONS_V2 = [
  "analysisId", "browserDiagnostic", "consentDiagnosis", "resultKeys", "resultIds", "requestedUrl404Context",
  "captureFacts", "run", "report", "transparencyUnmeasured", "visualEvidence", "clarityEvidence", "failureShape",
] as const;
export type ProcessorResultRejectionV2 = (typeof PROCESSOR_RESULT_REJECTIONS_V2)[number];

type Claim = { jobId: string; hostname: string; profileVersion: string; targetUrl: string };
type Input = Record<string, unknown>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const FAILURE_CODES = [
  "capture_failed", "consent_incomplete", "deterministic_check_failed", "luna_unavailable",
  "report_validation_failed", "persistence_failed", "lease_expired",
] as const;
const FAILURE_STAGES = ["admission", "capture", "deterministic_checks", "luna", "assembly", "cleanup"] as const;

/** Qué parte del resultado del procesador no cumple el contrato; `null` si el resultado es válido. */
export function processorResultRejectionOf(input: unknown, claim: Claim): ProcessorResultRejectionV2 | null {
  if (!isPlainRecord(input) || input.analysisId !== claim.jobId) return "analysisId";
  if (input.outcome === "ready_for_persistence" || input.outcome === "incomplete") return successRejectionOf(input, claim);
  return isValidFailure(input) ? null : "failureShape";
}

function successRejectionOf(input: Input, claim: Claim): ProcessorResultRejectionV2 | null {
  const hasDiagnostic = Object.hasOwn(input, "browserDiagnostic");
  const hasConsentDiagnosis = Object.hasOwn(input, "consentDiagnosis");
  // Los dos diagnósticos son internos y acompañan a cualquier resultado: un informe `complete` también los lleva, por
  // ejemplo `after_reject_control_not_found` en un sitio sin opción de rechazo. Solo se exige su forma cerrada.
  if (hasDiagnostic && readPublicAuditV2BrowserDiagnostic(input.browserDiagnostic) === null) return "browserDiagnostic";
  if (hasConsentDiagnosis && readPublicAuditV2ConsentDiagnosis(input.consentDiagnosis) === null) return "consentDiagnosis";
  const hasUnmeasured = Object.hasOwn(input, "transparencyUnmeasured");
  if (hasUnmeasured && !isPublicAuditV2TransparencyUnmeasuredList(input.transparencyUnmeasured)) return "transparencyUnmeasured";
  const optionalKeys = [...(hasDiagnostic ? ["browserDiagnostic"] : []), ...(hasConsentDiagnosis ? ["consentDiagnosis"] : []),
    ...(Object.hasOwn(input, "visualEvidence") ? ["visualEvidence"] : []),
    ...(hasUnmeasured ? ["transparencyUnmeasured"] : []),
    ...(Object.hasOwn(input, "clarityEvidence") ? ["clarityEvidence"] : [])];
  if (!exactKeys(input, ["outcome", "analysisId", "runId", "requestId", "reportId", "run", "captureFacts", "report",
    "requestedUrl404Context"], optionalKeys)) return "resultKeys";
  if (!isUuid(input.runId) || !isUuid(input.requestId) || !isUuid(input.reportId) ||
      new Set([claim.jobId, input.runId, input.requestId, input.reportId]).size !== 4) return "resultIds";
  if (!isRequestedUrl404Context(input.requestedUrl404Context, input.requestId, claim.targetUrl)) return "requestedUrl404Context";
  return aggregateRejectionOf(input, claim);
}

function aggregateRejectionOf(input: Input, claim: Claim): ProcessorResultRejectionV2 | null {
  const status = input.outcome === "incomplete" ? "incomplete" : "complete";
  const { captureFacts: facts, run, report } = input;
  if (!isPlainRecord(facts) || facts.contractVersion !== 2 || facts.analysisId !== claim.jobId ||
      facts.runId !== input.runId || facts.requestId !== input.requestId ||
      facts.requestedHostname !== claim.hostname) return "captureFacts";
  if (!isPlainRecord(run) || run.policyVersion !== "public-audit-run-v2" || run.runId !== input.runId ||
      run.hostname !== claim.hostname || run.profileVersion !== claim.profileVersion || run.status !== status ||
      typeof run.startedAt !== "string" || typeof run.completedAt !== "string") return "run";
  if (!isPlainRecord(report) || report.policyVersion !== "public-audit-published-report-v2" ||
      report.reportId !== input.reportId || report.runId !== input.runId || report.hostname !== claim.hostname ||
      report.profileVersion !== claim.profileVersion || report.status !== status || report.startedAt !== run.startedAt ||
      report.completedAt !== run.completedAt || report.finalHostname !== run.finalHostname ||
      report.finalScheme !== run.finalScheme) return "report";
  if (!isSealedVisualEvidence(input, report)) return "visualEvidence";
  return isSealedClarityEvidence(input, report) ? null : "clarityEvidence";
}

/** Las imágenes cifradas acompañan exactamente a un informe que publica sus hashes. */
function isSealedVisualEvidence(input: Input, report: Input): boolean {
  if (!Object.hasOwn(input, "visualEvidence")) return !Object.hasOwn(report, "visualEvidence");
  return Object.hasOwn(report, "visualEvidence") && Array.isArray(input.visualEvidence) && input.visualEvidence.length > 0 &&
    input.visualEvidence.every((row) => isPlainRecord(row) && exactKeys(row,
      ["evidenceRef", "load", "region", "url", "capturedAt", "sha256", "iv", "authTag", "ciphertext"]));
}

/** El registro cifrado de Clarity solo acompaña a un informe que dice haber visto la petición. */
function isSealedClarityEvidence(input: Input, report: Input): boolean {
  if (!Object.hasOwn(input, "clarityEvidence")) return true;
  return (Object.hasOwn(report, "clarityBeforeChoice") || Object.hasOwn(report, "beforeChoiceConnections")) &&
    Array.isArray(input.clarityEvidence) && input.clarityEvidence.length > 0 &&
    input.clarityEvidence.every((row) => isPlainRecord(row) && exactKeys(row,
      [...(Object.hasOwn(row, "control") ? ["control"] : []), "evidenceRef", "load", "sequence", "observedAt", "bodySha256", "result", "iv", "authTag", "ciphertext"]));
}

function isValidFailure(input: Input): boolean {
  return input.outcome === "failed" &&
    exactKeys(input, ["outcome", "analysisId", "failureCode", "stage"], ["failureCause", "assemblyRejection"]) &&
    isOneOf(FAILURE_CODES, input.failureCode) && isOneOf(FAILURE_STAGES, input.stage) &&
    (!Object.hasOwn(input, "failureCause") || isOneOf(PUBLIC_AUDIT_FAILURE_CAUSES_V2, input.failureCause)) &&
    (!Object.hasOwn(input, "assemblyRejection") || isAssemblyRejectionV2(input.assemblyRejection));
}

function isRequestedUrl404Context(input: unknown, requestId: unknown, targetUrl: string): boolean {
  if (!isPlainRecord(input) || !exactKeys(input, ["requestId", "targetUrl", "openedTargetUrls"]) ||
      input.requestId !== requestId || input.targetUrl !== targetUrl || !isPlainRecord(input.openedTargetUrls) ||
      !exactKeys(input.openedTargetUrls, ["reject", "accept_withdraw"])) return false;
  return input.openedTargetUrls.reject === targetUrl && input.openedTargetUrls.accept_withdraw === targetUrl;
}

function exactKeys(input: Input, keys: readonly string[], optionalKeys: readonly string[] = []): boolean {
  const allowed = [...keys, ...optionalKeys];
  return Object.keys(input).every((key) => allowed.includes(key)) && keys.every((key) => Object.hasOwn(input, key));
}

function isPlainRecord(input: unknown): input is Input {
  return typeof input === "object" && input !== null && !Array.isArray(input) && Object.getPrototypeOf(input) === Object.prototype;
}

function isUuid(input: unknown): input is string {
  return typeof input === "string" && UUID.test(input);
}

function isOneOf(values: readonly string[], input: unknown): boolean {
  return typeof input === "string" && values.includes(input);
}
