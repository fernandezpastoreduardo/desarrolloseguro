import { parsePublicAuditCaptureDeterministicFactsV2 } from "./public-audit-capture-deterministic-facts-v2.js";
import { parsePublicAuditRunV2, type PublicAuditRunV2 } from "./public-audit-run-v2.js";
import { PUBLIC_AUDIT_SOURCES_V2 } from "./public-audit-source-catalog-v2.js";

export const PUBLIC_AUDIT_LUNA_INPUT_VERSION_V2 = "public-audit-luna-input-v2" as const;
export const PUBLIC_AUDIT_LUNA_ADVISORY_VERSION_V2 = "public-audit-luna-advisory-v2" as const;

const CATEGORIES = ["tracking_after_rejection", "consent_state_change", "destination_identity", "technical_behavior", "other_candidate"] as const;
const SUMMARY_CODES = [
  "external_request_after_rejection", "storage_after_rejection", "consent_signal_inconsistent",
  "destination_requires_review", "technical_result_requires_review", "evidence_needs_context",
] as const;
const RECHECK_CONTROLS = ["DS-DNS-01", "DS-TLS-01", "DS-TLS-02", "DS-HTTP-01", "DS-HDR-01"] as const;
const RECHECK_PHASES = ["before_consent", "rejected", "accepted", "withdrawn"] as const;
const MAX_EVIDENCE = 3_200;
const MAX_SOURCES = 500;
const MAX_CANDIDATES = 100;
const CANDIDATE_REPORT_STATES = ["complete", "insufficient_evidence"] as const;
const CANDIDATE_REPORT_REASONS = ["analysis_complete", "essential_evidence_missing", "coverage_incomplete", "candidate_refs_missing"] as const;

export type PublicAuditSourceReferenceV2 = {
  sourceRef: string;
  version: string;
  kind: "legal_primary" | "regulator_guidance" | "technical_standard" | "official_vendor_documentation"
    | "audited_entity_document" | "independent_research" | "auditor_measurement";
  jurisdiction: string;
};
export type PublicAuditSourceRegistryV2 = {
  policyVersion: "public-audit-source-registry-v2";
  sources: readonly PublicAuditSourceReferenceV2[];
};
type SafeSourceRefV2 = PublicAuditSourceReferenceV2;
type SafeEvidenceV2 = Record<string, string | number | boolean | null> & { evidenceRef: string; kind: string };

export type PublicAuditLunaInputV2 = {
  policyVersion: typeof PUBLIC_AUDIT_LUNA_INPUT_VERSION_V2;
  capabilities: { mode: "text_only"; vision: "disabled" };
  run: {
    runId: string;
    hostname: string;
    finalHostname: string | null;
    profileVersion: string;
    deterministicRulesVersion: string;
    status: PublicAuditRunV2["status"];
    consentStates: PublicAuditRunV2["consentStates"];
    observations: Array<{
      controlId: string; phase: string; outcome: string; summaryCode: string;
      evidenceRefs: string[]; sourceRefs: string[];
    }>;
    coverage: { essentialObservationStatus: string; unobservedCount: number; disabledTools: ["inspect_consent_ui"] };
  };
  evidence: SafeEvidenceV2[];
  sources: SafeSourceRefV2[];
};

type PublicAuditLunaCandidateV2 = {
    category: (typeof CATEGORIES)[number];
    summaryCode: (typeof SUMMARY_CODES)[number];
    evidenceRefs: string[];
    sourceRefs: string[];
};
export type PublicAuditLunaToolRequestV2 =
  | { kind: "request_registered_source"; sourceRef: string; version: string; evidenceRefs: string[] }
  | { kind: "request_recheck"; controlId: (typeof RECHECK_CONTROLS)[number]; hostname: string;
      phase: (typeof RECHECK_PHASES)[number]; evidenceRefs: string[] };
export type PublicAuditLunaAdvisoryV2 = {
  policyVersion: typeof PUBLIC_AUDIT_LUNA_ADVISORY_VERSION_V2;
  terminal: {
    kind: "candidate_report";
    state: (typeof CANDIDATE_REPORT_STATES)[number];
    reasonCode: (typeof CANDIDATE_REPORT_REASONS)[number];
    candidates: PublicAuditLunaCandidateV2[];
  } | PublicAuditLunaToolRequestV2;
};

export type PublicAuditLunaInputV2Context = { facts: unknown };

const DEFAULT_SOURCE_REGISTRY_V2: PublicAuditSourceRegistryV2 = Object.freeze({
  policyVersion: "public-audit-source-registry-v2",
  sources: Object.freeze(PUBLIC_AUDIT_SOURCES_V2.sources.map(({ sourceRef, version, kind, jurisdiction }) =>
    Object.freeze({ sourceRef, version, kind, jurisdiction }))),
});

/** Projects validated V2 facts into a strictly allowlisted, text-only model input. */
export function buildPublicAuditLunaInputV2(
  runInput: unknown,
  contextInput: PublicAuditLunaInputV2Context,
  registry: PublicAuditSourceRegistryV2 = DEFAULT_SOURCE_REGISTRY_V2,
): PublicAuditLunaInputV2 {
  try {
    if (!isRecord(contextInput) || !exactKeys(contextInput, ["facts"])) invalid();
    const facts = parsePublicAuditCaptureDeterministicFactsV2(contextInput.facts);
    const run = parsePublicAuditRunV2(runInput, { facts });
    const sources = resolvePublicAuditSourceReferencesV2(run.sources, registry);
    const sourceRefs = new Set(sources.map(({ sourceRef }) => sourceRef));
    const evidence = run.deterministicMeasurements.evidence.map(projectEvidence);
    const evidenceRefs = new Set(evidence.map(({ evidenceRef }) => evidenceRef));
    const observations = run.observations.map((observation) => {
      if (observation.evidenceRefs.some((ref) => !evidenceRefs.has(ref)) ||
          observation.sourceRefs.some((ref) => !sourceRefs.has(ref))) invalid();
      return {
        controlId: observation.controlId,
        phase: observation.phase,
        outcome: observation.outcome,
        summaryCode: observation.summaryCode,
        evidenceRefs: [...observation.evidenceRefs],
        sourceRefs: [...observation.sourceRefs],
      };
    });
    const output: PublicAuditLunaInputV2 = {
      policyVersion: PUBLIC_AUDIT_LUNA_INPUT_VERSION_V2,
      capabilities: { mode: "text_only", vision: "disabled" },
      run: {
        runId: run.runId,
        hostname: run.hostname,
        finalHostname: run.finalHostname,
        profileVersion: run.profileVersion,
        deterministicRulesVersion: run.deterministicRulesVersion,
        status: run.status,
        consentStates: { ...run.consentStates },
        observations,
        coverage: {
          essentialObservationStatus: run.coverage.essentialObservationStatus,
          unobservedCount: run.coverage.unobserved.length,
          disabledTools: ["inspect_consent_ui"],
        },
      },
      evidence,
      sources: sources.map(({ sourceRef, version, kind, jurisdiction }) => ({ sourceRef, version, kind, jurisdiction })),
    };
    return parsePublicAuditLunaInputV2(output);
  } catch {
    throw new Error("public_audit_luna_input_v2_invalid");
  }
}

/** Validates the input boundary independently before it is sent to any model adapter. */
export function parsePublicAuditLunaInputV2(input: unknown): PublicAuditLunaInputV2 {
  try {
    if (!isRecord(input) || !exactKeys(input, ["policyVersion", "capabilities", "run", "evidence", "sources"]) ||
        input.policyVersion !== PUBLIC_AUDIT_LUNA_INPUT_VERSION_V2 || !isRecord(input.capabilities) ||
        !exactKeys(input.capabilities, ["mode", "vision"]) || input.capabilities.mode !== "text_only" ||
        input.capabilities.vision !== "disabled" || !isRecord(input.run) ||
        !exactKeys(input.run, ["runId", "hostname", "finalHostname", "profileVersion", "deterministicRulesVersion", "status", "consentStates", "observations", "coverage"]) ||
        typeof input.run.runId !== "string" || !isHost(input.run.hostname) ||
        input.run.finalHostname !== null && !isHost(input.run.finalHostname) ||
        typeof input.run.profileVersion !== "string" || typeof input.run.deterministicRulesVersion !== "string" ||
        !isOneOf(["complete", "incomplete", "failed"] as const, input.run.status) ||
        !isRecord(input.run.consentStates) || !exactKeys(input.run.consentStates, ["before_consent", "rejected", "accepted", "withdrawn"]) ||
        Object.values(input.run.consentStates).some((state) => !isOneOf(["observed", "unavailable", "blocked", "failed"] as const, state)) ||
        !Array.isArray(input.run.observations) || !Array.isArray(input.evidence) || input.evidence.length > MAX_EVIDENCE ||
        !Array.isArray(input.sources) || !isRecord(input.run.coverage) ||
        !exactKeys(input.run.coverage, ["essentialObservationStatus", "unobservedCount", "disabledTools"]) ||
        !isOneOf(["complete", "incomplete", "failed"] as const, input.run.coverage.essentialObservationStatus) ||
        !isInteger(input.run.coverage.unobservedCount) || input.run.coverage.unobservedCount < 0 ||
        !Array.isArray(input.run.coverage.disabledTools) || input.run.coverage.disabledTools.length !== 1 ||
        input.run.coverage.disabledTools[0] !== "inspect_consent_ui") invalid();

    const evidence = input.evidence.map(parseSafeEvidence);
    const sources = input.sources.map(parseSafeSource);
    const evidenceRefs = new Set(evidence.map(({ evidenceRef }) => evidenceRef));
    const sourceRefs = new Set(sources.map(({ sourceRef }) => sourceRef));
    if (evidenceRefs.size !== evidence.length || sourceRefs.size !== sources.length) invalid();
    const observations = input.run.observations.map((entry) => {
      if (!isRecord(entry) || !exactKeys(entry, ["controlId", "phase", "outcome", "summaryCode", "evidenceRefs", "sourceRefs"]) ||
          !isSafeCode(entry.controlId) || !isSafeCode(entry.phase) || !isSafeCode(entry.outcome) ||
          !isSafeCode(entry.summaryCode) || !isStringArray(entry.evidenceRefs) || !isStringArray(entry.sourceRefs) ||
          entry.evidenceRefs.some((ref) => !evidenceRefs.has(ref)) || entry.sourceRefs.some((ref) => !sourceRefs.has(ref))) invalid();
      return { controlId: entry.controlId, phase: entry.phase, outcome: entry.outcome, summaryCode: entry.summaryCode,
        evidenceRefs: [...entry.evidenceRefs], sourceRefs: [...entry.sourceRefs] };
    });
    return {
      policyVersion: PUBLIC_AUDIT_LUNA_INPUT_VERSION_V2,
      capabilities: { mode: "text_only", vision: "disabled" },
      run: {
        runId: input.run.runId, hostname: input.run.hostname, finalHostname: input.run.finalHostname as string | null,
        profileVersion: input.run.profileVersion, deterministicRulesVersion: input.run.deterministicRulesVersion,
        status: input.run.status as PublicAuditRunV2["status"],
        consentStates: input.run.consentStates as PublicAuditRunV2["consentStates"], observations,
        coverage: { essentialObservationStatus: input.run.coverage.essentialObservationStatus as string,
          unobservedCount: input.run.coverage.unobservedCount as number, disabledTools: ["inspect_consent_ui"] },
      },
      evidence, sources,
    };
  } catch {
    throw new Error("public_audit_luna_input_v2_invalid");
  }
}

/** Parses one terminal advisory response; it can never set final assessment fields. */
export function parsePublicAuditLunaAdvisoryV2(input: unknown, inputManifest: unknown): PublicAuditLunaAdvisoryV2 {
  try {
    const manifest = parsePublicAuditLunaInputV2(inputManifest);
    if (!isRecord(input) || !exactKeys(input, ["policyVersion", "terminal"]) ||
        input.policyVersion !== PUBLIC_AUDIT_LUNA_ADVISORY_VERSION_V2 || !isRecord(input.terminal)) invalid();
    const evidenceRefs = new Set(manifest.evidence.map(({ evidenceRef }) => evidenceRef));
    const sourceByRef = new Map(manifest.sources.map((source) => [source.sourceRef, source.version]));
    const observedHostnames = new Set([
      manifest.run.hostname,
      ...(manifest.run.finalHostname === null ? [] : [manifest.run.finalHostname]),
      ...manifest.evidence.flatMap((evidence) => [evidence.hostname, typeof evidence.toHostname === "string" ? evidence.toHostname : null]),
    ].filter((hostname): hostname is string => hostname !== null));
    const authorizedNetworkHostnames = new Set<string>();
    for (const evidence of manifest.evidence) {
      if (evidence.kind === "dns" && evidence.status === "resolved" && evidence.addressClass === "all_public" &&
          evidence.authorization === "authorized" && typeof evidence.hostname === "string") {
        authorizedNetworkHostnames.add(evidence.hostname);
      }
    }
    const terminal = parseTerminal(input.terminal, evidenceRefs, sourceByRef, observedHostnames, authorizedNetworkHostnames);
    return { policyVersion: PUBLIC_AUDIT_LUNA_ADVISORY_VERSION_V2, terminal };
  } catch {
    throw new Error("public_audit_luna_advisory_v2_invalid");
  }
}

function parseTerminal(
  input: Record<string, unknown>,
  evidenceRefs: ReadonlySet<string>,
  sourceVersions: ReadonlyMap<string, string>,
  observedHostnames: ReadonlySet<string>,
  authorizedNetworkHostnames: ReadonlySet<string>,
): PublicAuditLunaAdvisoryV2["terminal"] {
  if (input.kind === "candidate_report") {
    if (!exactKeys(input, ["kind", "state", "reasonCode", "candidates"]) ||
        !isOneOf(CANDIDATE_REPORT_STATES, input.state) || !isOneOf(CANDIDATE_REPORT_REASONS, input.reasonCode) ||
        !Array.isArray(input.candidates) || input.candidates.length > MAX_CANDIDATES) invalid();
    const candidates = input.candidates.map((candidate) => {
      if (!isRecord(candidate) || !exactKeys(candidate, ["category", "summaryCode", "evidenceRefs", "sourceRefs"]) ||
          !isOneOf(CATEGORIES, candidate.category) || !isOneOf(SUMMARY_CODES, candidate.summaryCode) ||
          !validBoundReferences(candidate.evidenceRefs, evidenceRefs, true) ||
          !validBoundReferences(candidate.sourceRefs, new Set(sourceVersions.keys()), false)) invalid();
      return {
        category: candidate.category,
        summaryCode: candidate.summaryCode,
        evidenceRefs: [...candidate.evidenceRefs as string[]],
        sourceRefs: [...candidate.sourceRefs as string[]],
      };
    });
    return { kind: "candidate_report", state: input.state, reasonCode: input.reasonCode, candidates };
  }
  if (input.kind === "request_registered_source") {
    if (!exactKeys(input, ["kind", "sourceRef", "version", "evidenceRefs"]) ||
        typeof input.sourceRef !== "string" || typeof input.version !== "string" ||
        sourceVersions.get(input.sourceRef) !== input.version ||
        !validBoundReferences(input.evidenceRefs, evidenceRefs, true)) invalid();
    return { kind: "request_registered_source", sourceRef: input.sourceRef, version: input.version,
      evidenceRefs: [...input.evidenceRefs as string[]] };
  }
  if (input.kind === "request_recheck") {
    if (!exactKeys(input, ["kind", "controlId", "hostname", "phase", "evidenceRefs"]) ||
        !isOneOf(RECHECK_CONTROLS, input.controlId) || typeof input.hostname !== "string" ||
        !observedHostnames.has(input.hostname) || !isOneOf(RECHECK_PHASES, input.phase) ||
        input.controlId !== "DS-DNS-01" && !authorizedNetworkHostnames.has(input.hostname) ||
        !validBoundReferences(input.evidenceRefs, evidenceRefs, true)) invalid();
    return { kind: "request_recheck", controlId: input.controlId, hostname: input.hostname,
      phase: input.phase, evidenceRefs: [...input.evidenceRefs as string[]] };
  }
  return invalid();
}

function validBoundReferences(input: unknown, allowed: ReadonlySet<string>, required: boolean): input is string[] {
  return isStringArray(input) && (required ? input.length > 0 : true) &&
    new Set(input).size === input.length && input.every((ref) => allowed.has(ref));
}

export function resolvePublicAuditSourceReferencesV2(
  runSourcesInput: unknown,
  registryInput: unknown,
): SafeSourceRefV2[] {
  try {
    if (!isRecord(registryInput) || registryInput.policyVersion !== "public-audit-source-registry-v2" ||
        !Array.isArray(registryInput.sources) || registryInput.sources.length > MAX_SOURCES ||
        !Array.isArray(runSourcesInput) || runSourcesInput.length > MAX_SOURCES) invalid();
    const entries = new Map<string, PublicAuditSourceReferenceV2>();
    for (const source of registryInput.sources) {
      const parsed = parseSafeSource(source);
      if (entries.has(parsed.sourceRef)) invalid();
      entries.set(parsed.sourceRef, parsed);
    }
    const seenRunRefs = new Set<string>();
    return runSourcesInput.map((source) => {
      if (!isRecord(source) || !exactKeys(source, ["sourceRef", "version"]) ||
          typeof source.sourceRef !== "string" || typeof source.version !== "string" ||
          seenRunRefs.has(source.sourceRef)) invalid();
      seenRunRefs.add(source.sourceRef);
      const entry = entries.get(source.sourceRef);
      if (!entry || entry.version !== source.version) invalid();
      return { ...entry };
    });
  } catch {
    throw new Error("public_audit_luna_source_registry_v2_invalid");
  }
}

function projectEvidence(input: PublicAuditRunV2["deterministicMeasurements"]["evidence"][number]): SafeEvidenceV2 {
  const { evidenceRef, kind, phase, observedAt, branch, checkpoint, hostname } = input;
  const common = { evidenceRef, kind, phase, observedAt, branch, checkpoint, hostname };
  if (input.kind === "dns") return { ...common, status: input.status, aRecordCount: input.aRecordCount,
    aaaaRecordCount: input.aaaaRecordCount, addressClass: input.addressClass, authorization: input.authorization };
  if (input.kind === "tls") return { ...common, protocol: input.protocol, certificate: input.certificate, hostnameMatch: input.hostnameMatch };
  if (input.kind === "http") return { ...common, scheme: input.scheme, resourceType: input.resourceType,
    responseOutcome: input.responseOutcome, statusCode: input.statusCode, transition: input.transition,
    toHostname: input.toHostname, toScheme: input.toScheme, initiator: input.initiator };
  return { ...common, statusCode: input.statusCode, hsts: input.hsts, nosniff: input.nosniff,
    frameProtection: input.frameProtection, referrerPolicy: input.referrerPolicy, csp: input.csp };
}

function parseSafeEvidence(input: unknown): SafeEvidenceV2 {
  if (!isRecord(input) || typeof input.evidenceRef !== "string" || !isUuid(input.evidenceRef) ||
      !isOneOf(["dns", "tls", "http", "headers"] as const, input.kind) ||
      Object.keys(input).some((key) => /url|path|query|cookie|payload|header|secret|body|text|html|storage/iu.test(key)) ||
      Object.values(input).some((value) => typeof value === "string" && isIpAddressLiteral(value))) invalid();
  const allowed: Record<string, readonly string[]> = {
    dns: ["evidenceRef", "kind", "phase", "observedAt", "branch", "checkpoint", "hostname", "status", "aRecordCount", "aaaaRecordCount", "addressClass", "authorization"],
    tls: ["evidenceRef", "kind", "phase", "observedAt", "branch", "checkpoint", "hostname", "protocol", "certificate", "hostnameMatch"],
    http: ["evidenceRef", "kind", "phase", "observedAt", "branch", "checkpoint", "hostname", "scheme", "resourceType", "responseOutcome", "statusCode", "transition", "toHostname", "toScheme", "initiator"],
    headers: ["evidenceRef", "kind", "phase", "observedAt", "branch", "checkpoint", "hostname", "statusCode", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"],
  };
  if (Object.keys(input).some((key) => !allowed[input.kind as string]?.includes(key))) invalid();
  if (!isEvidenceValueSetValid(input)) invalid();
  return input as SafeEvidenceV2;
}

function isEvidenceValueSetValid(input: Record<string, unknown>): boolean {
  const common = isUuid(input.evidenceRef) && isOneOf(["before_consent", "rejected", "accepted", "withdrawn"] as const, input.phase) &&
    isCanonicalUtc(input.observedAt) && isOneOf(["reject", "accept_withdraw"] as const, input.branch) &&
    isOneOf(["initial", "after_action", "after_reload"] as const, input.checkpoint) && isHost(input.hostname);
  if (!common) return false;
  if (input.kind === "dns") return isOneOf(["resolved", "resolution_failed"] as const, input.status) &&
    isNullableCount(input.aRecordCount) && isNullableCount(input.aaaaRecordCount) &&
    isOneOf(["all_public", "contains_non_public", "unknown"] as const, input.addressClass) &&
    isOneOf(["authorized", "blocked", "unknown"] as const, input.authorization);
  if (input.kind === "tls") return isOneOf(["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3", "other"] as const, input.protocol) || input.protocol === null
    ? isOneOf(["valid", "invalid", "unknown"] as const, input.certificate) &&
      isOneOf(["match", "mismatch", "unknown"] as const, input.hostnameMatch)
    : false;
  if (input.kind === "http") return isOneOf(["http", "https"] as const, input.scheme) &&
    isOneOf(["document", "stylesheet", "image", "media", "font", "script", "texttrack", "xhr", "fetch", "eventsource", "websocket", "manifest", "other"] as const, input.resourceType) &&
    isOneOf(["completed", "failed", "blocked", "pending"] as const, input.responseOutcome) &&
    isNullableStatus(input.statusCode) && isOneOf(["initial", "http_redirect", "redirect_destination", "document_navigation"] as const, input.transition) &&
    (input.toHostname === null || isHost(input.toHostname)) &&
    (input.toScheme === null || isOneOf(["http", "https"] as const, input.toScheme)) &&
    (isOneOf(["script", "unknown"] as const, input.initiator) || input.initiator === null);
  return isStatus(input.statusCode) && typeof input.hsts === "boolean" && typeof input.nosniff === "boolean" &&
    typeof input.frameProtection === "boolean" && typeof input.referrerPolicy === "boolean" && typeof input.csp === "boolean";
}

function parseSafeSource(input: unknown): SafeSourceRefV2 {
  if (!isRecord(input) || !exactKeys(input, ["sourceRef", "version", "kind", "jurisdiction"]) ||
      typeof input.sourceRef !== "string" || typeof input.version !== "string" ||
      !isOneOf(["legal_primary", "regulator_guidance", "technical_standard", "official_vendor_documentation", "audited_entity_document", "independent_research", "auditor_measurement"] as const, input.kind) ||
      typeof input.jurisdiction !== "string" || !/^[A-Z]{2,8}$/u.test(input.jurisdiction) ||
      !/^[a-z][a-z0-9]*(?:-[a-z0-9]+){1,12}$/u.test(input.sourceRef) ||
      !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-v[1-9][0-9]*$/u.test(input.version)) invalid();
  return { sourceRef: input.sourceRef, version: input.version, kind: input.kind, jurisdiction: input.jurisdiction };
}
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean { return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key)); }
function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] { return typeof value === "string" && values.includes(value); }
function isStringArray(value: unknown): value is string[] { return Array.isArray(value) && value.every((entry) => typeof entry === "string"); }
function isSafeCode(value: unknown): value is string { return typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/u.test(value); }
function isInteger(value: unknown): value is number { return typeof value === "number" && Number.isInteger(value); }
function isUuid(value: unknown): value is string { return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value); }
function isHost(value: unknown): value is string { return typeof value === "string" && /^[a-z0-9.-]{1,253}$/u.test(value) && !isIpAddressLiteral(value); }
function isIpAddressLiteral(value: string): boolean {
  if (value.includes(":")) return /^[0-9a-f:]+$/iu.test(value) && value.split(":").length >= 3;
  const octets = value.split(".");
  return octets.length === 4 && octets.every((octet) => /^\d{1,3}$/u.test(octet) && Number(octet) <= 255);
}
function isCanonicalUtc(value: unknown): value is string { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value; }
function isNullableCount(value: unknown): boolean { return value === null || isInteger(value) && value >= 0; }
function isNullableStatus(value: unknown): boolean { return value === null || isStatus(value); }
function isStatus(value: unknown): value is number { return isInteger(value) && value >= 100 && value <= 599; }
function invalid(): never { throw new Error("invalid_luna_advisory_v2"); }
