export type PublicAuditLunaResponsesErrorCodeV1 =
  | "configuration_invalid"
  | "input_invalid"
  | "cancelled"
  | "timeout"
  | "transport"
  | "provider_http"
  | "response_too_large"
  | "response_incomplete"
  | "model_refusal"
  | "response_invalid";

export class PublicAuditLunaResponsesErrorV1 extends Error {
  readonly code: PublicAuditLunaResponsesErrorCodeV1;
  readonly status?: number;

  constructor(code: PublicAuditLunaResponsesErrorCodeV1, status?: number) {
    super(`public_audit_luna_${code}`);
    this.name = "PublicAuditLunaResponsesErrorV1";
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}
