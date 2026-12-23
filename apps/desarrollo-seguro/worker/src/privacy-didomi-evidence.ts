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
  if (Number.isNaN(Date.parse(capturedAt))) {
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
