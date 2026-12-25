import { normalizePublicAuditHostname as normalizeHostname } from "./hostname-policy.js";
import {
  isPublicAuditHeaderPresenceV1, pickPublicAuditHeaderPresenceV1, PUBLIC_AUDIT_HEADER_PRESENCE_KEYS_V1,
  type PublicAuditHeaderPresenceV1,
} from "./public-audit-header-presence-v1.js";
import { presentObsoleteProtocolFieldsV1 } from "./public-audit-tls-obsolete-protocols-v1.js";
import {
  PUBLIC_AUDIT_HEADERS_OBSERVATION_CAUSES_V2,
  type PublicAuditHeadersObservationCauseV2,
} from "./public-audit-observation-causes-v2.js";
import {
  PUBLIC_AUDIT_TRANSPORT_HTTP_HOMEPAGE_KIND_V2,
  parseTransportHttpHomepageEvidenceV2,
} from "./public-audit-transport-http-homepage-v2.js";
import {
  PUBLIC_AUDIT_TRANSPORT_HSTS_POLICY_KIND_V2,
  parseTransportHstsPolicyEvidenceV2,
  type TransportHstsPolicyEvidenceV2,
} from "./public-audit-transport-hsts-policy-v2.js";
import {
  indexPublicAuditBrowserBeforeChoiceFactsV1,
  parsePublicAuditBrowserBeforeChoiceEvidenceV1,
  type PublicAuditBrowserBeforeChoiceEvidenceV1,
  type PublicAuditBrowserBeforeChoiceFactIndexV1,
} from "./public-audit-browser-before-choice-measurements-v1.js";
import {
  parsePublicAuditCaptureDeterministicFactsV2,
  type PublicAuditCaptureBranchV2,
  type PublicAuditCaptureCheckpointV2,
  type PublicAuditCaptureDeterministicFactsV2,
  type PublicAuditCapturePhaseV2,
} from "./public-audit-capture-deterministic-facts-v2.js";
import {
  parsePublicAuditNavigationEventsV1,
  type PublicAuditNavigationEventsV1,
} from "./public-audit-navigation-events-v1.js";

export const PUBLIC_AUDIT_DETERMINISTIC_MEASUREMENTS_VERSION_V1 =
  "public-audit-deterministic-measurements-v1" as const;
export const PUBLIC_AUDIT_DETERMINISTIC_OBSERVATION_VERSION_V1 =
  "public-audit-deterministic-observation-v1" as const;

export type PublicAuditMeasurementPhaseV1 =
  | "before_consent"
  | "rejected"
  | "accepted"
  | "withdrawn";
export type PublicAuditMeasurementControlV1 =
  | "DS-DNS-01"
  | "DS-TLS-01"
  | "DS-HTTP-01"
  | "DS-HDR-01";
export type PublicAuditMeasurementResourceTypeV1 =
  | "document"
  | "stylesheet"
  | "image"
  | "media"
  | "font"
  | "script"
  | "texttrack"
  | "xhr"
  | "fetch"
  | "eventsource"
  | "websocket"
  | "manifest"
  | "other";
export type PublicAuditMeasurementCauseV1 =
  | "accept_withdraw_not_executed_in_version"
  | "capture_observation_incomplete"
  | "capture_timeout"
  | "capture_protocol_failed"
  | "capture_budget_exceeded"
  | "dns_metadata_unavailable"
  | "dns_observation_limit_exceeded"
  | "dns_resolution_blocked"
  | "tls_metadata_unavailable"
  | "tls_validation_failed"
  | "http_metadata_unavailable"
  | "redirect_metadata_inconsistent"
  | "headers_metadata_unavailable"
  | PublicAuditHeadersObservationCauseV2
  | "required_evidence_missing"
  | "observer_result_invalid";

export type PublicAuditDeterministicObservationV1 = {
  policyVersion: typeof PUBLIC_AUDIT_DETERMINISTIC_OBSERVATION_VERSION_V1;
  observationRef: string;
  controlId: PublicAuditMeasurementControlV1;
  phase: PublicAuditMeasurementPhaseV1;
  status: "observed" | "unknown" | "failed";
  outcome: "observed" | "inconclusive" | "not_observed";
  causeCode: PublicAuditMeasurementCauseV1 | null;
  observedAt: string | null;
  evidenceRefs: string[];
};

type EvidenceBaseV1 = {
  evidenceRef: string;
  phase: PublicAuditMeasurementPhaseV1;
  observedAt: string;
  branch: PublicAuditCaptureBranchV2;
  checkpoint: PublicAuditCaptureCheckpointV2;
  hostname: string;
};

export type PublicAuditDeterministicEvidenceV1 =
  | (EvidenceBaseV1 & {
      kind: "dns";
      status: "resolved" | "resolution_failed";
      aRecordCount: number | null;
      aaaaRecordCount: number | null;
      addressClass: "all_public" | "contains_non_public" | "unknown";
      authorization: "authorized" | "blocked" | "unknown";
    })
  | (EvidenceBaseV1 & {
      kind: "tls";
      protocol: "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3" | "other" | null;
      certificate: "valid" | "invalid" | "expired" | "self_signed" | "unknown";
      hostnameMatch: "match" | "mismatch" | "unknown";
      /** Solo presente cuando la sonda de versiones TLS se ejecutó: true = el handshake con TLS 1.0 se completó. */
      tls10Accepted?: boolean;
      /** Solo presente cuando la sonda de versiones TLS se ejecutó: true = el handshake con TLS 1.1 se completó. */
      tls11Accepted?: boolean;
    })
  | (EvidenceBaseV1 & {
      kind: "http";
      documentSequence: number;
      requestSequence: number;
      scheme: "http" | "https";
      resourceType: PublicAuditMeasurementResourceTypeV1;
      responseOutcome: "completed" | "failed" | "blocked" | "pending";
      statusCode: number | null;
      transition: "initial" | "http_redirect" | "redirect_destination" | "document_navigation";
      redirectSourceSequence: number | null;
      toHostname: string | null;
      toScheme: "http" | "https" | null;
      initiator: "script" | "unknown" | null;
    })
  | (EvidenceBaseV1 & {
      kind: "headers";
      requestSequence: number;
      statusCode: number;
      hsts: boolean;
      nosniff: boolean;
      frameProtection: boolean;
      referrerPolicy: boolean;
      csp: boolean;
    } & Partial<PublicAuditHeaderPresenceV1>)
  /**
   * Respuesta de la portada por `http://` (hallazgo B). Es un hecho de transporte autocontenido: no pertenece a la
   * captura de navegación, así que no lleva `branch` y su validez la fija su propio parser.
   */
  | {
      kind: "transport_http_homepage";
      evidenceRef: string;
      phase: "before_consent";
      checkpoint: "initial";
      hostname: string;
      observedAt: string;
      scheme: "http";
      statusCode: number;
      redirectsToHttps?: true;
    }
  /** Política HSTS de la respuesta HTTPS del documento final (HSTS-2). Autocontenida, como el hecho de transporte. */
  | TransportHstsPolicyEvidenceV2
  | PublicAuditBrowserBeforeChoiceEvidenceV1;

export type PublicAuditDeterministicMeasurementsV1 = {
  policyVersion: typeof PUBLIC_AUDIT_DETERMINISTIC_MEASUREMENTS_VERSION_V1;
  requestId: string;
  observations: PublicAuditDeterministicObservationV1[];
  evidence: PublicAuditDeterministicEvidenceV1[];
};

export type PublicAuditDeterministicMeasurementsContextV1 = {
  startedAt: string;
  completedAt: string;
  facts: unknown;
  navigationEvents: unknown;
};

type ParsedContext = {
  startedAt: string;
  completedAt: string;
  facts: PublicAuditCaptureDeterministicFactsV2;
  navigationEvents: PublicAuditNavigationEventsV1;
  browser: PublicAuditBrowserBeforeChoiceFactIndexV1;
};

const CONTROL_IDS = ["DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HDR-01"] as const;
const PHASES = ["before_consent", "rejected", "accepted", "withdrawn"] as const;
const BRANCHES = ["reject", "accept_withdraw"] as const;
const CHECKPOINTS = ["initial", "after_action", "after_reload"] as const;
const CAUSES = [
  "accept_withdraw_not_executed_in_version",
  "capture_observation_incomplete", "capture_timeout", "capture_protocol_failed", "capture_budget_exceeded",
  "dns_metadata_unavailable", "dns_observation_limit_exceeded", "dns_resolution_blocked",
  "tls_metadata_unavailable", "tls_validation_failed", "http_metadata_unavailable",
  "redirect_metadata_inconsistent", "headers_metadata_unavailable", ...PUBLIC_AUDIT_HEADERS_OBSERVATION_CAUSES_V2, "required_evidence_missing",
  "observer_result_invalid",
] as const;
const RESOURCE_TYPES = [
  "document", "stylesheet", "image", "media", "font", "script", "texttrack", "xhr", "fetch",
  "eventsource", "websocket", "manifest", "other",
] as const;
const PHASE_CHECKPOINTS: Readonly<Record<PublicAuditMeasurementPhaseV1, readonly PublicAuditCaptureCheckpointV2[]>> = {
  before_consent: ["initial"],
  rejected: ["after_action"],
  accepted: ["after_action", "after_reload"],
  withdrawn: ["after_action", "after_reload"],
};
const CONTROL_KIND: Readonly<Record<PublicAuditMeasurementControlV1, PublicAuditDeterministicEvidenceV1["kind"]>> = {
  "DS-DNS-01": "dns",
  "DS-TLS-01": "tls",
  "DS-HTTP-01": "http",
  "DS-HDR-01": "headers",
};
const CONTROL_SOURCE: Readonly<Record<PublicAuditMeasurementControlV1, "network" | "dns" | "tls" | "headers">> = {
  "DS-DNS-01": "dns",
  "DS-TLS-01": "tls",
  "DS-HTTP-01": "network",
  "DS-HDR-01": "headers",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const MAX_OBSERVATIONS = CONTROL_IDS.length * PHASES.length;
const MAX_EVIDENCE = 3200;

/** Strictly validates measurement DTOs against their correlated capture/navigation sources. */
export function parsePublicAuditDeterministicMeasurementsV1(
  input: unknown,
  contextInput: PublicAuditDeterministicMeasurementsContextV1,
): PublicAuditDeterministicMeasurementsV1 {
  try {
    const context = parseContext(contextInput);
    if (!isRecord(input) || !hasExactKeys(input, ["policyVersion", "requestId", "observations", "evidence"]) ||
        input.policyVersion !== PUBLIC_AUDIT_DETERMINISTIC_MEASUREMENTS_VERSION_V1 ||
        input.requestId !== context.facts.requestId || !Array.isArray(input.observations) ||
        input.observations.length > MAX_OBSERVATIONS || !Array.isArray(input.evidence) ||
        input.evidence.length > MAX_EVIDENCE) invalid();

    const evidence = input.evidence.map((row) => parseEvidence(row, context));
    const evidenceByRef = indexEvidence(evidence);
    const observations = input.observations.map((row) => parseObservation(row, context, evidenceByRef));
    validateObservationSet(observations, evidenceByRef);
    return {
      policyVersion: PUBLIC_AUDIT_DETERMINISTIC_MEASUREMENTS_VERSION_V1,
      requestId: context.facts.requestId,
      observations,
      evidence,
    };
  } catch {
    throw new Error("public_audit_deterministic_measurements_v1_invalid");
  }
}

function parseContext(input: PublicAuditDeterministicMeasurementsContextV1): ParsedContext {
  if (!isRecord(input) || !isCanonicalUtc(input.startedAt) || !isCanonicalUtc(input.completedAt) ||
      Date.parse(input.startedAt) > Date.parse(input.completedAt)) invalid();
  const facts = parsePublicAuditCaptureDeterministicFactsV2(input.facts);
  const navigationEvents = parsePublicAuditNavigationEventsV1(input.navigationEvents, {
    requestedHostname: facts.requestedHostname,
    startedAt: input.startedAt,
    completedAt: input.completedAt,
  });
  return {
    startedAt: input.startedAt, completedAt: input.completedAt, facts, navigationEvents,
    browser: indexPublicAuditBrowserBeforeChoiceFactsV1(facts),
  };
}

function parseEvidence(input: unknown, context: ParsedContext): PublicAuditDeterministicEvidenceV1 {
  if (!isRecord(input)) invalid();
  if (input.kind === PUBLIC_AUDIT_TRANSPORT_HTTP_HOMEPAGE_KIND_V2) return parseTransportHttpHomepageEvidence(input, context);
  if (input.kind === PUBLIC_AUDIT_TRANSPORT_HSTS_POLICY_KIND_V2) return parseTransportHstsPolicyEvidence(input, context);
  const baseKeys = ["evidenceRef", "kind", "phase", "observedAt", "branch", "checkpoint", "hostname"];
  if (typeof input.evidenceRef !== "string" || !UUID.test(input.evidenceRef) ||
      !isPhase(input.phase) || !isRunTime(input.observedAt, context) || !isOneOf(BRANCHES, input.branch) ||
      !isOneOf(CHECKPOINTS, input.checkpoint) || !isHostname(input.hostname)) invalid();
  if (!PHASE_CHECKPOINTS[input.phase].includes(input.checkpoint as PublicAuditCaptureCheckpointV2)) invalid();

  switch (input.kind) {
    case "dns": return parseDnsEvidence(input, baseKeys, context);
    case "tls": return parseTlsEvidence(input, baseKeys, context);
    case "http": return parseHttpEvidence(input, baseKeys, context);
    case "headers": return parseHeadersEvidence(input, baseKeys, context);
    case "cookie":
    case "web_storage":
    case "third_party_request": return parsePublicAuditBrowserBeforeChoiceEvidenceV1(input, context.browser);
    default: return invalid();
  }
}

/**
 * Hecho de transporte de la portada por http:// (tarea 2 del hallazgo B). Se valida con su parser propio y además debe
 * pertenecer al host de la run y a su ventana temporal. No se cruza con la captura: la medición se autocontiene.
 */
function parseTransportHttpHomepageEvidence(
  input: Record<string, unknown>,
  context: ParsedContext,
): PublicAuditDeterministicEvidenceV1 {
  const fact = parseTransportHttpHomepageEvidenceV2(input);
  if (!UUID.test(fact.evidenceRef) || !isRunTime(fact.observedAt, context) ||
      fact.hostname !== context.facts.requestedHostname) invalid();
  return fact;
}

/** Política HSTS (HSTS-2): autocontenida como el hecho de transporte; debe ser del host de la run y de su ventana. */
function parseTransportHstsPolicyEvidence(
  input: Record<string, unknown>,
  context: ParsedContext,
): PublicAuditDeterministicEvidenceV1 {
  const fact = parseTransportHstsPolicyEvidenceV2(input);
  if (!isRunTime(fact.observedAt, context) || fact.hostname !== context.facts.requestedHostname) invalid();
  return fact;
}

function parseDnsEvidence(
  input: Record<string, unknown>,
  baseKeys: readonly string[],
  context: ParsedContext,
): PublicAuditDeterministicEvidenceV1 {
  if (!hasExactKeys(input, [...baseKeys, "status", "aRecordCount", "aaaaRecordCount", "addressClass", "authorization"]) ||
      !isOneOf(["resolved", "resolution_failed"] as const, input.status) ||
      !isNullableCount(input.aRecordCount) || !isNullableCount(input.aaaaRecordCount) ||
      !isOneOf(["all_public", "contains_non_public", "unknown"] as const, input.addressClass) ||
      !isOneOf(["authorized", "blocked", "unknown"] as const, input.authorization)) invalid();
  const fact = captureFacts(context).dns.find((candidate) =>
    evidenceBaseMatches(input, candidate.branch, candidate.phase, candidate.checkpoint, candidate.hostname, candidate.observedAt) &&
    input.status === candidate.status && input.aRecordCount === candidate.aRecordCount &&
    input.aaaaRecordCount === candidate.aaaaRecordCount && input.addressClass === candidate.addressClass &&
    input.authorization === candidate.authorization);
  if (!fact) invalid();
  return {
    evidenceRef: input.evidenceRef as string,
    kind: "dns",
    phase: input.phase as PublicAuditMeasurementPhaseV1,
    observedAt: input.observedAt as string,
    branch: input.branch as PublicAuditCaptureBranchV2,
    checkpoint: input.checkpoint as PublicAuditCaptureCheckpointV2,
    hostname: input.hostname as string,
    status: input.status as "resolved" | "resolution_failed",
    aRecordCount: input.aRecordCount as number | null,
    aaaaRecordCount: input.aaaaRecordCount as number | null,
    addressClass: input.addressClass as "all_public" | "contains_non_public" | "unknown",
    authorization: input.authorization as "authorized" | "blocked" | "unknown",
  };
}

function parseTlsEvidence(
  input: Record<string, unknown>,
  baseKeys: readonly string[],
  context: ParsedContext,
): PublicAuditDeterministicEvidenceV1 {
  const obsoleteFields = presentObsoleteProtocolFieldsV1(input);
  if (obsoleteFields === null || !hasExactKeys(input, [...baseKeys, "protocol", "certificate", "hostnameMatch", ...obsoleteFields]) ||
      !isNullableOneOf(["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3", "other"] as const, input.protocol) ||
      !isOneOf(["valid", "invalid", "expired", "self_signed", "unknown"] as const, input.certificate) ||
      !isOneOf(["match", "mismatch", "unknown"] as const, input.hostnameMatch)) invalid();
  const fact = captureFacts(context).tls.find((candidate) =>
    evidenceBaseMatches(input, candidate.branch, candidate.phase, candidate.checkpoint, candidate.hostname, candidate.observedAt) &&
    input.protocol === candidate.protocol && input.certificate === candidate.certificate &&
    input.hostnameMatch === candidate.hostnameMatch &&
    input.tls10Accepted === candidate.tls10Accepted && input.tls11Accepted === candidate.tls11Accepted);
  if (!fact) invalid();
  return {
    evidenceRef: input.evidenceRef as string,
    kind: "tls",
    phase: input.phase as PublicAuditMeasurementPhaseV1,
    observedAt: input.observedAt as string,
    branch: input.branch as PublicAuditCaptureBranchV2,
    checkpoint: input.checkpoint as PublicAuditCaptureCheckpointV2,
    hostname: input.hostname as string,
    protocol: input.protocol as "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3" | "other" | null,
    certificate: input.certificate as "valid" | "invalid" | "expired" | "self_signed" | "unknown",
    hostnameMatch: input.hostnameMatch as "match" | "mismatch" | "unknown",
    ...(input.tls10Accepted !== undefined ? { tls10Accepted: input.tls10Accepted as boolean } : {}),
    ...(input.tls11Accepted !== undefined ? { tls11Accepted: input.tls11Accepted as boolean } : {}),
  };
}

function parseHttpEvidence(
  input: Record<string, unknown>,
  baseKeys: readonly string[],
  context: ParsedContext,
): PublicAuditDeterministicEvidenceV1 {
  if (!hasExactKeys(input, [...baseKeys, "documentSequence", "requestSequence", "scheme", "resourceType", "responseOutcome", "statusCode", "transition", "redirectSourceSequence", "toHostname", "toScheme", "initiator"]) ||
      !isIntegerInRange(input.documentSequence, 1, 400) || !isIntegerInRange(input.requestSequence, 1, 400) ||
      !isOneOf(["http", "https"] as const, input.scheme) || !isOneOf(RESOURCE_TYPES, input.resourceType) ||
      !isOneOf(["completed", "failed", "blocked", "pending"] as const, input.responseOutcome) ||
      !isNullableStatus(input.statusCode) || !isOneOf(["initial", "http_redirect", "redirect_destination", "document_navigation"] as const, input.transition) ||
      !isNullableInteger(input.redirectSourceSequence) ||
      input.toHostname !== null && !isHostname(input.toHostname) ||
      input.toScheme !== null && !isOneOf(["http", "https"] as const, input.toScheme) ||
      !isOneOf(["script", "unknown"] as const, input.initiator) && input.initiator !== null ||
      (input.toHostname === null) !== (input.toScheme === null)) invalid();

  const event = captureFacts(context).network.find((candidate) =>
    evidenceBaseMatches(input, candidate.branch, candidate.phase, candidate.checkpoint, candidate.hostname, candidate.observedAt) &&
    input.documentSequence === candidate.documentSequence && input.requestSequence === candidate.sequence &&
    input.scheme === candidate.scheme && input.resourceType === candidate.resourceType &&
    input.responseOutcome === candidate.outcome && input.statusCode === candidate.statusCode);
  if (!event || !event.isMainDocument || event.documentSequence === null) invalid();

  if (input.transition === "initial") {
    if (input.phase !== "before_consent" || input.checkpoint !== "initial" ||
        input.hostname !== context.facts.requestedHostname || input.toHostname !== null || input.initiator !== null ||
        input.redirectSourceSequence !== null) invalid();
  } else if (input.transition === "http_redirect") {
    if (event.redirect === null || input.toHostname !== event.redirect.toHostname ||
        input.toScheme !== event.redirect.toScheme || input.initiator !== null ||
        input.redirectSourceSequence !== null) invalid();
  } else if (input.transition === "redirect_destination") {
    validateRedirectDestinationEvidence(input, event, context);
  } else {
    if (input.redirectSourceSequence !== null) invalid();
    validateDocumentNavigationEvidence(input, context);
  }

  return {
    evidenceRef: input.evidenceRef as string,
    kind: "http",
    phase: input.phase as PublicAuditMeasurementPhaseV1,
    observedAt: input.observedAt as string,
    branch: input.branch as PublicAuditCaptureBranchV2,
    checkpoint: input.checkpoint as PublicAuditCaptureCheckpointV2,
    hostname: input.hostname as string,
    documentSequence: input.documentSequence as number,
    requestSequence: input.requestSequence as number,
    scheme: input.scheme as "http" | "https",
    resourceType: input.resourceType as PublicAuditMeasurementResourceTypeV1,
    responseOutcome: input.responseOutcome as "completed" | "failed" | "blocked" | "pending",
    statusCode: input.statusCode as number | null,
    transition: input.transition as "initial" | "http_redirect" | "redirect_destination" | "document_navigation",
    redirectSourceSequence: input.redirectSourceSequence as number | null,
    toHostname: input.toHostname as string | null,
    toScheme: input.toScheme as "http" | "https" | null,
    initiator: input.initiator as "script" | "unknown" | null,
  };
}

function validateRedirectDestinationEvidence(
  input: Record<string, unknown>,
  destination: ReturnType<typeof captureFacts>["network"][number],
  context: ParsedContext,
): void {
  if (input.redirectSourceSequence === null || (input.redirectSourceSequence as number) >= (input.requestSequence as number) ||
      input.toHostname !== null || input.toScheme !== null || input.initiator !== null ||
      destination.redirect !== null || destination.outcome !== "completed" || destination.statusCode === null ||
      destination.resourceType !== "document" || !destination.isMainDocument ||
      destination.responsePhase === null || phaseToPublic(destination.responsePhase) !== input.phase ||
      destination.hostname !== input.hostname || destination.scheme !== input.scheme) invalid();

  const source = captureFacts(context).network.find((candidate) =>
    candidate.branch === input.branch && candidate.phase === input.phase &&
    candidate.checkpoint === input.checkpoint && candidate.sequence === input.redirectSourceSequence &&
    candidate.documentSequence === destination.documentSequence && candidate.isMainDocument &&
    candidate.responsePhase !== null && phaseToPublic(candidate.responsePhase) === input.phase &&
    candidate.resourceType === "document" && candidate.outcome === "completed" &&
    candidate.statusCode !== null && [301, 302, 303, 307, 308].includes(candidate.statusCode) &&
    candidate.redirect !== null && candidate.redirect.followed &&
    candidate.redirect.toHostname === destination.hostname && candidate.redirect.toScheme === destination.scheme);
  if (!source) invalid();
}

function validateDocumentNavigationEvidence(input: Record<string, unknown>, context: ParsedContext): void {
  const navigation = context.navigationEvents.documentNavigations.find((candidate) =>
    candidate.branch === input.branch && phaseFromCapture(candidate.phase) === input.phase &&
    candidate.checkpoint === input.checkpoint && candidate.sequence === input.requestSequence &&
    candidate.toHostname === input.toHostname && candidate.toScheme === input.toScheme);
  const expectedInitiator = navigation?.initiatorType === "script" ? "script" : "unknown";
  if (!navigation || input.hostname !== navigation.toHostname || input.initiator !== expectedInitiator ||
      input.statusCode !== navigation.responseStatusCode) invalid();
}

function parseHeadersEvidence(
  input: Record<string, unknown>,
  baseKeys: readonly string[],
  context: ParsedContext,
): PublicAuditDeterministicEvidenceV1 {
  const presenceKeys = PUBLIC_AUDIT_HEADER_PRESENCE_KEYS_V1.filter((key) => Object.hasOwn(input, key));
  if (presenceKeys.length !== 0 && (presenceKeys.length !== 4 || !isPublicAuditHeaderPresenceV1(input))) invalid();
  if (!hasExactKeys(input, [...baseKeys, "requestSequence", "statusCode", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp", ...presenceKeys]) ||
      !isIntegerInRange(input.requestSequence, 1, 400) || !isIntegerInRange(input.statusCode, 100, 599) ||
      [input.hsts, input.nosniff, input.frameProtection, input.referrerPolicy, input.csp]
        .some((value) => typeof value !== "boolean")) invalid();
  const event = captureFacts(context).network.find((candidate) =>
    evidenceBaseMatches(input, candidate.branch, candidate.phase, candidate.checkpoint, candidate.hostname, candidate.observedAt) &&
    candidate.sequence === input.requestSequence && candidate.statusCode === input.statusCode &&
    candidate.scheme === "https" && candidate.isMainDocument && candidate.securityHeaders !== null &&
    candidate.securityHeaders.hsts === input.hsts && candidate.securityHeaders.nosniff === input.nosniff &&
    candidate.securityHeaders.frameProtection === input.frameProtection &&
    candidate.securityHeaders.referrerPolicy === input.referrerPolicy && candidate.securityHeaders.csp === input.csp &&
    PUBLIC_AUDIT_HEADER_PRESENCE_KEYS_V1.every((key) => candidate.securityHeaders?.[key] === (presenceKeys.includes(key) ? input[key] : undefined)));
  if (!event) invalid();
  return {
    evidenceRef: input.evidenceRef as string,
    kind: "headers",
    phase: input.phase as PublicAuditMeasurementPhaseV1,
    observedAt: input.observedAt as string,
    branch: input.branch as PublicAuditCaptureBranchV2,
    checkpoint: input.checkpoint as PublicAuditCaptureCheckpointV2,
    hostname: input.hostname as string,
    requestSequence: input.requestSequence as number,
    statusCode: input.statusCode as number,
    hsts: input.hsts as boolean,
    nosniff: input.nosniff as boolean,
    frameProtection: input.frameProtection as boolean,
    referrerPolicy: input.referrerPolicy as boolean,
    csp: input.csp as boolean,
    ...pickPublicAuditHeaderPresenceV1(input),
  };
}

function parseObservation(
  input: unknown,
  context: ParsedContext,
  evidenceByRef: ReadonlyMap<string, PublicAuditDeterministicEvidenceV1>,
): PublicAuditDeterministicObservationV1 {
  if (!isRecord(input) || !hasExactKeys(input, [
    "policyVersion", "observationRef", "controlId", "phase", "status", "outcome", "causeCode", "observedAt", "evidenceRefs",
  ]) || input.policyVersion !== PUBLIC_AUDIT_DETERMINISTIC_OBSERVATION_VERSION_V1 ||
      typeof input.observationRef !== "string" || !UUID.test(input.observationRef) ||
      !isOneOf(CONTROL_IDS, input.controlId) || !isPhase(input.phase) ||
      !isOneOf(["observed", "unknown", "failed"] as const, input.status) ||
      !isOneOf(["observed", "inconclusive", "not_observed"] as const, input.outcome) ||
      !isNullableOneOf(CAUSES, input.causeCode) ||
      input.observedAt !== null && !isRunTime(input.observedAt, context) ||
      !Array.isArray(input.evidenceRefs) || input.evidenceRefs.length > MAX_EVIDENCE ||
      input.evidenceRefs.some((ref) => typeof ref !== "string" || !UUID.test(ref))) invalid();

  const refs = input.evidenceRefs as string[];
  if (new Set(refs).size !== refs.length) invalid();
  const referenced = refs.map((ref) => evidenceByRef.get(ref));
  if (referenced.some((evidence) => !evidence || evidence.phase !== input.phase || evidence.kind !== CONTROL_KIND[input.controlId as PublicAuditMeasurementControlV1])) invalid();

  if (input.status === "observed") {
    if (input.outcome !== "observed" || input.causeCode !== null || input.observedAt === null || refs.length === 0 ||
        !hasRequiredObservedCoverage(
          input.controlId as PublicAuditMeasurementControlV1,
          input.phase as PublicAuditMeasurementPhaseV1,
          referenced as PublicAuditDeterministicEvidenceV1[],
          context,
        ) ||
        latestEvidenceTime(referenced as PublicAuditDeterministicEvidenceV1[]) !== input.observedAt) invalid();
  } else {
    if (input.outcome === "observed" || input.causeCode === null) invalid();
    if (input.observedAt !== null &&
        latestRequiredCheckpointTime(input.phase as PublicAuditMeasurementPhaseV1, context) !== input.observedAt) invalid();
  }

  return {
    policyVersion: PUBLIC_AUDIT_DETERMINISTIC_OBSERVATION_VERSION_V1,
    observationRef: input.observationRef,
    controlId: input.controlId as PublicAuditMeasurementControlV1,
    phase: input.phase as PublicAuditMeasurementPhaseV1,
    status: input.status as "observed" | "unknown" | "failed",
    outcome: input.outcome as "observed" | "inconclusive" | "not_observed",
    causeCode: input.causeCode as PublicAuditMeasurementCauseV1 | null,
    observedAt: input.observedAt as string | null,
    evidenceRefs: [...refs],
  };
}

function validateObservationSet(
  observations: PublicAuditDeterministicObservationV1[],
  evidenceByRef: ReadonlyMap<string, PublicAuditDeterministicEvidenceV1>,
): void {
  const observationRefs = new Set<string>();
  const pairs = new Set<string>();
  const allRefs = new Set(evidenceByRef.keys());
  for (const observation of observations) {
    const pair = `${observation.controlId}\u0000${observation.phase}`;
    if (observationRefs.has(observation.observationRef) || pairs.has(pair) || allRefs.has(observation.observationRef)) invalid();
    observationRefs.add(observation.observationRef);
    pairs.add(pair);
  }
}

function hasRequiredObservedCoverage(
  control: PublicAuditMeasurementControlV1,
  phase: PublicAuditMeasurementPhaseV1,
  evidence: PublicAuditDeterministicEvidenceV1[],
  context: ParsedContext,
): boolean {
  const required = requiredCheckpoints(phase);
  const available = new Set(evidence.flatMap((row) =>
    row.kind === "transport_http_homepage" || row.kind === "transport_hsts_policy" ? [] : [`${row.branch}:${row.checkpoint}`]));
  const source = CONTROL_SOURCE[control];
  return required.every(({ branch, checkpoint }) => {
    if (!available.has(`${branch}:${checkpoint}`)) return false;
    const phaseFacts = findCapturePhase(context.facts, branch, phase);
    return phaseFacts?.checkpoints.some((item) => item.checkpoint === checkpoint &&
      item.status === "complete" && item.observedAt !== null) === true &&
      phaseFacts.sources[source] === "complete";
  });
}

function requiredCheckpoints(
  phase: PublicAuditMeasurementPhaseV1,
): Array<{ branch: PublicAuditCaptureBranchV2; checkpoint: PublicAuditCaptureCheckpointV2 }> {
  if (phase === "before_consent") {
    return [
      { branch: "reject", checkpoint: "initial" },
      { branch: "accept_withdraw", checkpoint: "initial" },
    ];
  }
  if (phase === "rejected") return [{ branch: "reject", checkpoint: "after_action" }];
  return [
    { branch: "accept_withdraw", checkpoint: "after_action" },
    { branch: "accept_withdraw", checkpoint: "after_reload" },
  ];
}

function latestRequiredCheckpointTime(
  phase: PublicAuditMeasurementPhaseV1,
  context: ParsedContext,
): string | null {
  const observedAt = requiredCheckpoints(phase).map(({ branch, checkpoint }) => {
    const phaseFacts = findCapturePhase(context.facts, branch, phase);
    const fact = phaseFacts?.checkpoints.find((item) => item.checkpoint === checkpoint);
    return fact?.status === "complete" ? fact.observedAt : null;
  });
  if (observedAt.some((value) => value === null)) return null;
  return observedAt.reduce<string | null>((latest, value) =>
    latest === null || Date.parse(value!) > Date.parse(latest) ? value : latest, null);
}

function findCapturePhase(
  facts: PublicAuditCaptureDeterministicFactsV2,
  branchName: PublicAuditCaptureBranchV2,
  phaseName: PublicAuditMeasurementPhaseV1,
): PublicAuditCaptureDeterministicFactsV2["branches"][number]["phases"][number] | undefined {
  const capturePhaseName = phaseName === "withdrawn" ? "after_withdrawal" : phaseName;
  return facts.branches.find((branch) => branch.branch === branchName)?.phases.find((phase) =>
    phase.phase === capturePhaseName);
}

function latestEvidenceTime(evidence: PublicAuditDeterministicEvidenceV1[]): string | null {
  return evidence.reduce<string | null>((latest, item) =>
    latest === null || Date.parse(item.observedAt) > Date.parse(latest) ? item.observedAt : latest, null);
}

function indexEvidence(evidence: PublicAuditDeterministicEvidenceV1[]): Map<string, PublicAuditDeterministicEvidenceV1> {
  const byRef = new Map<string, PublicAuditDeterministicEvidenceV1>();
  for (const row of evidence) {
    if (byRef.has(row.evidenceRef)) invalid();
    byRef.set(row.evidenceRef, row);
  }
  return byRef;
}

function captureFacts(context: ParsedContext): {
  dns: Array<{ branch: PublicAuditCaptureBranchV2; phase: PublicAuditMeasurementPhaseV1; checkpoint: PublicAuditCaptureCheckpointV2; hostname: string; observedAt: string; status: string; aRecordCount: number | null; aaaaRecordCount: number | null; addressClass: string; authorization: string }>;
  tls: Array<{ branch: PublicAuditCaptureBranchV2; phase: PublicAuditMeasurementPhaseV1; checkpoint: PublicAuditCaptureCheckpointV2; hostname: string; observedAt: string; protocol: string | null; certificate: string; hostnameMatch: string; tls10Accepted?: boolean; tls11Accepted?: boolean }>;
  network: Array<{ branch: PublicAuditCaptureBranchV2; phase: PublicAuditMeasurementPhaseV1; responsePhase: PublicAuditCaptureDeterministicFactsV2["branches"][number]["phases"][number]["events"][number]["responsePhase"]; checkpoint: PublicAuditCaptureCheckpointV2; hostname: string; observedAt: string; sequence: number; documentSequence: number | null; scheme: string; resourceType: string; outcome: string; statusCode: number | null; isMainDocument: boolean; redirect: { toHostname: string; toScheme: string; followed: boolean } | null; securityHeaders: ({ hsts: boolean; nosniff: boolean; frameProtection: boolean; referrerPolicy: boolean; csp: boolean } & Partial<PublicAuditHeaderPresenceV1>) | null }>;
} {
  const dns: ReturnType<typeof captureFacts>["dns"] = [];
  const tls: ReturnType<typeof captureFacts>["tls"] = [];
  const network: ReturnType<typeof captureFacts>["network"] = [];
  for (const branch of context.facts.branches) {
    for (const phase of branch.phases) {
      const phaseName = phaseToPublic(phase.phase);
      for (const fact of phase.dnsResolutions) dns.push({ ...fact, phase: phaseName });
      for (const fact of phase.tlsConnections) tls.push({
        branch: branch.branch, checkpoint: fact.checkpoint, hostname: fact.hostname,
        observedAt: fact.observedAt, protocol: fact.protocol, certificate: fact.certificate,
        hostnameMatch: fact.hostnameMatch, phase: phaseToPublic(fact.observedPhase),
        ...(fact.tls10Accepted !== undefined ? { tls10Accepted: fact.tls10Accepted } : {}),
        ...(fact.tls11Accepted !== undefined ? { tls11Accepted: fact.tls11Accepted } : {}),
      });
      for (const fact of phase.events) network.push({
        branch: branch.branch, phase: phaseName, checkpoint: fact.checkpoint, hostname: fact.hostname,
        observedAt: fact.observedAt, sequence: fact.sequence, documentSequence: fact.documentSequence,
        responsePhase: fact.responsePhase,
        scheme: fact.scheme, resourceType: fact.resourceType, outcome: fact.outcome, statusCode: fact.statusCode,
        isMainDocument: fact.isMainDocument, redirect: fact.redirect, securityHeaders: fact.securityHeaders,
      });
    }
  }
  return { dns, tls, network };
}

function evidenceBaseMatches(
  evidence: Record<string, unknown>,
  branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditMeasurementPhaseV1,
  checkpoint: PublicAuditCaptureCheckpointV2,
  hostname: string,
  observedAt: string,
): boolean {
  return evidence.branch === branch && evidence.phase === phase && evidence.checkpoint === checkpoint &&
    evidence.hostname === hostname && evidence.observedAt === observedAt;
}

function phaseFromCapture(phase: PublicAuditCapturePhaseV2): PublicAuditMeasurementPhaseV1 {
  return phase === "after_withdrawal" ? "withdrawn" : phase;
}

function phaseToPublic(phase: PublicAuditCapturePhaseV2): PublicAuditMeasurementPhaseV1 {
  return phaseFromCapture(phase);
}

function isPhase(value: unknown): value is PublicAuditMeasurementPhaseV1 {
  return isOneOf(PHASES, value);
}

function isRunTime(value: unknown, context: ParsedContext): value is string {
  return isCanonicalUtc(value) && Date.parse(value) >= Date.parse(context.startedAt) &&
    Date.parse(value) <= Date.parse(context.completedAt);
}

function isCanonicalUtc(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function isHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try { return normalizeHostname(value) === value; } catch { return false; }
}

function isIntegerInRange(value: unknown, minimum: number, maximum: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= minimum && (value as number) <= maximum;
}

function isNullableCount(value: unknown): value is number | null {
  return value === null || isIntegerInRange(value, 0, 32);
}

function isNullableStatus(value: unknown): value is number | null {
  return value === null || isIntegerInRange(value, 100, 599);
}

function isNullableInteger(value: unknown): value is number | null {
  return value === null || isIntegerInRange(value, 1, 400);
}

function isOneOf<const Values extends readonly string[]>(values: Values, value: unknown): value is Values[number] {
  return typeof value === "string" && values.includes(value);
}

function isNullableOneOf<const Values extends readonly string[]>(values: Values, value: unknown): value is Values[number] | null {
  return value === null || isOneOf(values, value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasExactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const actual = Reflect.ownKeys(value);
  return actual.length === keys.length && actual.every((key) => typeof key === "string" && keys.includes(key));
}

function invalid(): never {
  throw new Error("invalid");
}
