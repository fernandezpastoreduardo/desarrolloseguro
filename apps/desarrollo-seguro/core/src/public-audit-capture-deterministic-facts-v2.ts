import {
  PUBLIC_AUDIT_BROWSER_FACT_CHECKPOINT_BY_PHASE_V2,
  PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2,
  isPublicAuditBrowserFactPhaseV2,
  parsePublicAuditBrowserBeforeChoiceFactsV2,
  type PublicAuditCaptureCookieFactV2,
  type PublicAuditCaptureThirdPartyRequestFactV2,
  type PublicAuditCaptureWebStorageFactV2,
} from "./public-audit-browser-before-choice-facts-v2.js";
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
  parsePublicAuditIdentifierTransmissionV1,
  type PublicAuditIdentifierTransmissionV1,
} from "./public-audit-identifier-transmission-v1.js";
import {
  hasExactKeys,
  isCanonicalHostname,
  isCanonicalUtc,
  isIntegerInRange,
  isNullableIntegerInRange,
  isOneOf,
  isRecord,
} from "./public-audit-strict-guards-v2.js";

export const PUBLIC_AUDIT_CAPTURE_FACTS_VERSION_V2 = 2 as const;
export const PUBLIC_AUDIT_CAPTURE_BRANCHES_V2 = ["reject", "accept_withdraw"] as const;
export const PUBLIC_AUDIT_CAPTURE_PHASES_V2 = [
  "before_consent", "rejected", "accepted", "after_withdrawal",
] as const;
export const PUBLIC_AUDIT_CAPTURE_CHECKPOINTS_V2 = ["initial", "after_action", "after_reload"] as const;

/**
 * Causa propia de las fases `accepted` y `after_withdrawal` de `accept_withdraw` mientras esa rama no se ejecuta en esta
 * versión (CUB2 A). No es una causa de captura: no vale como `captureCauseCode` ni en la rama de rechazo.
 */
export const PUBLIC_AUDIT_ACCEPT_WITHDRAW_NOT_EXECUTED_CAUSE_V2 = "accept_withdraw_not_executed_in_version" as const;
export type PublicAuditCaptureBranchV2 = (typeof PUBLIC_AUDIT_CAPTURE_BRANCHES_V2)[number];
export type PublicAuditCapturePhaseV2 = (typeof PUBLIC_AUDIT_CAPTURE_PHASES_V2)[number];
export type PublicAuditCaptureCheckpointV2 = (typeof PUBLIC_AUDIT_CAPTURE_CHECKPOINTS_V2)[number];
export type PublicAuditCaptureCaptureCauseV2 =
  | "capture_observation_incomplete"
  | "capture_timeout"
  | "capture_protocol_failed"
  | "capture_budget_exceeded";
export type PublicAuditCaptureSourceCauseV2 = PublicAuditCaptureCaptureCauseV2
  | typeof PUBLIC_AUDIT_ACCEPT_WITHDRAW_NOT_EXECUTED_CAUSE_V2
  | "dns_metadata_unavailable"
  | "dns_observation_limit_exceeded"
  | "dns_resolution_blocked"
  | "tls_metadata_unavailable"
  | "tls_validation_failed"
  | "http_metadata_unavailable"
  | "redirect_metadata_inconsistent"
  | "headers_metadata_unavailable"
  | PublicAuditHeadersObservationCauseV2;

export type PublicAuditCaptureCheckpointFactV2 = {
  checkpoint: PublicAuditCaptureCheckpointV2;
  status: "complete" | "incomplete";
  observedAt: string | null;
  causeCode: PublicAuditCaptureCaptureCauseV2 | typeof PUBLIC_AUDIT_ACCEPT_WITHDRAW_NOT_EXECUTED_CAUSE_V2 | null;
  sourceCauses: Record<"network" | "dns" | "tls" | "headers", PublicAuditCaptureSourceCauseV2 | null>;
};

export type PublicAuditCaptureNetworkFactV2 = {
  branch: PublicAuditCaptureBranchV2;
  sequence: number;
  documentSequence: number | null;
  connectionSequence: number | null;
  phaseAtStart: PublicAuditCapturePhaseV2;
  checkpoint: PublicAuditCaptureCheckpointV2;
  responsePhase: PublicAuditCapturePhaseV2 | null;
  hostname: string;
  scheme: "http" | "https";
  method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS" | "OTHER";
  resourceType: "document" | "stylesheet" | "image" | "media" | "font" | "script"
    | "texttrack" | "xhr" | "fetch" | "eventsource" | "websocket" | "manifest" | "other";
  isMainDocument: boolean;
  outcome: "completed" | "failed" | "blocked" | "pending";
  statusCode: number | null;
  redirect: null | { toHostname: string; toScheme: "http" | "https"; followed: boolean };
  securityHeaders: null | {
    hsts: boolean;
    nosniff: boolean;
    frameProtection: boolean;
    referrerPolicy: boolean;
    csp: boolean;
  } & Partial<PublicAuditHeaderPresenceV1>;
  observedAt: string;
};

export type PublicAuditCaptureDnsFactV2 = {
  branch: PublicAuditCaptureBranchV2;
  sequence: number;
  checkpoint: PublicAuditCaptureCheckpointV2;
  hostname: string;
  status: "resolved" | "resolution_failed";
  aRecordCount: number | null;
  aaaaRecordCount: number | null;
  addressClass: "all_public" | "contains_non_public" | "unknown";
  authorization: "authorized" | "blocked" | "unknown";
  observedAt: string;
};

export type PublicAuditCaptureTlsFactV2 = {
  branch: PublicAuditCaptureBranchV2;
  connectionSequence: number;
  hostname: string;
  observedPhase: PublicAuditCapturePhaseV2;
  checkpoint: PublicAuditCaptureCheckpointV2;
  protocol: "TLSv1" | "TLSv1.1" | "TLSv1.2" | "TLSv1.3" | "other" | null;
  certificate: "valid" | "invalid" | "expired" | "self_signed" | "unknown";
  hostnameMatch: "match" | "mismatch" | "unknown";
  /** Solo presente cuando la sonda de versiones TLS se ejecutó y midió esta versión. */
  tls10Accepted?: boolean;
  /** Solo presente cuando la sonda de versiones TLS se ejecutó y midió esta versión. */
  tls11Accepted?: boolean;
  observedAt: string;
};

export type PublicAuditCapturePhaseFactsV2 = {
  phase: PublicAuditCapturePhaseV2;
  checkpoints: PublicAuditCaptureCheckpointFactV2[];
  sources: Record<"network" | "dns" | "tls" | "headers", "complete" | "incomplete">;
  causes: Record<"network" | "dns" | "tls" | "headers", PublicAuditCaptureSourceCauseV2 | null>;
  /**
   * Carga del navegador completa (`pageLoad` "complete") en la fase. Ausente en bundles anteriores: se trata como true,
   * es decir, la regla estricta de `pending` de siempre.
   */
  browserLoadComplete: boolean;
  events: PublicAuditCaptureNetworkFactV2[];
  dnsResolutions: PublicAuditCaptureDnsFactV2[];
  tlsConnections: PublicAuditCaptureTlsFactV2[];
  cookies: PublicAuditCaptureCookieFactV2[];
  webStorage: PublicAuditCaptureWebStorageFactV2[];
  thirdPartyRequests: PublicAuditCaptureThirdPartyRequestFactV2[];
  /**
   * Medición sin cookies (C3b-1 y tras rechazar). Solo en `before_consent` (checkpoint `initial`) o `rejected` (checkpoint
   * `after_action`), y solo si la observación la pidió: ausente en otro caso. `observedAt` es el de ese checkpoint.
   */
  identifierTransmission?: PublicAuditCaptureIdentifierTransmissionFactV2;
};

export type PublicAuditCaptureIdentifierTransmissionFactV2 = PublicAuditIdentifierTransmissionV1 & {
  observedAt: string;
};

export type PublicAuditCaptureBranchFactsV2<B extends PublicAuditCaptureBranchV2 = PublicAuditCaptureBranchV2> = {
  branch: B;
  phases: PublicAuditCapturePhaseFactsV2[];
};

export type PublicAuditCaptureDeterministicFactsV2 = {
  contractVersion: typeof PUBLIC_AUDIT_CAPTURE_FACTS_VERSION_V2;
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  captureComplete: boolean;
  captureCauseCode: PublicAuditCaptureCaptureCauseV2 | null;
  branches: [
    PublicAuditCaptureBranchFactsV2<"reject">,
    PublicAuditCaptureBranchFactsV2<"accept_withdraw">,
  ];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const MAX_SOURCE_FACTS_PER_BRANCH = 400;
const SOURCES = ["network", "dns", "tls", "headers"] as const;
const PHASE_CHECKPOINTS: Readonly<Record<PublicAuditCapturePhaseV2, readonly PublicAuditCaptureCheckpointV2[]>> = {
  before_consent: ["initial"],
  rejected: ["after_action"],
  accepted: ["after_action", "after_reload"],
  after_withdrawal: ["after_action", "after_reload"],
};
const BRANCH_PHASES: Readonly<Record<PublicAuditCaptureBranchV2, readonly PublicAuditCapturePhaseV2[]>> = {
  reject: ["before_consent", "rejected"],
  accept_withdraw: ["before_consent", "accepted", "after_withdrawal"],
};
const CAPTURE_CAUSES = [
  "capture_observation_incomplete", "capture_timeout", "capture_protocol_failed", "capture_budget_exceeded",
] as const satisfies readonly PublicAuditCaptureCaptureCauseV2[];
const SOURCE_CAUSES: readonly PublicAuditCaptureSourceCauseV2[] = [
  ...CAPTURE_CAUSES,
  "dns_metadata_unavailable", "dns_observation_limit_exceeded", "dns_resolution_blocked",
  "tls_metadata_unavailable", "tls_validation_failed", "http_metadata_unavailable",
  "redirect_metadata_inconsistent", "headers_metadata_unavailable",
  ...PUBLIC_AUDIT_HEADERS_OBSERVATION_CAUSES_V2,
];
const PHASE_KEYS = [
  "phase", "checkpoints", "sources", "causes", "events", "dnsResolutions", "tlsConnections",
  "cookies", "webStorage", "thirdPartyRequests",
] as const;
const OPTIONAL_PHASE_KEYS = ["browserLoadComplete", "identifierTransmission"] as const;
const RESOURCE_TYPES = PUBLIC_AUDIT_CAPTURE_RESOURCE_TYPES_V2;
const TLS_PROTOCOLS = ["TLSv1", "TLSv1.1", "TLSv1.2", "TLSv1.3", "other"] as const;

/** Parses the exact, sanitized V2 capture facts envelope and reconstructs its allowlist. */
export function parsePublicAuditCaptureDeterministicFactsV2(input: unknown): PublicAuditCaptureDeterministicFactsV2 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, [
      "contractVersion", "analysisId", "runId", "requestId", "requestedHostname",
      "captureComplete", "captureCauseCode", "branches",
    ]) || input.contractVersion !== PUBLIC_AUDIT_CAPTURE_FACTS_VERSION_V2 ||
        !isUuid(input.analysisId) || !isUuid(input.runId) || !isUuid(input.requestId) ||
        input.analysisId === input.runId || input.analysisId === input.requestId || input.runId === input.requestId ||
        !isCanonicalHostname(input.requestedHostname) || typeof input.captureComplete !== "boolean" ||
        !isOneOf(CAPTURE_CAUSES, input.captureCauseCode) && input.captureCauseCode !== null ||
        (input.captureComplete ? input.captureCauseCode !== null : input.captureCauseCode === null) ||
        !Array.isArray(input.branches) || input.branches.length !== 2) invalid();

    const branches = [
      parseBranch(input.branches[0], "reject", input.requestedHostname),
      parseBranch(input.branches[1], "accept_withdraw", input.requestedHostname),
    ] as const;
    validateTimeline(branches);
    if (input.captureComplete && branches.some((branch) => branch.phases.some((phase) =>
      phase.checkpoints.some(({ status }) => status !== "complete") ||
      SOURCES.some((source) => phase.sources[source] !== "complete")))) invalid();

    return {
      contractVersion: PUBLIC_AUDIT_CAPTURE_FACTS_VERSION_V2,
      analysisId: input.analysisId,
      runId: input.runId,
      requestId: input.requestId,
      requestedHostname: input.requestedHostname,
      captureComplete: input.captureComplete,
      captureCauseCode: input.captureCauseCode as PublicAuditCaptureCaptureCauseV2 | null,
      branches: [branches[0], branches[1]],
    };
  } catch (error) {
    // El mensaje no cambia; el campo que rechazó la parte de navegador (si lo declara) viaja hasta el diagnóstico.
    const validationField = (error as { validationField?: unknown } | null)?.validationField;
    throw Object.assign(new Error("public_audit_capture_deterministic_facts_v2_invalid"),
      typeof validationField === "string" ? { validationField } : {});
  }
}

function parseBranch<B extends PublicAuditCaptureBranchV2>(
  input: unknown,
  expectedBranch: B,
  requestedHostname: string,
): PublicAuditCaptureBranchFactsV2<B> {
  if (!isRecord(input) || !hasExactKeys(input, ["branch", "phases"]) || input.branch !== expectedBranch ||
      !Array.isArray(input.phases) || input.phases.length !== BRANCH_PHASES[expectedBranch].length) invalid();
  const phases = input.phases.map((phase, index) =>
    parsePhase(phase, expectedBranch, BRANCH_PHASES[expectedBranch][index]!, requestedHostname));
  return { branch: expectedBranch, phases };
}

function parsePhase(
  input: unknown,
  branch: PublicAuditCaptureBranchV2,
  expectedPhase: PublicAuditCapturePhaseV2,
  requestedHostname: string,
): PublicAuditCapturePhaseFactsV2 {
  if (!isRecord(input) || !hasPhaseKeys(input)
    || input.phase !== expectedPhase || !Array.isArray(input.checkpoints) ||
      !Array.isArray(input.events) || !Array.isArray(input.dnsResolutions) || !Array.isArray(input.tlsConnections) ||
      input.events.length > MAX_SOURCE_FACTS_PER_BRANCH || input.dnsResolutions.length > MAX_SOURCE_FACTS_PER_BRANCH ||
      input.tlsConnections.length > MAX_SOURCE_FACTS_PER_BRANCH) invalid();

  const checkpoints = parseCheckpoints(input.checkpoints, branch, expectedPhase);
  const sources = parseSources(input.sources);
  const browserLoadComplete = parseBrowserLoadComplete(input);
  const causes = parseCauses(input.causes, sources, branch, expectedPhase);
  validateCheckpointSourceSummaries(checkpoints, sources, causes);
  const checkpointByName = new Map(checkpoints.map((checkpoint) => [checkpoint.checkpoint, checkpoint]));
  const events = input.events.map((event) => parseNetworkFact(event, branch, expectedPhase, checkpointByName));
  const dnsResolutions = input.dnsResolutions.map((dns) => parseDnsFact(dns, branch, checkpointByName));
  const tlsConnections = input.tlsConnections.map((tls) => parseTlsFact(tls, branch, expectedPhase, checkpointByName));
  if (sources.network === "complete" && events.some(({ outcome }) => outcome === "pending")) invalid();
  // Browser facts are measured only where the phase admits them (before_consent/initial, rejected/after_action).
  const factsCheckpoint = isPublicAuditBrowserFactPhaseV2(expectedPhase)
    ? PUBLIC_AUDIT_BROWSER_FACT_CHECKPOINT_BY_PHASE_V2[expectedPhase]
    : null;
  const browser = parsePublicAuditBrowserBeforeChoiceFactsV2({
    cookies: input.cookies,
    webStorage: input.webStorage,
    thirdPartyRequests: input.thirdPartyRequests,
  }, {
    phase: expectedPhase,
    requestedHostname,
    factsObservedAt: factsCheckpoint === null ? null : checkpointByName.get(factsCheckpoint)?.observedAt ?? null,
    networkComplete: sources.network === "complete",
    browserLoadComplete,
  });
  const identifierTransmission = Object.hasOwn(input, "identifierTransmission")
    ? parseIdentifierTransmissionFact(input.identifierTransmission, expectedPhase, checkpointByName)
    : undefined;
  return {
    phase: expectedPhase, checkpoints, sources, causes, browserLoadComplete, events, dnsResolutions, tlsConnections,
    cookies: browser.cookies, webStorage: browser.webStorage, thirdPartyRequests: browser.thirdPartyRequests,
    ...(identifierTransmission === undefined ? {} : { identifierTransmission }),
  };
}

/** Claves obligatorias de una fase; `browserLoadComplete` e `identifierTransmission` son opcionales y no admiten extras. */
function hasPhaseKeys(input: Record<string, unknown>): boolean {
  const allowed: readonly string[] = [...PHASE_KEYS, ...OPTIONAL_PHASE_KEYS];
  return PHASE_KEYS.every((key) => Object.hasOwn(input, key)) &&
    Reflect.ownKeys(input).every((key) => typeof key === "string" && allowed.includes(key));
}

/**
 * La medición sin cookies existe en `before_consent` (fechada en su checkpoint `initial`) y tras rechazar (fechada en
 * `after_action`). Cada fase fecha la medición en su propio checkpoint completo.
 */
function parseIdentifierTransmissionFact(
  input: unknown,
  phase: PublicAuditCapturePhaseV2,
  checkpointByName: ReadonlyMap<PublicAuditCaptureCheckpointV2, PublicAuditCaptureCheckpointFactV2>,
): PublicAuditCaptureIdentifierTransmissionFactV2 {
  const checkpointName = IDENTIFIER_MEASUREMENT_CHECKPOINT_BY_PHASE[phase];
  const checkpoint = checkpointName === undefined ? undefined : checkpointByName.get(checkpointName);
  if (checkpoint?.status !== "complete" || checkpoint.observedAt === null ||
      !isRecord(input) || !hasOnlyIdentifierTransmissionKeys(input) ||
      input.observedAt !== checkpoint.observedAt) invalid();
  const measurement = {
    status: input.status,
    providers: input.providers,
    ...(Object.hasOwn(input, "completedProofs") ? { completedProofs: input.completedProofs } : {}),
  };
  const { status, completedProofs, providers } = parsePublicAuditIdentifierTransmissionV1(measurement);
  return { observedAt: checkpoint.observedAt, status, completedProofs, providers };
}

/** `completedProofs` es opcional en bundles anteriores al campo; cualquier otra clave extra falla. */
function hasOnlyIdentifierTransmissionKeys(input: Record<string, unknown>): boolean {
  const allowed = ["observedAt", "status", "providers", "completedProofs"];
  return ["observedAt", "status", "providers"].every((key) => Object.hasOwn(input, key)) &&
    Reflect.ownKeys(input).every((key) => typeof key === "string" && allowed.includes(key));
}

/** Checkpoint que fecha la medición sin cookies de cada fase admitida. */
const IDENTIFIER_MEASUREMENT_CHECKPOINT_BY_PHASE: Partial<Record<PublicAuditCapturePhaseV2, PublicAuditCaptureCheckpointV2>> = {
  before_consent: "initial",
  rejected: "after_action",
};

/** Ausente en bundles anteriores al campo: se interpreta como carga completa (regla estricta). */
function parseBrowserLoadComplete(input: Record<string, unknown>): boolean {
  if (!("browserLoadComplete" in input)) return true;
  if (typeof input.browserLoadComplete !== "boolean") invalid();
  return input.browserLoadComplete;
}

/** `accept_withdraw` no se ejecuta en esta versión: solo sus fases accepted y after_withdrawal admiten la causa propia (CUB2 A). */
function isNotExecutedSlot(branch: PublicAuditCaptureBranchV2, phase: PublicAuditCapturePhaseV2): boolean {
  return branch === "accept_withdraw" && (phase === "accepted" || phase === "after_withdrawal");
}

function isNotExecutedCauseAllowed(branch: PublicAuditCaptureBranchV2, phase: PublicAuditCapturePhaseV2, cause: unknown): boolean {
  return cause === PUBLIC_AUDIT_ACCEPT_WITHDRAW_NOT_EXECUTED_CAUSE_V2 && isNotExecutedSlot(branch, phase);
}

function parseCheckpoints(
  input: unknown[],
  branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditCapturePhaseV2,
): PublicAuditCaptureCheckpointFactV2[] {
  const expected = PHASE_CHECKPOINTS[phase];
  if (input.length !== expected.length) invalid();
  return input.map((item, index) => {
    if (!isRecord(item) || !hasExactKeys(item, ["checkpoint", "status", "observedAt", "causeCode", "sourceCauses"]) ||
        item.checkpoint !== expected[index] || !isOneOf(["complete", "incomplete"] as const, item.status) ||
        item.observedAt !== null && !isCanonicalUtc(item.observedAt) ||
        !isOneOf(CAPTURE_CAUSES, item.causeCode) && item.causeCode !== null && !isNotExecutedCauseAllowed(branch, phase, item.causeCode) ||
        (item.status === "complete" ? item.observedAt === null || item.causeCode !== null : item.causeCode === null)) invalid();
    const sourceCauses = parseCheckpointSourceCauses(item.sourceCauses, branch, phase);
    return {
      checkpoint: item.checkpoint as PublicAuditCaptureCheckpointV2,
      status: item.status as PublicAuditCaptureCheckpointFactV2["status"],
      observedAt: item.observedAt as string | null,
      causeCode: item.causeCode as PublicAuditCaptureCheckpointFactV2["causeCode"],
      sourceCauses,
    };
  });
}

function parseCheckpointSourceCauses(
  input: unknown,
  branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditCapturePhaseV2,
): PublicAuditCaptureCheckpointFactV2["sourceCauses"] {
  if (!isRecord(input) || !hasExactKeys(input, SOURCES)) invalid();
  for (const source of SOURCES) {
    if (!isSourceCause(source, input[source]) && !isNotExecutedCauseAllowed(branch, phase, input[source])) invalid();
  }
  return {
    network: input.network as PublicAuditCaptureSourceCauseV2 | null,
    dns: input.dns as PublicAuditCaptureSourceCauseV2 | null,
    tls: input.tls as PublicAuditCaptureSourceCauseV2 | null,
    headers: input.headers as PublicAuditCaptureSourceCauseV2 | null,
  };
}

function validateCheckpointSourceSummaries(
  checkpoints: readonly PublicAuditCaptureCheckpointFactV2[],
  sources: PublicAuditCapturePhaseFactsV2["sources"],
  causes: PublicAuditCapturePhaseFactsV2["causes"],
): void {
  for (const source of SOURCES) {
    const checkpointCauses = checkpoints.map(({ sourceCauses }) => sourceCauses[source]);
    const allComplete = checkpointCauses.every((cause) => cause === null);
    const expectedCause = allComplete ? null : new Set(checkpointCauses.filter((cause) => cause !== null)).size === 1
      ? checkpointCauses.find((cause) => cause !== null)!
      : "capture_observation_incomplete";
    if (sources[source] !== (allComplete ? "complete" : "incomplete") || causes[source] !== expectedCause) invalid();
  }
}

function parseSources(input: unknown): PublicAuditCapturePhaseFactsV2["sources"] {
  if (!isRecord(input) || !hasExactKeys(input, SOURCES) || SOURCES.some((source) =>
    !isOneOf(["complete", "incomplete"] as const, input[source]))) invalid();
  return {
    network: input.network as "complete" | "incomplete",
    dns: input.dns as "complete" | "incomplete",
    tls: input.tls as "complete" | "incomplete",
    headers: input.headers as "complete" | "incomplete",
  };
}

function parseCauses(
  input: unknown,
  sources: PublicAuditCapturePhaseFactsV2["sources"],
  branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditCapturePhaseV2,
): PublicAuditCapturePhaseFactsV2["causes"] {
  if (!isRecord(input) || !hasExactKeys(input, SOURCES)) invalid();
  for (const source of SOURCES) {
    const cause = input[source];
    const allowed = isSourceCause(source, cause) || isNotExecutedCauseAllowed(branch, phase, cause);
    if (!allowed || (sources[source] === "complete" ? cause !== null : cause === null)) invalid();
  }
  return {
    network: input.network as PublicAuditCaptureSourceCauseV2 | null,
    dns: input.dns as PublicAuditCaptureSourceCauseV2 | null,
    tls: input.tls as PublicAuditCaptureSourceCauseV2 | null,
    headers: input.headers as PublicAuditCaptureSourceCauseV2 | null,
  };
}

function parseNetworkFact(
  input: unknown,
  branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditCapturePhaseV2,
  checkpoints: ReadonlyMap<PublicAuditCaptureCheckpointV2, PublicAuditCaptureCheckpointFactV2>,
): PublicAuditCaptureNetworkFactV2 {
  if (!isRecord(input) || !hasExactKeys(input, [
    "branch", "sequence", "documentSequence", "connectionSequence", "phaseAtStart", "checkpoint",
    "responsePhase", "hostname", "scheme", "method", "resourceType", "isMainDocument", "outcome", "statusCode",
    "redirect", "securityHeaders", "observedAt",
  ]) || input.branch !== branch || input.phaseAtStart !== phase ||
      !isIntegerInRange(input.sequence, 1, MAX_SOURCE_FACTS_PER_BRANCH) ||
      !isNullableIntegerInRange(input.documentSequence, 1, MAX_SOURCE_FACTS_PER_BRANCH) ||
      !isNullableIntegerInRange(input.connectionSequence, 1, MAX_SOURCE_FACTS_PER_BRANCH) ||
      !isOneOf(PUBLIC_AUDIT_CAPTURE_CHECKPOINTS_V2, input.checkpoint) ||
      !isOneOf(PUBLIC_AUDIT_CAPTURE_PHASES_V2, input.responsePhase) && input.responsePhase !== null ||
      !isResponsePhaseAllowed(branch, phase, input.responsePhase) ||
      !isCanonicalHostname(input.hostname) || !isOneOf(["http", "https"] as const, input.scheme) ||
      !isOneOf(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "OTHER"] as const, input.method) ||
      !isOneOf(RESOURCE_TYPES, input.resourceType) || typeof input.isMainDocument !== "boolean" ||
      !isOneOf(["completed", "failed", "blocked", "pending"] as const, input.outcome) ||
      !isNullableIntegerInRange(input.statusCode, 100, 599) || !isCanonicalUtc(input.observedAt)) invalid();
  const checkpoint = checkpoints.get(input.checkpoint as PublicAuditCaptureCheckpointV2);
  if (!checkpoint || checkpoint.observedAt === null || checkpoint.observedAt !== input.observedAt ||
      (input.isMainDocument ? input.documentSequence === null || input.resourceType !== "document" : input.documentSequence !== null)) invalid();
  if (input.scheme === "http" ? input.connectionSequence !== null : input.connectionSequence !== null && !isIntegerInRange(input.connectionSequence, 1, MAX_SOURCE_FACTS_PER_BRANCH)) invalid();
  if (input.responsePhase === null ? input.statusCode !== null || input.redirect !== null || input.securityHeaders !== null : input.statusCode === null) invalid();

  const redirect = parseRedirect(input.redirect, input.statusCode);
  const securityHeaders = parseSecurityHeaders(input.securityHeaders, input.isMainDocument, input.scheme, input.statusCode);
  return {
    branch,
    sequence: input.sequence as number,
    documentSequence: input.documentSequence as number | null,
    connectionSequence: input.connectionSequence as number | null,
    phaseAtStart: phase,
    checkpoint: input.checkpoint as PublicAuditCaptureCheckpointV2,
    responsePhase: input.responsePhase as PublicAuditCapturePhaseV2 | null,
    hostname: input.hostname as string,
    scheme: input.scheme as "http" | "https",
    method: input.method as PublicAuditCaptureNetworkFactV2["method"],
    resourceType: input.resourceType as PublicAuditCaptureNetworkFactV2["resourceType"],
    isMainDocument: input.isMainDocument,
    outcome: input.outcome as PublicAuditCaptureNetworkFactV2["outcome"],
    statusCode: input.statusCode as number | null,
    redirect,
    securityHeaders,
    observedAt: input.observedAt,
  };
}

function parseRedirect(input: unknown, statusCode: unknown): PublicAuditCaptureNetworkFactV2["redirect"] {
  if (input === null) return null;
  if (!isRecord(input) || !hasExactKeys(input, ["toHostname", "toScheme", "followed"]) ||
      !isCanonicalHostname(input.toHostname) || !isOneOf(["http", "https"] as const, input.toScheme) ||
      typeof input.followed !== "boolean" || ![301, 302, 303, 307, 308].includes(statusCode as number)) invalid();
  return {
    toHostname: input.toHostname as string,
    toScheme: input.toScheme as "http" | "https",
    followed: input.followed,
  };
}

function parseSecurityHeaders(
  input: unknown,
  isMainDocument: unknown,
  scheme: unknown,
  statusCode: unknown,
): PublicAuditCaptureNetworkFactV2["securityHeaders"] {
  if (input === null) return null;
  if (!isMainDocument || scheme !== "https" || statusCode === null || !isRecord(input)) invalid();
  // Los cuatro campos de presencia van juntos o no van (informes anteriores).
  const presenceKeys = PUBLIC_AUDIT_HEADER_PRESENCE_KEYS_V1.filter((key) => Object.hasOwn(input, key));
  if (presenceKeys.length !== 0 && (presenceKeys.length !== 4 || !isPublicAuditHeaderPresenceV1(input))) invalid();
  if (!hasExactKeys(input, ["hsts", "nosniff", "frameProtection", "referrerPolicy", "csp", ...presenceKeys]) ||
      ["hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"].some((key) => typeof input[key] !== "boolean")) invalid();
  return {
    hsts: input.hsts as boolean,
    nosniff: input.nosniff as boolean,
    frameProtection: input.frameProtection as boolean,
    referrerPolicy: input.referrerPolicy as boolean,
    csp: input.csp as boolean,
    ...pickPublicAuditHeaderPresenceV1(input),
  };
}

function parseDnsFact(
  input: unknown,
  branch: PublicAuditCaptureBranchV2,
  checkpoints: ReadonlyMap<PublicAuditCaptureCheckpointV2, PublicAuditCaptureCheckpointFactV2>,
): PublicAuditCaptureDnsFactV2 {
  if (!isRecord(input) || !hasExactKeys(input, [
    "branch", "sequence", "checkpoint", "hostname", "status", "aRecordCount", "aaaaRecordCount",
    "addressClass", "authorization", "observedAt",
  ]) || input.branch !== branch || !isIntegerInRange(input.sequence, 1, MAX_SOURCE_FACTS_PER_BRANCH) ||
      !isOneOf(PUBLIC_AUDIT_CAPTURE_CHECKPOINTS_V2, input.checkpoint) || !isCanonicalHostname(input.hostname) ||
      !isOneOf(["resolved", "resolution_failed"] as const, input.status) ||
      !isNullableIntegerInRange(input.aRecordCount, 0, 32) || !isNullableIntegerInRange(input.aaaaRecordCount, 0, 32) ||
      !isOneOf(["all_public", "contains_non_public", "unknown"] as const, input.addressClass) ||
      !isOneOf(["authorized", "blocked", "unknown"] as const, input.authorization) || !isCanonicalUtc(input.observedAt)) invalid();
  const checkpoint = checkpoints.get(input.checkpoint as PublicAuditCaptureCheckpointV2);
  if (!checkpoint || checkpoint.observedAt === null || checkpoint.observedAt !== input.observedAt) invalid();
  if (input.status === "resolved") {
    if (input.aRecordCount === null || input.aaaaRecordCount === null ||
        input.aRecordCount + input.aaaaRecordCount < 1 || input.authorization === "unknown") invalid();
  } else if (input.aRecordCount !== null || input.aaaaRecordCount !== null || input.addressClass !== "unknown" || input.authorization === "authorized") {
    invalid();
  }
  return {
    branch,
    sequence: input.sequence as number,
    checkpoint: input.checkpoint as PublicAuditCaptureCheckpointV2,
    hostname: input.hostname as string,
    status: input.status as PublicAuditCaptureDnsFactV2["status"],
    aRecordCount: input.aRecordCount as number | null,
    aaaaRecordCount: input.aaaaRecordCount as number | null,
    addressClass: input.addressClass as PublicAuditCaptureDnsFactV2["addressClass"],
    authorization: input.authorization as PublicAuditCaptureDnsFactV2["authorization"],
    observedAt: input.observedAt,
  };
}

function parseTlsFact(
  input: unknown,
  branch: PublicAuditCaptureBranchV2,
  phase: PublicAuditCapturePhaseV2,
  checkpoints: ReadonlyMap<PublicAuditCaptureCheckpointV2, PublicAuditCaptureCheckpointFactV2>,
): PublicAuditCaptureTlsFactV2 {
  const obsoleteFields = isRecord(input) ? presentObsoleteProtocolFieldsV1(input) : null;
  if (!isRecord(input) || obsoleteFields === null || !hasExactKeys(input, [
    "branch", "connectionSequence", "hostname", "observedPhase", "checkpoint", "protocol",
    "certificate", "hostnameMatch", "observedAt", ...obsoleteFields,
  ]) || input.branch !== branch || !isIntegerInRange(input.connectionSequence, 1, MAX_SOURCE_FACTS_PER_BRANCH) ||
      !isCanonicalHostname(input.hostname) || input.observedPhase !== phase ||
      !isOneOf(PUBLIC_AUDIT_CAPTURE_CHECKPOINTS_V2, input.checkpoint) ||
      !isOneOf(TLS_PROTOCOLS, input.protocol) && input.protocol !== null ||
      !isOneOf(["valid", "invalid", "expired", "self_signed", "unknown"] as const, input.certificate) ||
      !isOneOf(["match", "mismatch", "unknown"] as const, input.hostnameMatch) || !isCanonicalUtc(input.observedAt)) invalid();
  const checkpoint = checkpoints.get(input.checkpoint as PublicAuditCaptureCheckpointV2);
  if (!checkpoint || checkpoint.observedAt === null || checkpoint.observedAt !== input.observedAt) invalid();
  return {
    branch,
    connectionSequence: input.connectionSequence as number,
    hostname: input.hostname as string,
    observedPhase: phase,
    checkpoint: input.checkpoint as PublicAuditCaptureCheckpointV2,
    protocol: input.protocol as PublicAuditCaptureTlsFactV2["protocol"],
    certificate: input.certificate as PublicAuditCaptureTlsFactV2["certificate"],
    hostnameMatch: input.hostnameMatch as PublicAuditCaptureTlsFactV2["hostnameMatch"],
    ...(input.tls10Accepted !== undefined ? { tls10Accepted: input.tls10Accepted as boolean } : {}),
    ...(input.tls11Accepted !== undefined ? { tls11Accepted: input.tls11Accepted as boolean } : {}),
    observedAt: input.observedAt,
  };
}

/**
 * Checkpoint timestamps must not decrease inside each branch. The order between branches is not an invariant: the
 * `accept_withdraw` branch reuses the single baseline observation (`before_consent`/`initial`), which may precede the
 * `reject` branch's `after_action` checkpoint.
 */
function validateTimeline(branches: readonly PublicAuditCaptureBranchFactsV2[]): void {
  for (const branch of branches) {
    let previousTimestamp = Number.NEGATIVE_INFINITY;
    const eventSequences = new Map<string, Set<number>>();
    const dnsSequences = new Map<string, Set<number>>();
    const previousEventSequence = new Map<string, number>();
    const previousDnsSequence = new Map<string, number>();
    let eventCount = 0;
    let dnsCount = 0;
    const tlsPairs = new Map<string, Set<string>>();
    const previousTlsSequence = new Map<string, number>();
    const previousTlsHostname = new Map<string, string>();
    let tlsCount = 0;
    for (const phase of branch.phases) {
      for (const checkpoint of phase.checkpoints) {
        if (checkpoint.observedAt === null) continue;
        const timestamp = Date.parse(checkpoint.observedAt);
        if (timestamp < previousTimestamp) invalid();
        previousTimestamp = timestamp;
      }
      if (phase.events.length > MAX_SOURCE_FACTS_PER_BRANCH || phase.dnsResolutions.length > MAX_SOURCE_FACTS_PER_BRANCH ||
          phase.tlsConnections.length > MAX_SOURCE_FACTS_PER_BRANCH) invalid();
      eventCount += phase.events.length;
      dnsCount += phase.dnsResolutions.length;
      tlsCount += phase.tlsConnections.length;
      for (const event of phase.events) {
        const scope = `${phase.phase}\u0000${event.checkpoint}`;
        const sequences = eventSequences.get(scope) ?? new Set<number>();
        const previous = previousEventSequence.get(scope) ?? 0;
        if (sequences.has(event.sequence) || event.sequence <= previous) invalid();
        sequences.add(event.sequence);
        eventSequences.set(scope, sequences);
        previousEventSequence.set(scope, event.sequence);
      }
      for (const dns of phase.dnsResolutions) {
        const scope = `${phase.phase}\u0000${dns.checkpoint}`;
        const sequences = dnsSequences.get(scope) ?? new Set<number>();
        const previous = previousDnsSequence.get(scope) ?? 0;
        if (sequences.has(dns.sequence) || dns.sequence <= previous) invalid();
        sequences.add(dns.sequence);
        dnsSequences.set(scope, sequences);
        previousDnsSequence.set(scope, dns.sequence);
      }
      for (const tls of phase.tlsConnections) {
        const scope = `${phase.phase}\u0000${tls.checkpoint}`;
        const pair = `${tls.connectionSequence}\u0000${tls.hostname}`;
        const pairs = tlsPairs.get(scope) ?? new Set<string>();
        const priorSequence = previousTlsSequence.get(scope) ?? 0;
        const priorHostname = previousTlsHostname.get(scope) ?? "";
        if (pairs.has(pair) || tls.connectionSequence < priorSequence ||
            tls.connectionSequence === priorSequence && tls.hostname <= priorHostname) invalid();
        pairs.add(pair);
        tlsPairs.set(scope, pairs);
        previousTlsSequence.set(scope, tls.connectionSequence);
        previousTlsHostname.set(scope, tls.hostname);
      }
    }
    if (eventCount > MAX_SOURCE_FACTS_PER_BRANCH || dnsCount > MAX_SOURCE_FACTS_PER_BRANCH ||
        tlsCount > MAX_SOURCE_FACTS_PER_BRANCH) invalid();
  }
}

function isSourceCause(source: (typeof SOURCES)[number], cause: unknown): boolean {
  if (cause === null) return true;
  if (!isOneOf(SOURCE_CAUSES, cause)) return false;
  if (cause.startsWith("capture_")) return true;
  if (source === "dns") return cause.startsWith("dns_");
  if (source === "tls") return cause.startsWith("tls_");
  if (source === "network") return cause === "http_metadata_unavailable" || cause === "redirect_metadata_inconsistent";
  return source === "headers" && cause.startsWith("headers_");
}

function isResponsePhaseAllowed(
  branch: PublicAuditCaptureBranchV2,
  phaseAtStart: PublicAuditCapturePhaseV2,
  responsePhase: unknown,
): boolean {
  if (responsePhase === null) return true;
  if (!isOneOf(BRANCH_PHASES[branch], responsePhase)) return false;
  const phases = BRANCH_PHASES[branch];
  return phases.indexOf(responsePhase as PublicAuditCapturePhaseV2) >= phases.indexOf(phaseAtStart);
}

function isUuid(input: unknown): input is string {
  return typeof input === "string" && UUID.test(input) && input === input.toLowerCase();
}

function invalid(): never {
  throw new Error("public_audit_capture_deterministic_facts_v2_invalid");
}
