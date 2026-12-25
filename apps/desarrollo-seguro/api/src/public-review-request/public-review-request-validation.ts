import { normalizePublicAuditHostname } from "@desarrolloseguro/core";
import { containsControlCharacter } from "../review-mail/control-characters.js";

export const REVIEW_REQUEST_TYPES = [
  "factual_error",
  "personal_data_rectification",
  "personal_data_erasure",
  "other_review",
] as const;
export type ReviewRequestType = (typeof REVIEW_REQUEST_TYPES)[number];

export type ValidatedPublicReviewRequest = {
  hostname: string;
  reportId: string;
  reason: string;
  contactEmail: string;
  requestType: ReviewRequestType;
  requesterName: string | null;
  identityVerificationProvided: boolean;
  evidence: string | null;
};

/** Código cerrado de validación. Se devuelve tal cual al cliente: nunca incluye el valor recibido. */
export class PublicReviewRequestValidationError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "PublicReviewRequestValidationError";
  }
}

const KNOWN_FIELDS: ReadonlySet<string> = new Set([
  "hostname",
  "reportReference",
  "reason",
  "contactEmail",
  "requestType",
  "requesterName",
  "identityVerificationProvided",
  "evidence",
]);
// Dictamen 40 A3: solo la rectificación exige la casilla de autorización. La supresión no la lleva.
const IDENTITY_REQUIRED_TYPES: ReadonlySet<ReviewRequestType> = new Set(["personal_data_rectification"]);
const REASON_MAX_CHARACTERS = 2000;
const EVIDENCE_MAX_CHARACTERS = 2000;
const NAME_MAX_CHARACTERS = 200;
const EMAIL_MAX_CHARACTERS = 254;
const REFERENCE_MAX_CHARACTERS = 2048;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/u;
const REPORT_PATH = "/app/v2/";
const REPORT_QUERY_PARAMETER = "audit-report";

/** Valida el cuerpo del formulario. Lista cerrada de campos; motivo sin truncado; errores con código cerrado. */
export function validatePublicReviewRequest(body: unknown): ValidatedPublicReviewRequest {
  if (!isPlainObject(body)) throw fail("review_request_body_invalid");
  for (const key of Object.keys(body)) {
    if (!KNOWN_FIELDS.has(key)) throw fail("review_request_field_unknown");
  }

  const hostname = parseHostname(body.hostname);
  const reportId = parseReportReference(body.reportReference);
  const reason = parseReason(body.reason);
  const contactEmail = parseEmail(body.contactEmail);
  const requestType = parseRequestType(body.requestType);
  const requesterName = parseOptionalName(body.requesterName);
  const identityVerificationProvided = parseFlag(body.identityVerificationProvided);
  const evidence = parseOptionalEvidence(body.evidence);

  if (IDENTITY_REQUIRED_TYPES.has(requestType) && !identityVerificationProvided) {
    throw fail("review_request_identity_verification_required");
  }

  return {
    hostname,
    reportId,
    reason,
    contactEmail,
    requestType,
    requesterName,
    identityVerificationProvided,
    evidence,
  };
}

function parseHostname(value: unknown): string {
  if (typeof value !== "string") throw fail("review_request_hostname_invalid");
  try {
    return normalizePublicAuditHostname(value.trim());
  } catch {
    throw fail("review_request_hostname_invalid");
  }
}

/** Acepta el UUID del informe o un enlace /app/v2/?audit-report=<uuid>. Devuelve siempre el UUID en minúsculas. */
function parseReportReference(value: unknown): string {
  if (typeof value !== "string" || value.length > REFERENCE_MAX_CHARACTERS) {
    throw fail("review_request_report_reference_invalid");
  }
  const trimmed = value.trim();
  if (UUID_PATTERN.test(trimmed)) return trimmed.toLowerCase();

  let url: URL;
  try {
    url = new URL(trimmed, "https://reference.invalid");
  } catch {
    throw fail("review_request_report_reference_invalid");
  }
  const reportId = url.searchParams.get(REPORT_QUERY_PARAMETER);
  if (url.pathname !== REPORT_PATH || reportId === null || !UUID_PATTERN.test(reportId)) {
    throw fail("review_request_report_reference_invalid");
  }
  return reportId.toLowerCase();
}

function parseReason(value: unknown): string {
  if (typeof value !== "string") throw fail("review_request_reason_invalid");
  const trimmed = value.trim();
  if (trimmed.length === 0 || containsControlCharacter(trimmed, true)) {
    throw fail("review_request_reason_invalid");
  }
  if (Array.from(trimmed).length > REASON_MAX_CHARACTERS) {
    throw fail("review_request_reason_too_long");
  }
  return trimmed;
}

function parseEmail(value: unknown): string {
  if (typeof value !== "string") throw fail("review_request_email_invalid");
  const trimmed = value.trim();
  if (
    trimmed.length > EMAIL_MAX_CHARACTERS ||
    containsControlCharacter(trimmed) ||
    !EMAIL_PATTERN.test(trimmed)
  ) {
    throw fail("review_request_email_invalid");
  }
  return trimmed;
}

function parseRequestType(value: unknown): ReviewRequestType {
  if (typeof value !== "string" || !(REVIEW_REQUEST_TYPES as readonly string[]).includes(value)) {
    throw fail("review_request_type_invalid");
  }
  return value as ReviewRequestType;
}

function parseOptionalName(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw fail("review_request_name_invalid");
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > NAME_MAX_CHARACTERS || containsControlCharacter(trimmed)) {
    throw fail("review_request_name_invalid");
  }
  return trimmed;
}

function parseOptionalEvidence(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw fail("review_request_evidence_invalid");
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (containsControlCharacter(trimmed, true)) throw fail("review_request_evidence_invalid");
  if (Array.from(trimmed).length > EVIDENCE_MAX_CHARACTERS) throw fail("review_request_evidence_too_long");
  return trimmed;
}

function parseFlag(value: unknown): boolean {
  if (value === undefined) return false;
  if (typeof value !== "boolean") throw fail("review_request_body_invalid");
  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(code: string): PublicReviewRequestValidationError {
  return new PublicReviewRequestValidationError(code);
}
