// Registro de evidencia interna del procedimiento Didomi (especificación:
// didomi-procedure-custom-domains-v1.md, sección 3). Sin valores por defecto:
// un campo ausente rechaza el registro con su código.

export const DIDOMI_EVIDENCE_REQUIRED_FIELDS = [
  "url",
  "initiator",
  "responseStatus",
  "configPresent",
  "capturedAt",
] as const;

export type DidomiEvidenceField = (typeof DIDOMI_EVIDENCE_REQUIRED_FIELDS)[number];

export interface DidomiEvidenceInput {
  readonly url?: string;
  readonly initiator?: string;
  readonly responseStatus?: number;
  readonly configPresent?: boolean;
  readonly capturedAt?: string;
}

export interface DidomiEvidenceRecord {
  readonly url: string;
  readonly initiator: string;
  readonly responseStatus: number;
  readonly configPresent: boolean;
  readonly capturedAt: string;
}

export type DidomiEvidenceResult =
  | { readonly ok: true; readonly record: DidomiEvidenceRecord }
  | { readonly ok: false; readonly code: `missing_field:${DidomiEvidenceField}` | "invalid_response_status" | "invalid_captured_at" };

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

// ISO 8601 con fecha, hora y desfase explícito (Z o ±hh:mm). Date.parse acepta otros formatos.
const ISO_8601_UTC_OR_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/u;

function isIso8601Timestamp(value: string): boolean {
  return ISO_8601_UTC_OR_OFFSET.test(value) && !Number.isNaN(Date.parse(value));
}

export function buildDidomiEvidenceRecord(input: DidomiEvidenceInput): DidomiEvidenceResult {
  for (const field of DIDOMI_EVIDENCE_REQUIRED_FIELDS) {
    const value = input[field];
    const present = field === "responseStatus"
      ? typeof value === "number"
      : field === "configPresent"
        ? typeof value === "boolean"
        : isNonEmptyString(value);
    if (!present) {
      return { ok: false, code: `missing_field:${field}` };
    }
  }

  const responseStatus = input.responseStatus as number;
  if (!Number.isInteger(responseStatus) || responseStatus < 100 || responseStatus > 599) {
    return { ok: false, code: "invalid_response_status" };
  }

  const capturedAt = input.capturedAt as string;
  if (!isIso8601Timestamp(capturedAt)) {
    return { ok: false, code: "invalid_captured_at" };
  }

  return {
    ok: true,
    record: {
      url: input.url as string,
      initiator: input.initiator as string,
      responseStatus,
      configPresent: input.configPresent as boolean,
      capturedAt,
    },
  };
}
