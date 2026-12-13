import {
  normalizeHostname,
  type PublicAuditCaptureCheckpointFactV2,
  type PublicAuditCaptureDnsFactV2,
  type PublicAuditCaptureNetworkFactV2,
  type PublicAuditCapturePhaseV2,
  type PublicAuditCaptureSourceCauseV2,
  type PublicAuditCaptureTlsFactV2,
} from "@desarrolloseguro/core";
import {
  parsePublicAuditNavigationFactsV2,
  type PublicAuditNavigationFactsV2,
} from "./public-audit-navigation-facts-capture-v2.js";
import type { PublicAuditCaptureCheckpointResultV2 } from "./public-audit-capture-checkpoints-v2.js";

type Identity = Pick<PublicAuditCaptureCheckpointResultV2, "analysisId" | "runId" | "requestId" | "requestedHostname">;
type Attribution = Pick<PublicAuditCaptureCheckpointResultV2, "branch" | "phase" | "checkpoint">;
type Source = "network" | "dns" | "tls" | "headers";
type Coverage = { status: "complete" | "incomplete"; causeCode: PublicAuditCaptureSourceCauseV2 | null };

export type PublicAuditCaptureProducerSnapshotV2 = Identity & Attribution & {
  observedAt: string;
  network: { coverage: Coverage; events: unknown[] };
  dns: { coverage: Coverage; facts: unknown[]; aaaaObserved: boolean };
  tls: { coverage: Coverage; facts: unknown[] };
  headers: Coverage;
  navigationFacts: unknown;
};

export type PublicAuditCaptureProducerDependenciesV2 = {
  reserve(byteLength: number): void;
  allocate<T>(factory: () => T): T;
};

const MAX_FACTS = 400;
const MAX_CHUNK_BYTES = 512 * 1024;

/** Projects one already-correlated host snapshot into the strict checkpoint transport contract. */
export function producePublicAuditCaptureCheckpointV2(
  snapshot: PublicAuditCaptureProducerSnapshotV2,
  dependencies: PublicAuditCaptureProducerDependenciesV2,
): PublicAuditCaptureCheckpointResultV2 {
  try {
    validateEnvelope(snapshot, dependencies);
    const network = snapshot.network.events.map((event) => parseNetwork(event, snapshot));
    const dns = snapshot.dns.facts.map((fact) => parseDns(fact, snapshot));
    const tls = snapshot.tls.facts.map((fact) => parseTls(fact, snapshot));
    validateIncreasing(network.map(({ sequence }) => sequence));
    validateIncreasing(dns.map(({ sequence }) => sequence));
    const navigationFacts = parseNavigation(snapshot.navigationFacts, snapshot);
    const sourceCauses = {
      network: causeFor("network", snapshot, network, dns, tls),
      dns: causeFor("dns", snapshot, network, dns, tls),
      tls: causeFor("tls", snapshot, network, dns, tls),
      headers: causeFor("headers", snapshot, network, dns, tls),
    };
    const checkpointCause = Object.values(sourceCauses).find((cause) => cause !== null) ?? null;
    const checkpoint: PublicAuditCaptureCheckpointFactV2 = {
      checkpoint: snapshot.checkpoint,
      status: checkpointCause === null ? "complete" : "incomplete",
      observedAt: snapshot.observedAt,
      causeCode: checkpointCause === null ? null : "capture_observation_incomplete",
      sourceCauses,
    };
    const byteLength = measureOutputBytes({ network, dns, tls, navigationFacts, checkpoint });
    for (let offset = 0; offset < byteLength; offset += MAX_CHUNK_BYTES) {
      dependencies.reserve(Math.min(MAX_CHUNK_BYTES, byteLength - offset));
    }
    return dependencies.allocate(() => ({
      ...identityOf(snapshot), contractVersion: 2,
      branch: snapshot.branch, phase: snapshot.phase, checkpoint: snapshot.checkpoint,
      deterministic: { checkpoint, events: network, dnsResolutions: dns, tlsConnections: tls },
      navigation: {
        coverage: navigationFacts.coverage[0]!,
        events: navigationFacts.events,
      },
    }));
  } catch (error) {
    if (error instanceof Error && error.message === "capture_budget_exceeded") throw error;
    throw new Error("public_audit_capture_producer_v2_invalid", { cause: error });
  }
}

function validateEnvelope(
  snapshot: PublicAuditCaptureProducerSnapshotV2,
  dependencies: PublicAuditCaptureProducerDependenciesV2,
): void {
  if (!isRecord(snapshot) || !exactKeys(snapshot, ["analysisId", "runId", "requestId", "requestedHostname", "branch", "phase", "checkpoint",
    "observedAt", "network", "dns", "tls", "headers", "navigationFacts"]) ||
      !isRecord(dependencies) || !exactKeys(dependencies, ["reserve", "allocate"]) || typeof dependencies.reserve !== "function" ||
      typeof dependencies.allocate !== "function" || !isUuid(snapshot.analysisId) || !isUuid(snapshot.runId) ||
      !isUuid(snapshot.requestId) || new Set([snapshot.analysisId, snapshot.runId, snapshot.requestId]).size !== 3 ||
      !isHostname(snapshot.requestedHostname) || !isAttribution(snapshot) || !isUtc(snapshot.observedAt) ||
      !isRecord(snapshot.network) || !exactKeys(snapshot.network, ["coverage", "events"]) ||
      !isCoverage(snapshot.network.coverage) || !Array.isArray(snapshot.network.events) ||
      !isRecord(snapshot.dns) || !exactKeys(snapshot.dns, ["coverage", "facts", "aaaaObserved"]) ||
      !isCoverage(snapshot.dns.coverage) || !Array.isArray(snapshot.dns.facts) ||
      typeof snapshot.dns.aaaaObserved !== "boolean" || !isRecord(snapshot.tls) ||
      !exactKeys(snapshot.tls, ["coverage", "facts"]) || !isCoverage(snapshot.tls.coverage) ||
      !Array.isArray(snapshot.tls.facts) || !isCoverage(snapshot.headers) ||
      snapshot.network.events.length > MAX_FACTS || snapshot.dns.facts.length > MAX_FACTS || snapshot.tls.facts.length > MAX_FACTS) invalid();
}

function parseNetwork(value: unknown, snapshot: PublicAuditCaptureProducerSnapshotV2): PublicAuditCaptureNetworkFactV2 {
  const keys = ["sequence", "hostname", "scheme", "method", "resourceType", "isMainDocument", "outcome", "statusCode", "responsePhase",
    "documentSequence", "connectionSequence", "redirect", "securityHeaders"];
  if (!isRecord(value) || !exactKeys(value, keys) || !isHostname(value.hostname) ||
      !oneOf(["http", "https"], value.scheme) ||
      !oneOf(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "OTHER"], value.method) ||
      !oneOf(["document", "stylesheet", "image", "media", "font", "script", "texttrack", "xhr", "fetch", "eventsource", "websocket", "manifest", "other"], value.resourceType) ||
      !isInteger(value.sequence, 1, MAX_FACTS) || typeof value.isMainDocument !== "boolean" ||
      !oneOf(["completed", "failed", "blocked", "pending"], value.outcome) ||
      value.statusCode !== null && !isInteger(value.statusCode, 100, 599) ||
      !oneOf(["before_consent", "rejected", "accepted", "after_withdrawal"], value.responsePhase) && value.responsePhase !== null ||
      value.documentSequence !== null && !isInteger(value.documentSequence, 1, MAX_FACTS) ||
      value.connectionSequence !== null && !isInteger(value.connectionSequence, 1, MAX_FACTS) ||
      value.redirect !== null && !isRedirect(value.redirect) ||
      value.securityHeaders !== null && !isHeaders(value.securityHeaders) ||
      value.isMainDocument && (value.resourceType !== "document" || value.documentSequence === null) ||
      !value.isMainDocument && value.documentSequence !== null ||
      (value.responsePhase === null) !== (value.statusCode === null) ||
      value.responsePhase === null && value.redirect !== null ||
      value.securityHeaders !== null && (!value.isMainDocument || value.statusCode === null)) invalid();
  return {
    branch: snapshot.branch, sequence: value.sequence as number, documentSequence: value.documentSequence as number | null,
    connectionSequence: value.scheme === "https" ? value.connectionSequence as number | null : null,
    phaseAtStart: snapshot.phase, checkpoint: snapshot.checkpoint,
    responsePhase: value.responsePhase as PublicAuditCapturePhaseV2 | null,
    hostname: value.hostname, scheme: value.scheme as "http" | "https",
    method: value.method as PublicAuditCaptureNetworkFactV2["method"],
    resourceType: value.resourceType as PublicAuditCaptureNetworkFactV2["resourceType"],
    isMainDocument: value.isMainDocument, outcome: value.outcome as PublicAuditCaptureNetworkFactV2["outcome"],
    statusCode: value.statusCode as number | null, redirect: value.redirect as PublicAuditCaptureNetworkFactV2["redirect"],
    securityHeaders: value.securityHeaders as PublicAuditCaptureNetworkFactV2["securityHeaders"], observedAt: snapshot.observedAt,
  };
}

function parseDns(value: unknown, snapshot: PublicAuditCaptureProducerSnapshotV2): PublicAuditCaptureDnsFactV2 {
  const keys = ["sequence", "hostname", "status", "aRecordCount", "aaaaRecordCount", "addressClass", "authorization"];
  if (!isRecord(value) || !exactKeys(value, keys) || !isHostname(value.hostname) ||
      !isInteger(value.sequence, 1, MAX_FACTS) ||
      !oneOf(["resolved", "resolution_failed"], value.status) ||
      value.aRecordCount !== null && !isInteger(value.aRecordCount, 0, 32) ||
      value.aaaaRecordCount !== null && !isInteger(value.aaaaRecordCount, 0, 32) ||
      !oneOf(["all_public", "contains_non_public", "unknown"], value.addressClass) ||
      !oneOf(["authorized", "blocked", "unknown"], value.authorization) ||
      value.status === "resolved" && (value.aRecordCount === null ||
        value.aaaaRecordCount !== null && value.aRecordCount + value.aaaaRecordCount < 1) ||
      value.status === "resolved" && value.authorization === "unknown" ||
      value.status === "resolution_failed" && (value.aRecordCount !== null || value.aaaaRecordCount !== null ||
        value.addressClass !== "unknown" || value.authorization === "authorized")) invalid();
  return { branch: snapshot.branch, sequence: value.sequence, checkpoint: snapshot.checkpoint, hostname: value.hostname,
    status: value.status as PublicAuditCaptureDnsFactV2["status"], aRecordCount: value.aRecordCount as number | null,
    aaaaRecordCount: value.aaaaRecordCount as number | null, addressClass: value.addressClass as PublicAuditCaptureDnsFactV2["addressClass"],
    authorization: value.authorization as PublicAuditCaptureDnsFactV2["authorization"], observedAt: snapshot.observedAt };
}

function parseTls(value: unknown, snapshot: PublicAuditCaptureProducerSnapshotV2): PublicAuditCaptureTlsFactV2 {
  const keys = ["connectionSequence", "hostname", "protocol", "certificate", "hostnameMatch"];
  if (!isRecord(value) || !exactKeys(value, keys) || !isInteger(value.connectionSequence, 1, MAX_FACTS) ||
      !isHostname(value.hostname) ||
      !oneOf(["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3", "other"], value.protocol) && value.protocol !== null ||
      !oneOf(["valid", "invalid", "unknown"], value.certificate) ||
      !oneOf(["match", "mismatch", "unknown"], value.hostnameMatch)) invalid();
  return { branch: snapshot.branch, connectionSequence: value.connectionSequence, hostname: value.hostname,
    observedPhase: snapshot.phase, checkpoint: snapshot.checkpoint, protocol: value.protocol as PublicAuditCaptureTlsFactV2["protocol"],
    certificate: value.certificate as PublicAuditCaptureTlsFactV2["certificate"],
    hostnameMatch: value.hostnameMatch as PublicAuditCaptureTlsFactV2["hostnameMatch"], observedAt: snapshot.observedAt };
}

function parseNavigation(value: unknown, snapshot: PublicAuditCaptureProducerSnapshotV2): PublicAuditNavigationFactsV2 {
  const facts = parsePublicAuditNavigationFactsV2(value);
  if (facts.analysisId !== snapshot.analysisId || facts.runId !== snapshot.runId || facts.requestId !== snapshot.requestId ||
      facts.requestedHostname !== snapshot.requestedHostname || facts.coverage.length !== 1 ||
      !sameAttribution(facts.coverage[0]!, snapshot) || facts.events.some((event) =>
        !sameAttribution(event, snapshot) || Date.parse(event.observedAt) > Date.parse(snapshot.observedAt) ||
        event.responseObservedAt !== null && Date.parse(event.responseObservedAt) > Date.parse(snapshot.observedAt) ||
        event.destinationObservedAt !== null && Date.parse(event.destinationObservedAt) > Date.parse(snapshot.observedAt))) invalid();
  return facts;
}

function causeFor(
  source: Source,
  snapshot: PublicAuditCaptureProducerSnapshotV2,
  network: readonly PublicAuditCaptureNetworkFactV2[],
  dns: readonly PublicAuditCaptureDnsFactV2[],
  tls: readonly PublicAuditCaptureTlsFactV2[],
): PublicAuditCaptureSourceCauseV2 | null {
  const fallback: PublicAuditCaptureSourceCauseV2 = source === "network" ? "http_metadata_unavailable"
    : source === "dns" ? "dns_metadata_unavailable" : source === "tls" ? "tls_metadata_unavailable" : "headers_metadata_unavailable";
  const declared = source === "network" ? snapshot.network.coverage
    : source === "dns" ? snapshot.dns.coverage : source === "tls" ? snapshot.tls.coverage : snapshot.headers;
  if (declared.status !== "complete") return declared.causeCode ?? fallback;
  if (source === "network") {
    const hasMainDocumentResponse = network.some((fact) => fact.isMainDocument && fact.statusCode !== null &&
      fact.responsePhase === snapshot.phase && fact.outcome !== "pending");
    return hasMainDocumentResponse ? null : fallback;
  }
  if (source === "headers") {
    const hasMainDocumentHeaders = network.some((fact) => fact.isMainDocument &&
      fact.statusCode !== null && fact.securityHeaders !== null);
    return hasMainDocumentHeaders ? null : fallback;
  }
  if (source === "dns") {
    const networkHosts = new Set(network.map(({ hostname }) => hostname));
    const dnsHosts = new Set(dns.map(({ hostname }) => hostname));
    return snapshot.dns.aaaaObserved && dns.length > 0 && networkHosts.size > 0 &&
      [...networkHosts].every((hostname) => dnsHosts.has(hostname)) ? null : fallback;
  }
  const tlsByConnection = new Map(tls.map(({ connectionSequence, hostname }) => [connectionSequence, hostname]));
  const httpsEvents = network.filter(({ scheme, connectionSequence }) => scheme === "https" && connectionSequence !== null);
  return tls.length > 0 && httpsEvents.length > 0 &&
    httpsEvents.every(({ hostname, connectionSequence }) => tlsByConnection.get(connectionSequence!) === hostname)
    ? null : fallback;
}

function measureOutputBytes(value: unknown): number {
  const json = JSON.stringify(value);
  const bytes = Buffer.byteLength(json, "utf8");
  return bytes;
}

function identityOf(snapshot: Identity): Identity {
  return { analysisId: snapshot.analysisId, runId: snapshot.runId, requestId: snapshot.requestId, requestedHostname: snapshot.requestedHostname };
}
function sameAttribution(value: Attribution, expected: Attribution): boolean {
  return value.branch === expected.branch && value.phase === expected.phase && value.checkpoint === expected.checkpoint;
}
function isAttribution(value: Record<string, unknown>): value is Record<string, unknown> & Attribution {
  return oneOf(["reject", "accept_withdraw"], value.branch) &&
    oneOf(["before_consent", "rejected", "accepted", "after_withdrawal"], value.phase) &&
    oneOf(["initial", "after_action", "after_reload"], value.checkpoint) &&
    (value.phase === "before_consent" ? value.checkpoint === "initial" : value.checkpoint !== "initial") &&
    (value.branch === "reject" ? value.phase === "before_consent" || value.phase === "rejected" : value.phase !== "rejected");
}
function isCoverage(value: unknown): value is Coverage {
  return isRecord(value) && oneOf(["complete", "incomplete"], value.status) &&
    (oneOf(["capture_observation_incomplete", "capture_protocol_failed", "capture_budget_exceeded", "capture_timeout", "dns_metadata_unavailable", "dns_observation_limit_exceeded", "dns_resolution_blocked", "tls_metadata_unavailable", "tls_validation_failed", "http_metadata_unavailable", "redirect_metadata_inconsistent", "headers_metadata_unavailable"], value.causeCode) || value.causeCode === null) &&
    (value.status === "complete" ? value.causeCode === null : value.causeCode !== null);
}
function isRedirect(value: unknown): boolean {
  return isRecord(value) && exactKeys(value, ["toHostname", "toScheme", "followed"]) && isHostname(value.toHostname) &&
    oneOf(["http", "https"], value.toScheme) && typeof value.followed === "boolean";
}
function isHeaders(value: unknown): boolean {
  return isRecord(value) && exactKeys(value, ["hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"]) &&
    [value.hsts, value.nosniff, value.frameProtection, value.referrerPolicy, value.csp].every((item) => typeof item === "boolean");
}
function isHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try { return normalizeHostname(value) === value; } catch { return false; }
}
function isUtc(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}
function isUuid(value: unknown): value is string { return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value); }
function validateIncreasing(values: readonly number[]): void {
  let previous = 0;
  for (const value of values) {
    if (value <= previous) invalid();
    previous = value;
  }
}
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value); return actual.length === keys.length && actual.every((key) => keys.includes(key));
}
function isInteger(value: unknown, min: number, max: number): value is number { return Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max; }
function oneOf<T extends string>(values: readonly T[], value: unknown): value is T { return typeof value === "string" && values.includes(value as T); }
function invalid(): never { throw new Error("invalid"); }
