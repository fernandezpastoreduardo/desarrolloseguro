export type PublicAuditLunaResponsesErrorCodeV2 =
  | "configuration_invalid" | "input_invalid" | "cancelled" | "timeout" | "transport"
  | "provider_http" | "response_too_large" | "response_incomplete" | "model_refusal" | "response_invalid";

export class PublicAuditLunaResponsesErrorV2 extends Error {
  readonly code: PublicAuditLunaResponsesErrorCodeV2;
  readonly status?: number;

  constructor(code: PublicAuditLunaResponsesErrorCodeV2, status?: number) {
    super(`public_audit_luna_v2_${code}`);
    this.name = "PublicAuditLunaResponsesErrorV2";
    this.code = code;
    if (status !== undefined) this.status = status;
  }
}
