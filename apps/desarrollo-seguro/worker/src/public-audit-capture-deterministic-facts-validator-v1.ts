import {
  PUBLIC_AUDIT_CAPTURE_PHASES_V1,
  type PublicAuditCaptureBranchV1,
  type PublicAuditCaptureCaptureCauseV1,
  type PublicAuditCaptureDeterministicFactsV1,
  type PublicAuditCapturePhaseFactsV1,
  type PublicAuditCaptureSourceCauseV1,
  type PublicAuditCaptureSourceNameV1,
} from "./public-audit-capture-deterministic-observations-contract-v1.js";

const SOURCE_NAMES: readonly PublicAuditCaptureSourceNameV1[] = ["network", "dns", "tls", "headers"];
const CAPTURE_CAUSES: readonly PublicAuditCaptureCaptureCauseV1[] = [
  "capture_observation_incomplete",
  "capture_timeout",
  "capture_protocol_failed",
  "capture_budget_exceeded",
];
const SOURCE_CAUSES: readonly PublicAuditCaptureSourceCauseV1[] = [
  ...CAPTURE_CAUSES,
  "dns_metadata_unavailable",
  "dns_observation_limit_exceeded",
  "dns_resolution_blocked",
  "tls_metadata_unavailable",
  "tls_validation_failed",
  "http_metadata_unavailable",
  "redirect_metadata_inconsistent",
  "headers_metadata_unavailable",
];
const RESOURCE_TYPES = ["document", "stylesheet", "image", "media", "font", "script", "texttrack", "xhr", "fetch", "eventsource", "websocket", "manifest", "other"] as const;
const INVALID_FACTS = "public_audit_capture_deterministic_facts_invalid";
const HOSTNAME_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const EXPECTED_BRANCH_CHECKPOINTS: Readonly<Record<string, readonly { checkpoint: string; branch: PublicAuditCaptureBranchV1 }[]>> = {
  before_consent: [
    { checkpoint: "initial", branch: "reject" },
    { checkpoint: "initial", branch: "accept_withdraw" },
  ],
  rejected: [{ checkpoint: "after_action", branch: "reject" }],
  accepted: [
    { checkpoint: "after_action", branch: "accept_withdraw" },
    { checkpoint: "after_reload", branch: "accept_withdraw" },
  ],
  after_withdrawal: [
    { checkpoint: "after_action", branch: "accept_withdraw" },
    { checkpoint: "after_reload", branch: "accept_withdraw" },
  ],
};

type SequenceStateV1 = { events: number; dns: number };

function invalid(): never {
  throw new Error(INVALID_FACTS);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isRecord(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isOneOf<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === "string" && values.includes(value as T);
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

function isHostname(value: unknown): value is string {
  return typeof value === "string" && value === value.toLowerCase() && HOSTNAME_RE.test(value) && !isIpv4Literal(value);
}

function isIpv4Literal(value: string): boolean {
  try {
    const canonicalHostname = new URL(`http://${value}`).hostname;
    return /^(?:\d{1,3}\.){3}\d{1,3}$/u.test(canonicalHostname);
  } catch {
    return false;
  }
}

function isSourceCause(source: PublicAuditCaptureSourceNameV1, cause: unknown): cause is PublicAuditCaptureSourceCauseV1 | null {
  if (cause === null) return true;
  if (!isOneOf(cause, SOURCE_CAUSES)) return false;
  if (cause.startsWith("capture_")) return true;
  if (source === "dns") return cause.startsWith("dns_");
  if (source === "tls") return cause.startsWith("tls_");
  if (source === "network") return cause.startsWith("http_") || cause === "redirect_metadata_inconsistent";
  return cause.startsWith("headers_");
}

function validateCheckpointRows(phase: Record<string, unknown>, phaseName: string): boolean {
  if (!Array.isArray(phase.checkpoints)) return false;
  const expected = EXPECTED_BRANCH_CHECKPOINTS[phaseName];
  if (phase.checkpoints.length > expected.length) return false;
  const seen = new Set<string>();
  let order = -1;
  for (const row of phase.checkpoints) {
    if (!hasExactKeys(row, ["checkpoint", "branch", "status", "observedAt", "causeCode"])) return false;
    const checkpoint = row.checkpoint;
    const currentOrder = expected.findIndex((entry) => entry.checkpoint === checkpoint && entry.branch === row.branch);
    const pair = `${String(checkpoint)}:${String(row.branch)}`;
    if (currentOrder < 0 || currentOrder <= order || seen.has(pair) || !isOneOf(row.branch, ["reject", "accept_withdraw"])) return false;
    if (!isOneOf(row.status, ["complete", "incomplete"])) return false;
    if (row.observedAt !== null && !isCanonicalUtc(row.observedAt)) return false;
    if (row.status === "complete" ? row.observedAt === null : row.causeCode === null) return false;
    const validCause = row.causeCode === null || isOneOf(row.causeCode, CAPTURE_CAUSES);
    if (!validCause || (row.status === "complete" ? row.causeCode !== null : row.causeCode === null)) return false;
    order = currentOrder;
    seen.add(pair);
  }
  return true;
}

function isCanonicalUtc(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value;
}

function validateNetworkFact(event: unknown, phase: PublicAuditCapturePhaseFactsV1, state: SequenceStateV1): boolean {
  if (!hasExactKeys(event, ["sequence", "branch", "documentSequence", "connectionSequence", "phaseAtStart", "checkpoint", "responsePhase", "hostname", "scheme", "resourceType", "isMainDocument", "outcome", "statusCode", "redirect", "securityHeaders"])) return false;
  const checkpoint = phase.checkpoints.find((row) => row.checkpoint === event.checkpoint && row.branch === event.branch);
  if (!isIntegerInRange(event.sequence, 1, 400) || event.sequence <= state.events || event.phaseAtStart !== phase.phase || !checkpoint || (event.responsePhase !== null && !isOneOf(event.responsePhase, PUBLIC_AUDIT_CAPTURE_PHASES_V1)) || !isHostname(event.hostname) || !isOneOf(event.scheme, ["http", "https"]) || !isOneOf(event.resourceType, RESOURCE_TYPES) || typeof event.isMainDocument !== "boolean" || !isOneOf(event.outcome, ["completed", "failed", "blocked", "pending"])) return false;
  state.events = event.sequence;
  if (event.documentSequence !== null && !isIntegerInRange(event.documentSequence, 1, 400)) return false;
  if (event.isMainDocument ? event.documentSequence === null : event.documentSequence !== null) return false;
  if (event.isMainDocument && event.resourceType !== "document") return false;
  if (event.scheme === "http" ? event.connectionSequence !== null : event.connectionSequence !== null && !isIntegerInRange(event.connectionSequence, 1, 400)) return false;
  if (event.statusCode !== null && !isIntegerInRange(event.statusCode, 100, 599)) return false;
  if (event.responsePhase === null ? event.statusCode !== null || event.redirect !== null || event.securityHeaders !== null : event.statusCode === null) return false;
  if (event.redirect !== null) {
    if (!hasExactKeys(event.redirect, ["toHostname", "toScheme", "followed"]) || !isHostname(event.redirect.toHostname) || !isOneOf(event.redirect.toScheme, ["http", "https"]) || typeof event.redirect.followed !== "boolean" || ![301, 302, 303, 307, 308].includes(event.statusCode as number)) return false;
  }
  if (event.securityHeaders !== null) {
    if (!event.isMainDocument || event.scheme !== "https" || event.statusCode === null || !hasExactKeys(event.securityHeaders, ["hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"]) || Object.values(event.securityHeaders).some((value) => typeof value !== "boolean")) return false;
  }
  if (event.outcome === "pending" && phase.sources.network === "complete") return false;
  return true;
}

function validateDnsFact(dns: unknown, phase: PublicAuditCapturePhaseFactsV1, state: SequenceStateV1): boolean {
  if (!hasExactKeys(dns, ["sequence", "branch", "checkpoint", "hostname", "status", "aRecordCount", "aaaaRecordCount", "addressClass", "authorization"])) return false;
  if (!isIntegerInRange(dns.sequence, 1, 400) || dns.sequence <= state.dns || !phase.checkpoints.some((row) => row.checkpoint === dns.checkpoint && row.branch === dns.branch) || !isHostname(dns.hostname) || !isOneOf(dns.branch, ["reject", "accept_withdraw"]) || !isOneOf(dns.status, ["resolved", "resolution_failed"]) || !isOneOf(dns.addressClass, ["all_public", "contains_non_public", "unknown"]) || !isOneOf(dns.authorization, ["authorized", "blocked", "unknown"])) return false;
  state.dns = dns.sequence;
  if (dns.status === "resolved") return isIntegerInRange(dns.aRecordCount, 0, 32) &&
    isIntegerInRange(dns.aaaaRecordCount, 0, 32) && dns.aRecordCount + dns.aaaaRecordCount >= 1 &&
    dns.authorization !== "unknown";
  return dns.aRecordCount === null && dns.aaaaRecordCount === null && dns.addressClass === "unknown" && dns.authorization !== "authorized";
}

function validatePhase(phase: unknown, index: number, state: SequenceStateV1): phase is PublicAuditCapturePhaseFactsV1 {
  const phaseName = PUBLIC_AUDIT_CAPTURE_PHASES_V1[index];
  if (!hasExactKeys(phase, ["phase", "checkpoints", "sources", "causes", "events", "dnsResolutions"]) || phase.phase !== phaseName || !validateCheckpointRows(phase, phaseName)) return false;
  if (!hasExactKeys(phase.sources, SOURCE_NAMES) || !hasExactKeys(phase.causes, SOURCE_NAMES)) return false;
  for (const source of SOURCE_NAMES) {
    const sourceStatus = phase.sources[source];
    const cause = phase.causes[source];
    if (!isOneOf(sourceStatus, ["complete", "incomplete"]) || !isSourceCause(source, cause) || (sourceStatus === "complete" ? cause !== null : cause === null)) return false;
  }
  if (!Array.isArray(phase.events) || !Array.isArray(phase.dnsResolutions) || phase.events.length > 400 || phase.dnsResolutions.length > 400) return false;
  const typed = phase as unknown as PublicAuditCapturePhaseFactsV1;
  for (const event of phase.events) if (!validateNetworkFact(event, typed, state)) return false;
  for (const dns of phase.dnsResolutions) if (!validateDnsFact(dns, typed, state)) return false;
  return true;
}

function validateTlsFacts(input: Record<string, unknown>, phases: PublicAuditCapturePhaseFactsV1[]): boolean {
  if (!Array.isArray(input.tlsConnections) || input.tlsConnections.length > 400) return false;
  let previousSequence = 0;
  let previousHostname = "";
  const seenPairs = new Set<string>();
  const validProtocols = ["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3", "other"] as const;
  for (const fact of input.tlsConnections) {
    if (!hasExactKeys(fact, ["connectionSequence", "branch", "hostname", "observedPhase", "checkpoint", "protocol", "certificate", "hostnameMatch"]) || !isIntegerInRange(fact.connectionSequence, 1, 400) || fact.connectionSequence < previousSequence || !isHostname(fact.hostname) || (fact.connectionSequence === previousSequence && fact.hostname <= previousHostname) || !isOneOf(fact.branch, ["reject", "accept_withdraw"]) || !isOneOf(fact.observedPhase, PUBLIC_AUDIT_CAPTURE_PHASES_V1) || !isOneOf(fact.protocol, validProtocols) && fact.protocol !== null || !isOneOf(fact.certificate, ["valid", "invalid", "unknown"]) || !isOneOf(fact.hostnameMatch, ["match", "mismatch", "unknown"])) return false;
    const observedPhaseIndex = PUBLIC_AUDIT_CAPTURE_PHASES_V1.indexOf(fact.observedPhase);
    const observedPhase = phases[observedPhaseIndex];
    const checkpoint = observedPhase?.checkpoints.find((row) => row.checkpoint === fact.checkpoint && row.branch === fact.branch && row.status === "complete");
    if (!checkpoint) return false;
    const pair = `${fact.connectionSequence}\u0000${fact.hostname}`;
    if (seenPairs.has(pair)) return false;
    seenPairs.add(pair);
    previousSequence = fact.connectionSequence;
    previousHostname = fact.hostname;
  }
  return true;
}

function hasMissingExpectedCheckpoints(phase: PublicAuditCapturePhaseFactsV1): boolean {
  const expected = EXPECTED_BRANCH_CHECKPOINTS[phase.phase];
  return expected.some(({ checkpoint, branch }) => !phase.checkpoints.some((row) => row.checkpoint === checkpoint && row.branch === branch && row.status === "complete"));
}

export function validatePublicAuditCaptureDeterministicFactsV1(input: unknown): asserts input is PublicAuditCaptureDeterministicFactsV1 {
  if (!hasExactKeys(input, ["contractVersion", "requestId", "requestedHostname", "captureComplete", "captureCauseCode", "phases", "tlsConnections"]) || input.contractVersion !== 1 || typeof input.requestId !== "string" || !UUID_RE.test(input.requestId) || !isHostname(input.requestedHostname) || typeof input.captureComplete !== "boolean" || (input.captureComplete ? input.captureCauseCode !== null : !isOneOf(input.captureCauseCode, CAPTURE_CAUSES)) || !Array.isArray(input.phases) || input.phases.length !== PUBLIC_AUDIT_CAPTURE_PHASES_V1.length) invalid();
  const state: SequenceStateV1 = { events: 0, dns: 0 };
  const phases: PublicAuditCapturePhaseFactsV1[] = [];
  for (let index = 0; index < PUBLIC_AUDIT_CAPTURE_PHASES_V1.length; index += 1) {
    const phase = input.phases[index];
    if (!validatePhase(phase, index, state)) invalid();
    phases.push(phase);
  }
  if (!validateCheckpointTimeOrder(phases)) invalid();
  if (!validateTlsFacts(input, phases)) invalid();
  const typedInput = input as unknown as PublicAuditCaptureDeterministicFactsV1;
  if (typedInput.captureComplete) {
    if (typedInput.phases.some((phase) => SOURCE_NAMES.some((source) => phase.sources[source] !== "complete") || hasMissingExpectedCheckpoints(phase))) invalid();
    if (typedInput.phases.some((phase) => phase.checkpoints.some((row) => row.causeCode?.startsWith("capture_") === true)) || typedInput.phases.some((phase) => SOURCE_NAMES.some((source) => phase.causes[source]?.startsWith("capture_") === true))) invalid();
  }
}

function validateCheckpointTimeOrder(phases: readonly PublicAuditCapturePhaseFactsV1[]): boolean {
  const previousByBranch = new Map<PublicAuditCaptureBranchV1, number>();
  const observedAtValues = new Set<string>();
  for (const phase of phases) {
    for (const checkpoint of phase.checkpoints) {
      if (checkpoint.observedAt === null) continue;
      if (observedAtValues.has(checkpoint.observedAt)) return false;
      const observedAt = Date.parse(checkpoint.observedAt);
      const previous = previousByBranch.get(checkpoint.branch);
      if (previous !== undefined && observedAt <= previous) return false;
      observedAtValues.add(checkpoint.observedAt);
      previousByBranch.set(checkpoint.branch, observedAt);
    }
  }
  return true;
}
