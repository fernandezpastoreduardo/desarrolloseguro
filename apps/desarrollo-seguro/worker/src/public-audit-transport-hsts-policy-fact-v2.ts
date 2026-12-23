import {
  parseTransportHstsPolicyEvidenceV2,
  type PublicAuditHstsPolicyV2,
  type TransportHstsPolicyEvidenceV2,
} from "@desarrolloseguro/core";

/**
 * Convierte la política HSTS leída de la respuesta HTTPS del documento final (sonda de transporte) en el hecho
 * `transport_hsts_policy`. No hace peticiones. Los campos de política solo existen en el estado `active`; en los demás
 * estados quedan en `null`, como exige el parser.
 */
export function buildTransportHstsPolicyFactV2(input: {
  policy: PublicAuditHstsPolicyV2;
  hostname: string;
  evidenceRef: string;
  observedAt: string;
}): TransportHstsPolicyEvidenceV2 {
  const active = input.policy.state === "active" ? input.policy : null;
  return parseTransportHstsPolicyEvidenceV2({
    kind: "transport_hsts_policy",
    evidenceRef: input.evidenceRef,
    phase: "before_consent",
    checkpoint: "initial",
    hostname: input.hostname,
    observedAt: input.observedAt,
    state: input.policy.state,
    maxAgeSeconds: active?.maxAgeSeconds ?? null,
    includeSubDomains: active?.includeSubDomains ?? null,
  });
}
