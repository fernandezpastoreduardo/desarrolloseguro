import { PUBLIC_AUDIT_CERTAINTIES_V1, PUBLIC_AUDIT_PHASES_V1, type PublicAuditPhaseV1 } from "./public-audit-contract-v1.js";
import {
  PUBLIC_AUDIT_PERFORMANCE_PROFILES_V1,
  PUBLIC_AUDIT_PERFORMANCE_STATUSES_V1,
  type PublicAuditPerformanceProfileV1,
  type PublicAuditPerformanceStatusV1,
} from "./public-audit-performance-measurement-v1.js";
import {
  isPublicAuditHeaderPresenceV1, pickPublicAuditHeaderPresenceV1, PUBLIC_AUDIT_HEADER_PRESENCE_KEYS_V1,
  type PublicAuditHeaderPresenceV1,
} from "./public-audit-header-presence-v1.js";
import { isRecord } from "./public-audit-strict-guards-v2.js";
import { PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOL_FIELDS_V1 } from "./public-audit-tls-obsolete-protocols-v1.js";
import {
  isPublicAuditCookieNameV2,
  isPublicAuditStorageKeyV2,
  PUBLIC_AUDIT_DOCUMENTED_ENDPOINTS_V1, type PublicAuditDocumentedEndpointV1, isPublicAuditAttemptedCategoriesV1, type PublicAuditAttemptedCategoryV1, PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2,
  PUBLIC_AUDIT_COOKIE_SAME_SITE_V2,
  PUBLIC_AUDIT_COOKIE_SET_BY_V2,
  PUBLIC_AUDIT_THIRD_PARTY_OUTCOMES_V2,
  PUBLIC_AUDIT_WEB_STORAGE_KINDS_V2,
} from "./public-audit-browser-before-choice-facts-v2.js";
import {
  isRecognizedStorageKeyV1,
  PUBLIC_AUDIT_UNRECOGNIZED_STORAGE_KEY_LABEL_PATTERN_V1,
} from "./public-audit-unrecognized-storage-key-labels-v1.js";
import {
  parsePublicAuditPublishedTrackerRecognitionV1,
  type PublicAuditPublishedTrackerRecognitionV1,
} from "./public-audit-tracker-recognition-v2.js";
import {
  checkStatusCoherence,
  isIdentifierProofAllowedV1,
  legacyCompletedProofs,
  PUBLIC_AUDIT_IDENTIFIER_COMPLETED_PROOFS_V1,
  PUBLIC_AUDIT_IDENTIFIER_MEASUREMENT_STATUSES_V1,
  PUBLIC_AUDIT_IDENTIFIER_PROOFS_V1,
  type PublicAuditIdentifierCompletedProofV1,
  type PublicAuditIdentifierMeasurementStatusV1,
  type PublicAuditIdentifierProofV1,
} from "./public-audit-identifier-transmission-v1.js";

export const PUBLIC_AUDIT_PUBLISHED_EVIDENCE_TYPES_V1 = [
  "network", "dns", "tls", "headers", "storage", "websocket", "send_beacon",
  "iframe", "script", "form", "consent", "entity_attribution",
  "cookie", "web_storage", "third_party_request",
  "identifier_measurement", "identifier_transmission", "performance_measurement", "transport_http_homepage", "transport_hsts_policy",
] as const;
/** Filas de la medición sin cookies (C3b-1 y tras rechazar). Solo existen en `before_consent` o `rejected`; no declaran categoría de dato. */
const IDENTIFIER_PROVIDER_ID = /^[a-z0-9-]{1,64}$/u;
export const PUBLIC_AUDIT_DATA_CATEGORIES_V1 = [
  "network_metadata", "cookie_identifier", "storage_identifier", "form_field",
  "websocket_payload", "beacon_payload", "unknown",
] as const;

const MAX_EVIDENCE = 10_000;
const MAX_FLOWS = 10_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

type EvidenceBase = {
  evidenceRef: string;
  phase: PublicAuditPhaseV1;
  observedAt: string;
};

export type PublicAuditPublishedEvidenceV1 = EvidenceBase & (
  | { type: "network"; hostname: string; resourceType: string; scheme: "http" | "https"; method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" | "OTHER"; outcome: "completed" | "failed" | "blocked" | "pending"; statusCode: number | null; dataCategory: (typeof PUBLIC_AUDIT_DATA_CATEGORIES_V1)[number] }
  | { type: "dns"; hostname: string; status: "resolved" | "resolution_failed"; aRecordCount: number | null; aaaaRecordCount: number | null; addressClass: "all_public" | "contains_non_public" | "unknown"; authorization: "authorized" | "blocked" | "unknown" }
  | { type: "tls"; hostname: string; protocol: "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3" | "other" | null; certificate: "valid" | "invalid" | "expired" | "self_signed" | "unknown"; hostnameMatch: "match" | "mismatch" | "unknown"; tls10Accepted?: boolean; tls11Accepted?: boolean }
  | ({ type: "headers"; hostname: string; statusCode: number; hsts: boolean; nosniff: boolean; frameProtection: boolean; referrerPolicy: boolean; csp: boolean } & Partial<PublicAuditHeaderPresenceV1>)
  | { type: "storage"; hostname: string; storageKind: "cookie" | "local_storage" | "session_storage" | "indexed_db"; operation: "read" | "write" | "delete"; dataCategory: (typeof PUBLIC_AUDIT_DATA_CATEGORIES_V1)[number] }
  | { type: "cookie"; hostname: string; name: string; secure: boolean; httpOnly: boolean; sameSite: (typeof PUBLIC_AUDIT_COOKIE_SAME_SITE_V2)[number]; session: boolean; setBy: (typeof PUBLIC_AUDIT_COOKIE_SET_BY_V2)[number]; firstParty: boolean; recognition: PublicAuditPublishedTrackerRecognitionV1 | null }
  | { type: "web_storage"; hostname: string; storageKind: (typeof PUBLIC_AUDIT_WEB_STORAGE_KINDS_V2)[number]; keyName: string; recognition: PublicAuditPublishedTrackerRecognitionV1 | null }
  | { type: "third_party_request"; hostname: string; resourceType: (typeof PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2)[number]; statusCode: number | null; outcome: (typeof PUBLIC_AUDIT_THIRD_PARTY_OUTCOMES_V2)[number]; hasIdentifierParam: boolean; documentedEndpoint?: PublicAuditDocumentedEndpointV1; attemptedCategories?: PublicAuditAttemptedCategoryV1[]; recognition: PublicAuditPublishedTrackerRecognitionV1 | null }
  | { type: "websocket"; hostname: string; direction: "opened" | "sent" | "received" | "closed"; outcome: "completed" | "failed" | "blocked"; dataCategory: (typeof PUBLIC_AUDIT_DATA_CATEGORIES_V1)[number] }
  | { type: "send_beacon"; hostname: string; outcome: "completed" | "failed" | "blocked"; dataCategory: (typeof PUBLIC_AUDIT_DATA_CATEGORIES_V1)[number] }
  | { type: "iframe" | "script"; hostname: string; outcome: "loaded" | "failed" | "blocked" }
  | { type: "form"; hostname: string; action: "synthetic_blocked" | "synthetic_observed"; dataCategory: "form_field" | "unknown" }
  | { type: "consent"; hostname: string; action: "reject_optional" | "accept_all" | "withdraw"; outcome: "performed" | "not_found" | "ambiguous" }
  | { type: "entity_attribution"; hostname: string; attribute: "service" | "organization" | "jurisdiction"; value: string; sourceRefs: string[] }
  | { type: "identifier_measurement"; status: PublicAuditIdentifierMeasurementStatusV1; completedProofs: PublicAuditIdentifierCompletedProofV1[] }
  | { type: "identifier_transmission"; providerId: string; proof: PublicAuditIdentifierProofV1; attempted?: true }
  /** Referencia de la fila `performance_measurement` de un perfil (solo números, perfil y estado; sin URLs ni valores de página). */
  | { type: "performance_measurement"; profile: PublicAuditPerformanceProfileV1; status: PublicAuditPerformanceStatusV1 }
  /** Respuesta de la portada por `http://` (hecho `transport_http_homepage`): host, esquema y código. Sin cuerpo ni cabeceras. */
  | { type: "transport_http_homepage"; hostname: string; scheme: "http"; statusCode: number; redirectsToHttps?: true }
  /** Política HSTS de la respuesta HTTPS del documento final (HSTS-2). Solo `active` lleva `maxAgeSeconds` e `includeSubDomains`. */
  | { type: "transport_hsts_policy"; hostname: string; state: "active" | "not_observed" | "not_evaluated"; maxAgeSeconds: number | null; includeSubDomains: boolean | null }
);

export type PublicAuditPublishedRecipientAttributionV1 = {
  name: string;
  evidenceRefs: string[];
  sourceRefs: string[];
};

export type PublicAuditPublishedDataFlowV1 = {
  phase: PublicAuditPhaseV1;
  dataCategory: (typeof PUBLIC_AUDIT_DATA_CATEGORIES_V1)[number];
  destinationHostname: string;
  evidenceRefs: string[];
  certainty: (typeof PUBLIC_AUDIT_CERTAINTIES_V1)[number];
  recipient: {
    service?: PublicAuditPublishedRecipientAttributionV1;
    organization?: PublicAuditPublishedRecipientAttributionV1;
    jurisdiction?: PublicAuditPublishedRecipientAttributionV1;
  };
};

export type PublicAuditPublishedEvidenceInputV1 = {
  evidence: unknown;
  dataFlows: unknown;
  recipientObservationStatus: unknown;
  sourceRefs: readonly string[];
};

export type PublicAuditPublishedEvidenceResultV1 = {
  evidence: PublicAuditPublishedEvidenceV1[];
  dataFlows: PublicAuditPublishedDataFlowV1[];
  recipientObservationStatus: "observed" | "none_observed" | "unknown";
};

export function parsePublicAuditPublishedEvidenceV1(input: PublicAuditPublishedEvidenceInputV1): PublicAuditPublishedEvidenceResultV1 {
  try {
    if (!isOneOf(["observed", "none_observed", "unknown"] as const, input.recipientObservationStatus)) invalid();
    const sourceRefs = new Set(input.sourceRefs);
    if (!Array.isArray(input.evidence) || input.evidence.length > MAX_EVIDENCE) invalid();
    const legacyMeasurementRefs = new Set<string>();
    const parsed = input.evidence.map((item) => parseEvidence(item, sourceRefs, legacyMeasurementRefs));
    const evidence = resolveLegacyIdentifierMeasurements(parsed, legacyMeasurementRefs);
    const evidenceByRef = new Map(evidence.map((item) => [item.evidenceRef, item]));
    if (evidenceByRef.size !== evidence.length) invalid();
    validateIdentifierRows(evidence);
    if (!Array.isArray(input.dataFlows) || input.dataFlows.length > MAX_FLOWS) invalid();
    const dataFlows = input.dataFlows.map((item) => parseDataFlow(item, evidenceByRef, sourceRefs));
    if (new Set(dataFlows.map((flow) => `${flow.phase}:${flow.dataCategory}:${flow.destinationHostname}:${flow.evidenceRefs.join(",")}`)).size !== dataFlows.length) invalid();
    if (input.recipientObservationStatus === "none_observed" && dataFlows.length !== 0 ||
        input.recipientObservationStatus === "observed" && dataFlows.length === 0 ||
        input.recipientObservationStatus === "unknown" && dataFlows.length !== 0) invalid();
    return { evidence, dataFlows, recipientObservationStatus: input.recipientObservationStatus };
  } catch {
    throw new Error("public_audit_published_evidence_invalid");
  }
}

/**
 * `completedProofs` de `identifier_measurement` es opcional al leer: los informes publicados antes de ese campo (p. ej.
 * los del 2026-12-19) no lo traen. Su valor se deriva con la misma regla que el transmisor, en
 * `resolveLegacyIdentifierMeasurements`. Los informes nuevos lo publican siempre; el productor no cambia.
 */
function parseEvidence(input: unknown, sourceRefs: ReadonlySet<string>, legacyMeasurementRefs: Set<string>): PublicAuditPublishedEvidenceV1 {
  if (!isRecord(input) || typeof input.evidenceRef !== "string" || !UUID.test(input.evidenceRef) ||
      !isOneOf(PUBLIC_AUDIT_PHASES_V1, input.phase) || !isCanonicalUtc(input.observedAt) ||
      typeof input.type !== "string" || !PUBLIC_AUDIT_PUBLISHED_EVIDENCE_TYPES_V1.includes(input.type as never)) invalid();
  const base = { evidenceRef: input.evidenceRef, phase: input.phase as PublicAuditPhaseV1, observedAt: input.observedAt as string };
  if (input.type === "network") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "resourceType", "scheme", "method", "outcome", "statusCode", "dataCategory"]);
    return { ...base, type: "network", hostname: host(input.hostname), resourceType: enumValue(input.resourceType, ["document", "stylesheet", "image", "media", "font", "script", "texttrack", "xhr", "fetch", "eventsource", "websocket", "manifest", "other"] as const), scheme: enumValue(input.scheme, ["http", "https"] as const), method: enumValue(input.method, ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "OTHER"] as const), outcome: enumValue(input.outcome, ["completed", "failed", "blocked", "pending"] as const), statusCode: nullableStatus(input.statusCode), dataCategory: dataCategory(input.dataCategory) };
  }
  if (input.type === "dns") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "status", "aRecordCount", "aaaaRecordCount", "addressClass", "authorization"]);
    return { ...base, type: "dns", hostname: host(input.hostname), status: enumValue(input.status, ["resolved", "resolution_failed"] as const), aRecordCount: nullableCount(input.aRecordCount), aaaaRecordCount: nullableCount(input.aaaaRecordCount), addressClass: enumValue(input.addressClass, ["all_public", "contains_non_public", "unknown"] as const), authorization: enumValue(input.authorization, ["authorized", "blocked", "unknown"] as const) };
  }
  if (input.type === "tls") {
    const obsoleteFields = PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOL_FIELDS_V1.filter((field) => Object.hasOwn(input, field));
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "protocol", "certificate", "hostnameMatch", ...obsoleteFields]);
    return { ...base, type: "tls", hostname: host(input.hostname), protocol: input.protocol === null ? null : enumValue(input.protocol, ["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3", "other"] as const), certificate: enumValue(input.certificate, ["valid", "invalid", "expired", "self_signed", "unknown"] as const), hostnameMatch: enumValue(input.hostnameMatch, ["match", "mismatch", "unknown"] as const), ...(obsoleteFields.includes("tls10Accepted") ? { tls10Accepted: boolean(input.tls10Accepted) } : {}), ...(obsoleteFields.includes("tls11Accepted") ? { tls11Accepted: boolean(input.tls11Accepted) } : {}) };
  }
  if (input.type === "headers") {
    const presenceKeys = PUBLIC_AUDIT_HEADER_PRESENCE_KEYS_V1.filter((key) => Object.hasOwn(input, key));
    if (presenceKeys.length !== 0 && (presenceKeys.length !== 4 || !isPublicAuditHeaderPresenceV1(input))) invalid();
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "statusCode", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp", ...presenceKeys]);
    return { ...base, type: "headers", hostname: host(input.hostname), statusCode: status(input.statusCode), hsts: boolean(input.hsts), nosniff: boolean(input.nosniff), frameProtection: boolean(input.frameProtection), referrerPolicy: boolean(input.referrerPolicy), csp: boolean(input.csp), ...pickPublicAuditHeaderPresenceV1(input) };
  }
  if (input.type === "storage") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "storageKind", "operation", "dataCategory"]);
    return { ...base, type: "storage", hostname: host(input.hostname), storageKind: enumValue(input.storageKind, ["cookie", "local_storage", "session_storage", "indexed_db"] as const), operation: enumValue(input.operation, ["read", "write", "delete"] as const), dataCategory: dataCategory(input.dataCategory) };
  }
  if (input.type === "cookie") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "name", "secure", "httpOnly", "sameSite", "session", "setBy", "firstParty", "recognition"]);
    return { ...base, type: "cookie", hostname: host(input.hostname), name: cookieName(input.name), secure: boolean(input.secure), httpOnly: boolean(input.httpOnly), sameSite: enumValue(input.sameSite, PUBLIC_AUDIT_COOKIE_SAME_SITE_V2), session: boolean(input.session), setBy: enumValue(input.setBy, PUBLIC_AUDIT_COOKIE_SET_BY_V2), firstParty: boolean(input.firstParty), recognition: parsePublicAuditPublishedTrackerRecognitionV1(input.recognition) };
  }
  if (input.type === "web_storage") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "storageKind", "keyName", "recognition"]);
    const recognition = parsePublicAuditPublishedTrackerRecognitionV1(input.recognition);
    const keyName = storageKey(input.keyName);
    // Privacidad: una clave no reconocida solo se publica con su etiqueta, nunca con su nombre real.
    if (!isRecognizedStorageKeyV1(recognition) && !PUBLIC_AUDIT_UNRECOGNIZED_STORAGE_KEY_LABEL_PATTERN_V1.test(keyName)) invalid();
    return { ...base, type: "web_storage", hostname: host(input.hostname), storageKind: enumValue(input.storageKind, PUBLIC_AUDIT_WEB_STORAGE_KINDS_V2), keyName, recognition };
  }
  if (input.type === "third_party_request") {
    const endpoint = Object.hasOwn(input, "documentedEndpoint")
      ? { documentedEndpoint: enumValue(input.documentedEndpoint, PUBLIC_AUDIT_DOCUMENTED_ENDPOINTS_V1) } : {};
    let attempted = {};
    if (Object.hasOwn(input, "attemptedCategories")) {
      if (!isPublicAuditAttemptedCategoriesV1(input.attemptedCategories, input.documentedEndpoint)) invalid();
      attempted = { attemptedCategories: [...input.attemptedCategories] };
    }
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "resourceType", "statusCode", "outcome", "hasIdentifierParam", "recognition", ...Object.keys(endpoint), ...Object.keys(attempted)]);
    return { ...endpoint, ...attempted, ...base, type: "third_party_request", hostname: host(input.hostname), resourceType: enumValue(input.resourceType, PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2), statusCode: nullableStatus(input.statusCode), outcome: enumValue(input.outcome, PUBLIC_AUDIT_THIRD_PARTY_OUTCOMES_V2), hasIdentifierParam: boolean(input.hasIdentifierParam), recognition: parsePublicAuditPublishedTrackerRecognitionV1(input.recognition) };
  }
  if (input.type === "websocket") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "direction", "outcome", "dataCategory"]);
    return { ...base, type: "websocket", hostname: host(input.hostname), direction: enumValue(input.direction, ["opened", "sent", "received", "closed"] as const), outcome: enumValue(input.outcome, ["completed", "failed", "blocked"] as const), dataCategory: dataCategory(input.dataCategory) };
  }
  if (input.type === "send_beacon") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "outcome", "dataCategory"]);
    return { ...base, type: "send_beacon", hostname: host(input.hostname), outcome: enumValue(input.outcome, ["completed", "failed", "blocked"] as const), dataCategory: dataCategory(input.dataCategory) };
  }
  if (input.type === "iframe" || input.type === "script") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "outcome"]);
    return { ...base, type: input.type, hostname: host(input.hostname), outcome: enumValue(input.outcome, ["loaded", "failed", "blocked"] as const) };
  }
  if (input.type === "form") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "action", "dataCategory"]);
    return { ...base, type: "form", hostname: host(input.hostname), action: enumValue(input.action, ["synthetic_blocked", "synthetic_observed"] as const), dataCategory: enumValue(input.dataCategory, ["form_field", "unknown"] as const) };
  }
  if (input.type === "consent") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "action", "outcome"]);
    return { ...base, type: "consent", hostname: host(input.hostname), action: enumValue(input.action, ["reject_optional", "accept_all", "withdraw"] as const), outcome: enumValue(input.outcome, ["performed", "not_found", "ambiguous"] as const) };
  }
  if (input.type === "identifier_measurement") {
    const requiredKeys = ["evidenceRef", "type", "phase", "observedAt", "status"];
    if (!requiredKeys.every((key) => Object.hasOwn(input, key)) ||
        Object.keys(input).some((key) => ![...requiredKeys, "completedProofs"].includes(key))) invalid();
    if (!isIdentifierPhase(base.phase)) invalid();
    const status = enumValue(input.status, PUBLIC_AUDIT_IDENTIFIER_MEASUREMENT_STATUSES_V1);
    if (!Object.hasOwn(input, "completedProofs")) {
      legacyMeasurementRefs.add(base.evidenceRef);
      return { ...base, type: "identifier_measurement", status, completedProofs: [] };
    }
    if (!Array.isArray(input.completedProofs)) invalid();
    const completedProofs = input.completedProofs.map((proof) => enumValue(proof, PUBLIC_AUDIT_IDENTIFIER_COMPLETED_PROOFS_V1));
    if (new Set(completedProofs).size !== completedProofs.length) invalid();
    checkStatusCoherence(status, completedProofs);
    checkPhaseProofs(base.phase, completedProofs);
    return { ...base, type: "identifier_measurement", status, completedProofs };
  }
  if (input.type === "identifier_transmission") {
    const attempted = Object.hasOwn(input, "attempted");
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "providerId", "proof", ...(attempted ? ["attempted"] : [])]);
    if (attempted && (input.attempted !== true || base.phase !== "rejected")) invalid();
    if (!isIdentifierPhase(base.phase) || typeof input.providerId !== "string" || !IDENTIFIER_PROVIDER_ID.test(input.providerId)) invalid();
    return { ...base, type: "identifier_transmission", providerId: input.providerId, proof: enumValue(input.proof, PUBLIC_AUDIT_IDENTIFIER_PROOFS_V1), ...(attempted ? { attempted: true as const } : {}) };
  }
  if (input.type === "performance_measurement") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "profile", "status"]);
    if (base.phase !== "before_consent") invalid();
    return { ...base, type: "performance_measurement", profile: enumValue(input.profile, PUBLIC_AUDIT_PERFORMANCE_PROFILES_V1), status: enumValue(input.status, PUBLIC_AUDIT_PERFORMANCE_STATUSES_V1) };
  }
  if (input.type === "transport_hsts_policy") {
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "state", "maxAgeSeconds", "includeSubDomains"]);
    if (base.phase !== "before_consent") invalid();
    const state = enumValue(input.state, ["active", "not_observed", "not_evaluated"] as const);
    if (state === "active") {
      if (!Number.isSafeInteger(input.maxAgeSeconds) || (input.maxAgeSeconds as number) <= 0 || typeof input.includeSubDomains !== "boolean") invalid();
    } else if (input.maxAgeSeconds !== null || input.includeSubDomains !== null) {
      invalid();
    }
    return { ...base, type: "transport_hsts_policy", hostname: host(input.hostname), state, maxAgeSeconds: input.maxAgeSeconds as number | null, includeSubDomains: input.includeSubDomains as boolean | null };
  }
  if (input.type === "transport_http_homepage") {
    const redirects = Object.hasOwn(input, "redirectsToHttps");
    exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "scheme", "statusCode", ...(redirects ? ["redirectsToHttps"] : [])]);
    if (base.phase !== "before_consent" || redirects && input.redirectsToHttps !== true) invalid();
    return {
      ...base, type: "transport_http_homepage", hostname: host(input.hostname), scheme: enumValue(input.scheme, ["http"] as const),
      statusCode: status(input.statusCode), ...(redirects ? { redirectsToHttps: true as const } : {}),
    };
  }
  exact(input, ["evidenceRef", "type", "phase", "observedAt", "hostname", "attribute", "value", "sourceRefs"]);
  const entitySourceRefs = references(input.sourceRefs, sourceRefs, false);
  if (entitySourceRefs.length === 0 || !isSafeName(input.value)) invalid();
  return { ...base, type: "entity_attribution", hostname: host(input.hostname), attribute: enumValue(input.attribute, ["service", "organization", "jurisdiction"] as const), value: input.value, sourceRefs: entitySourceRefs };
}

function parseDataFlow(input: unknown, evidenceByRef: ReadonlyMap<string, PublicAuditPublishedEvidenceV1>, sourceRefs: ReadonlySet<string>): PublicAuditPublishedDataFlowV1 {
  if (!isRecord(input)) invalid();
  exact(input, ["phase", "dataCategory", "destinationHostname", "evidenceRefs", "certainty", "recipient"]);
  const phase = enumValue(input.phase, PUBLIC_AUDIT_PHASES_V1);
  const category = dataCategory(input.dataCategory);
  const destinationHostname = host(input.destinationHostname);
  const evidenceRefs = references(input.evidenceRefs, new Set(evidenceByRef.keys()), true);
  const flowEvidence = evidenceRefs.map((ref) => evidenceByRef.get(ref)!);
  if (!flowEvidence.some((evidence) => evidence.phase === phase && "hostname" in evidence && evidence.hostname === destinationHostname && evidenceDataCategory(evidence) === category)) invalid();
  if (!isRecord(input.recipient)) invalid();
  const recipientKeys = ["service", "organization", "jurisdiction"];
  if (Object.keys(input.recipient).some((key) => !recipientKeys.includes(key))) invalid();
  const recipient: PublicAuditPublishedDataFlowV1["recipient"] = {};
  for (const key of recipientKeys as Array<keyof PublicAuditPublishedDataFlowV1["recipient"]>) {
    if (!Object.hasOwn(input.recipient, key)) continue;
    const attribution = parseAttribution(input.recipient[key], key, destinationHostname, phase, evidenceByRef, sourceRefs);
    recipient[key] = attribution;
  }
  return { phase, dataCategory: category, destinationHostname, evidenceRefs, certainty: enumValue(input.certainty, PUBLIC_AUDIT_CERTAINTIES_V1), recipient };
}

function parseAttribution(input: unknown, kind: "service" | "organization" | "jurisdiction", hostname: string, phase: PublicAuditPhaseV1, evidenceByRef: ReadonlyMap<string, PublicAuditPublishedEvidenceV1>, sourceRefs: ReadonlySet<string>): PublicAuditPublishedRecipientAttributionV1 {
  if (!isRecord(input)) invalid();
  exact(input, ["name", "evidenceRefs", "sourceRefs"]);
  if (!isSafeName(input.name)) invalid();
  const evidenceRefs = references(input.evidenceRefs, new Set(evidenceByRef.keys()), true);
  const attributionEvidence = evidenceRefs.map((ref) => evidenceByRef.get(ref)!);
  if (!attributionEvidence.some((evidence) => evidence.type === "entity_attribution" && evidence.attribute === kind &&
      evidence.hostname === hostname && evidence.phase === phase && evidence.value === input.name)) invalid();
  const citedSources = references(input.sourceRefs, sourceRefs, true);
  if (!attributionEvidence.some((evidence) => evidence.type === "entity_attribution" && evidence.value === input.name &&
      evidence.sourceRefs.some((sourceRef) => citedSources.includes(sourceRef)))) invalid();
  return { name: input.name, evidenceRefs, sourceRefs: citedSources };
}

type IdentifierMeasurementRowV1 = Extract<PublicAuditPublishedEvidenceV1, { type: "identifier_measurement" }>;
type IdentifierTransmissionRowV1 = Extract<PublicAuditPublishedEvidenceV1, { type: "identifier_transmission" }>;

/** Fases que admiten filas de identificador: antes de elegir y tras rechazar (checkpoint `after_action`). */
function isIdentifierPhase(phase: PublicAuditPhaseV1): boolean {
  return phase === "before_consent" || phase === "rejected";
}

/**
 * Deriva `completedProofs` de las filas `identifier_measurement` que no lo traen (informes antiguos). Usa la regla del
 * transmisor con los proveedores de su misma fase: `measured` completa las dos pruebas; un estado no medido completa solo
 * las pruebas que acreditan sus proveedores (sin proveedores, ninguna). La coherencia estado-prueba se comprueba igual que
 * con el campo explícito.
 */
function resolveLegacyIdentifierMeasurements(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
  legacyMeasurementRefs: ReadonlySet<string>,
): PublicAuditPublishedEvidenceV1[] {
  return evidence.map((row) => {
    if (row.type !== "identifier_measurement" || !legacyMeasurementRefs.has(row.evidenceRef)) return row;
    const providers = evidence
      .filter((item): item is IdentifierTransmissionRowV1 => item.type === "identifier_transmission" && item.phase === row.phase)
      .map((item) => ({ providerId: item.providerId, proof: item.proof }));
    const completedProofs = legacyCompletedProofs(row.status, providers);
    checkStatusCoherence(row.status, completedProofs);
    checkPhaseProofs(row.phase, completedProofs);
    return { ...row, completedProofs };
  });
}

/**
 * Tras rechazar no existe la prueba «repetido» (la fase `rejected` solo ejecuta la prueba «almacenado»), así que ninguna
 * medición de esa fase puede declararla completada, ni explícita ni derivada. Un informe que lo haga es inválido.
 */
function checkPhaseProofs(phase: PublicAuditPhaseV1, completedProofs: readonly string[]): void {
  if (phase === "rejected" && completedProofs.includes("repeated")) invalid();
}

/**
 * La medición sin cookies se publica como mucho una vez por fase (`identifier_measurement`). Cada proveedor acreditado
 * (`identifier_transmission`) necesita la medición de su misma fase, no repite proveedor dentro de la fase y su prueba
 * es coherente con el estado.
 */
function validateIdentifierRows(evidence: readonly PublicAuditPublishedEvidenceV1[]): void {
  const measurements = evidence.filter((row): row is IdentifierMeasurementRowV1 => row.type === "identifier_measurement");
  const transmissions = evidence.filter((row): row is IdentifierTransmissionRowV1 => row.type === "identifier_transmission");
  const measuredByPhase = new Map<string, IdentifierMeasurementRowV1>();
  for (const row of measurements) {
    if (measuredByPhase.has(row.phase)) invalid();
    measuredByPhase.set(row.phase, row);
  }
  const providersByPhase = new Map<string, Set<string>>();
  for (const row of transmissions) {
    const measured = measuredByPhase.get(row.phase);
    if (measured === undefined || !isIdentifierProofAllowedV1(measured.completedProofs, row.proof)) invalid();
    const providers = providersByPhase.get(row.phase) ?? new Set<string>();
    if (providers.has(row.providerId)) invalid();
    providers.add(row.providerId);
    providersByPhase.set(row.phase, providers);
  }
}

function evidenceDataCategory(evidence: PublicAuditPublishedEvidenceV1): string {
  if (evidence.type === "identifier_measurement" || evidence.type === "identifier_transmission") return "unknown";
  if (evidence.type === "network" || evidence.type === "storage" || evidence.type === "websocket" || evidence.type === "send_beacon") return evidence.dataCategory;
  if (evidence.type === "form") return evidence.dataCategory;
  // Cookie and storage rows publish state without values: no identifier class can be proven, so it stays unknown.
  if (evidence.type === "cookie" || evidence.type === "web_storage") return "unknown";
  return "network_metadata";
}

function references(input: unknown, available: ReadonlySet<string>, required: boolean): string[] {
  if (!Array.isArray(input) || input.length > MAX_EVIDENCE || required && input.length === 0 ||
      input.some((item) => typeof item !== "string" || !available.has(item)) || new Set(input).size !== input.length) invalid();
  return input as string[];
}

function dataCategory(input: unknown): PublicAuditPublishedDataFlowV1["dataCategory"] {
  return enumValue(input, PUBLIC_AUDIT_DATA_CATEGORIES_V1);
}

function cookieName(input: unknown): string {
  if (!isPublicAuditCookieNameV2(input)) invalid();
  return input;
}

function storageKey(input: unknown): string {
  if (!isPublicAuditStorageKeyV2(input)) invalid();
  return input;
}

function host(input: unknown): string {
  if (typeof input !== "string" || input.length > 253 || input !== input.toLowerCase() || input.endsWith(".")) invalid();
  const labels = input.split(".");
  if (labels.length < 2 || labels.some((label) => label.length < 1 || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u.test(label))) invalid();
  return input;
}

function nullableStatus(input: unknown): number | null {
  return input === null ? null : status(input);
}

function status(input: unknown): number {
  if (typeof input !== "number" || !Number.isInteger(input) || input < 100 || input > 599) invalid();
  return input;
}

function nullableCount(input: unknown): number | null {
  return input === null ? null : count(input);
}

function count(input: unknown): number {
  if (typeof input !== "number" || !Number.isSafeInteger(input) || input < 0 || input > 10_000_000) invalid();
  return input;
}

function boolean(input: unknown): boolean {
  if (typeof input !== "boolean") invalid();
  return input;
}

function isCanonicalUtc(input: unknown): input is string {
  if (typeof input !== "string") return false;
  const time = Date.parse(input);
  return Number.isFinite(time) && new Date(time).toISOString() === input;
}

function isSafeName(input: unknown): input is string {
  if (typeof input !== "string" || input.length < 1 || input.length > 200 || input.trim() !== input) return false;
  return [...input].every((character) => {
    return !/[\p{Cc}\p{Cf}]/u.test(character) && character !== "<" && character !== ">";
  });
}

function exact(value: Record<string, unknown>, required: string[]): void {
  if (Object.keys(value).length !== required.length || !required.every((key) => Object.hasOwn(value, key))) invalid();
}

function enumValue<const T extends readonly string[]>(input: unknown, values: T): T[number] {
  if (typeof input !== "string" || !values.includes(input)) invalid();
  return input as T[number];
}

function isOneOf<const T extends readonly string[]>(values: T, input: unknown): input is T[number] {
  return typeof input === "string" && values.includes(input);
}

function invalid(): never {
  throw new Error("invalid_public_audit_published_evidence");
}
