import type { PublicAuditHstsPolicyV2 } from "./public-audit-hsts-policy-v2.js";

/**
 * Contrato del hecho `transport_hsts_policy` (HSTS-2): la política HSTS leída de la respuesta HTTPS del documento final.
 * Es autocontenido (sin `branch`, como `transport_http_homepage`) y su validez la fija este parser. No es un booleano
 * de V1: el estado `not_observed` y `not_evaluated` nunca llevan campos de política.
 */
export const PUBLIC_AUDIT_TRANSPORT_HSTS_POLICY_KIND_V2 = "transport_hsts_policy" as const;

export type TransportHstsPolicyEvidenceV2 = {
  kind: typeof PUBLIC_AUDIT_TRANSPORT_HSTS_POLICY_KIND_V2;
  evidenceRef: string;
  phase: "before_consent";
  checkpoint: "initial";
  hostname: string;
  observedAt: string;
  state: PublicAuditHstsPolicyV2["state"];
  maxAgeSeconds: number | null;
  includeSubDomains: boolean | null;
};

const KEYS = [
  "kind", "evidenceRef", "phase", "checkpoint", "hostname", "observedAt", "state", "maxAgeSeconds", "includeSubDomains",
] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const HOSTNAME = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/u;
const STATES = ["active", "not_observed", "not_evaluated"] as const;

/** Parsea un hecho `transport_hsts_policy`. Cualquier campo extra, ausente o inconsistente es un error. */
export function parseTransportHstsPolicyEvidenceV2(input: unknown): TransportHstsPolicyEvidenceV2 {
  if (!isRecord(input) || Object.keys(input).length !== KEYS.length || !KEYS.every((key) => Object.hasOwn(input, key))) {
    invalid();
  }
  if (input.kind !== PUBLIC_AUDIT_TRANSPORT_HSTS_POLICY_KIND_V2 || typeof input.evidenceRef !== "string" ||
      !UUID.test(input.evidenceRef) || input.phase !== "before_consent" || input.checkpoint !== "initial" ||
      typeof input.hostname !== "string" || !HOSTNAME.test(input.hostname) || !isCanonicalUtc(input.observedAt) ||
      !STATES.includes(input.state as never)) {
    invalid();
  }
  const state = input.state as PublicAuditHstsPolicyV2["state"];
  if (state === "active") {
    if (!Number.isSafeInteger(input.maxAgeSeconds) || (input.maxAgeSeconds as number) <= 0 ||
        typeof input.includeSubDomains !== "boolean") {
      invalid();
    }
  } else if (input.maxAgeSeconds !== null || input.includeSubDomains !== null) {
    invalid();
  }
  return {
    kind: PUBLIC_AUDIT_TRANSPORT_HSTS_POLICY_KIND_V2,
    evidenceRef: input.evidenceRef,
    phase: "before_consent",
    checkpoint: "initial",
    hostname: input.hostname,
    observedAt: input.observedAt as string,
    state,
    maxAgeSeconds: input.maxAgeSeconds as number | null,
    includeSubDomains: input.includeSubDomains as boolean | null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCanonicalUtc(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

function invalid(): never {
  throw new Error("public_audit_transport_hsts_policy_evidence_invalid");
}
