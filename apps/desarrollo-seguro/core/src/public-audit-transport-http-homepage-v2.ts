import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import { isCanonicalHostname, isCanonicalUtc, isIntegerInRange, isRecord } from "./public-audit-strict-guards-v2.js";

/**
 * Contrato de la evidencia de transporte `transport_http_homepage` (V2). Es la respuesta medida de la portada por
 * `http://` con la petición de DS-HTTP-01 que ya existe, antes de cualquier elección de consentimiento.
 * Es un hecho separado del bundle de captura y de la navegación: no las altera. Esta unidad define tipo, parser y
 * validación causal; no compone la run ni se consume desde el worker (tarea posterior).
 */
export const PUBLIC_AUDIT_TRANSPORT_HTTP_HOMEPAGE_KIND_V2 = "transport_http_homepage" as const;
export const PUBLIC_AUDIT_HTTPS_MISSING_RULE_V2 = "https_redirect_missing_v1" as const;
export const PUBLIC_AUDIT_HTTPS_MISSING_FINDING_CODE_V2 = "https_redirect_missing" as const;

const EVIDENCE_KEYS = ["kind", "evidenceRef", "hostname", "phase", "checkpoint", "observedAt", "scheme", "statusCode"] as const;
const EVIDENCE_OPTIONAL_KEYS = ["redirectsToHttps"] as const;

export type TransportHttpHomepageEvidenceV2 = {
  kind: typeof PUBLIC_AUDIT_TRANSPORT_HTTP_HOMEPAGE_KIND_V2;
  evidenceRef: string;
  hostname: string;
  phase: "before_consent";
  checkpoint: "initial";
  observedAt: string;
  scheme: "http";
  statusCode: number;
  /** Solo `true`: la primera respuesta (3xx) redirigió a https. Ausente en una respuesta que se sirvió por http. */
  redirectsToHttps?: true;
};

function hasKeys(input: Record<string, unknown>): boolean {
  const keys = Reflect.ownKeys(input);
  return EVIDENCE_KEYS.every((key) => Object.hasOwn(input, key)) &&
    keys.every((key) => typeof key === "string" && ((EVIDENCE_KEYS as readonly string[]).includes(key) ||
      (EVIDENCE_OPTIONAL_KEYS as readonly string[]).includes(key)));
}

/** Parsea un hecho `transport_http_homepage`. Cualquier campo extra, ausente o mal formado es un error, no un valor por defecto. */
export function parseTransportHttpHomepageEvidenceV2(input: unknown): TransportHttpHomepageEvidenceV2 {
  if (!isRecord(input) || !hasKeys(input) ||
      input.kind !== PUBLIC_AUDIT_TRANSPORT_HTTP_HOMEPAGE_KIND_V2 ||
      typeof input.evidenceRef !== "string" || input.evidenceRef.length < 1 || input.evidenceRef.length > 100 ||
      !isCanonicalHostname(input.hostname) || input.phase !== "before_consent" || input.checkpoint !== "initial" ||
      !isCanonicalUtc(input.observedAt) || input.scheme !== "http" ||
      !isIntegerInRange(input.statusCode, 100, 599) ||
      Object.hasOwn(input, "redirectsToHttps") && (input.redirectsToHttps !== true || input.statusCode < 300 || input.statusCode > 399)) {
    throw new Error("public_audit_transport_http_homepage_evidence_invalid");
  }
  return {
    kind: PUBLIC_AUDIT_TRANSPORT_HTTP_HOMEPAGE_KIND_V2,
    evidenceRef: input.evidenceRef,
    hostname: input.hostname,
    phase: "before_consent",
    checkpoint: "initial",
    observedAt: input.observedAt,
    scheme: "http",
    statusCode: input.statusCode,
    ...(input.redirectsToHttps === true ? { redirectsToHttps: true as const } : {}),
  };
}

/**
 * Hallazgo técnico grave: la portada se sirvió por HTTP sin cifrar, sin redirección a HTTPS. Solo una respuesta 2xx
 * prueba que se sirvió contenido. Un 3xx no se sigue, un 4xx/5xx o una ausencia de respuesta no prueba nada.
 */
export function evaluatePublicAuditHttpsMissingFindingV2(
  evidence: readonly TransportHttpHomepageEvidenceV2[],
  findingId: string,
): PublicAuditFindingV1 | null {
  const evidenceRefs = evidence
    .filter(({ statusCode }) => statusCode >= 200 && statusCode <= 299)
    .map(({ evidenceRef }) => evidenceRef);
  if (evidenceRefs.length === 0) return null;
  return {
    findingId,
    findingCode: PUBLIC_AUDIT_HTTPS_MISSING_FINDING_CODE_V2,
    classification: "technical",
    phase: "before_consent",
    status: "accredited",
    severity: "grave",
    certainty: "confirmed",
    evidenceRefs: [...new Set(evidenceRefs)],
    sourceRefs: [],
    legalBasisRefs: [],
  };
}

/**
 * Validación causal: el hallazgo publicado debe ser exactamente el que prueban los hechos medidos. Recalcula desde
 * los hechos parseados; un hecho inválido, una referencia inexistente o un campo alterado hacen fallar la validación.
 */
export function validatePublicAuditHttpsMissingFindingV2(
  finding: unknown,
  evidence: readonly unknown[],
): boolean {
  try {
    const facts = evidence.map(parseTransportHttpHomepageEvidenceV2);
    if (!isRecord(finding) || typeof finding.findingId !== "string") return false;
    const expected = evaluatePublicAuditHttpsMissingFindingV2(facts, finding.findingId);
    if (expected === null) return false;
    return finding.findingCode === PUBLIC_AUDIT_HTTPS_MISSING_FINDING_CODE_V2 &&
      sameFields(finding, expected);
  } catch {
    return false;
  }
}

/** Compara dos hallazgos campo a campo, sin depender del orden de las claves y sin admitir campos extra. */
function sameFields(actual: Record<string, unknown>, expected: PublicAuditFindingV1): boolean {
  const keys = Object.keys(expected);
  if (Object.keys(actual).length !== keys.length) return false;
  return keys.every((key) => JSON.stringify(actual[key]) === JSON.stringify(expected[key as keyof PublicAuditFindingV1]));
}
