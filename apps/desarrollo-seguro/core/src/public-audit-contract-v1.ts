import { isCanonicalPublicAuditHostname } from "./hostname-policy.js";

export const PUBLIC_AUDIT_RUN_VERSION = "public-audit-run-v1" as const;

export const PUBLIC_AUDIT_PHASES_V1 = ["before_consent", "rejected", "accepted", "withdrawn"] as const;
export const PUBLIC_AUDIT_SEVERITIES_V1 = ["none", "low", "moderate", "grave", "critical"] as const;
export const PUBLIC_AUDIT_CERTAINTIES_V1 = ["insufficient", "possible", "probable", "confirmed"] as const;

const PHASES = PUBLIC_AUDIT_PHASES_V1;
const PHASE_STATES = ["observed", "unavailable", "blocked", "failed"] as const;
const RUN_STATES = ["complete", "incomplete", "failed"] as const;
const STAGES = [
  "target_resolution", "navigation", "capture", "consent",
  "deterministic_checks", "luna_analysis", "persistence",
] as const;
const STAGE_STATES = ["complete", "incomplete", "failed", "skipped"] as const;
const OUTCOMES = ["pass", "fail", "inconclusive", "not_observed"] as const;
const SEVERITIES = PUBLIC_AUDIT_SEVERITIES_V1;
const CERTAINTIES = PUBLIC_AUDIT_CERTAINTIES_V1;
const ESSENTIAL_STATES = ["complete", "incomplete", "failed"] as const;
const MAX_STAGES = 20;
const MAX_OBSERVATIONS = 2_000;
const MAX_UNOBSERVED_CONTROLS = 2_000;
const MAX_REFERENCES_PER_OBSERVATION = 64;
const MAX_REDIRECTS = 20;
const CONTROL_ID = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+){1,5}$/u;
const REASON_CODE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+){0,15}$/u;
const REFERENCE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export type PublicAuditPhaseV1 = (typeof PHASES)[number];
export type PublicAuditStageV1 = (typeof STAGES)[number];
export type PublicAuditRunV1 = {
  policyVersion: typeof PUBLIC_AUDIT_RUN_VERSION;
  runId: string;
  hostname: string;
  finalHostname: string;
  profileVersion: string;
  deterministicRulesVersion: string;
  lunaModelVersion: string | null;
  startedAt: string;
  completedAt: string;
  status: (typeof RUN_STATES)[number];
  redirectChain: Array<{
    fromHostname: string;
    toHostname: string;
    statusCode: number;
  }>;
  stages: Array<{
    stage: PublicAuditStageV1;
    state: (typeof STAGE_STATES)[number];
    causeCode?: string;
  }>;
  consentStates: Record<PublicAuditPhaseV1, (typeof PHASE_STATES)[number]>;
  sources: Array<{ sourceRef: string; version: string }>;
  observations: Array<{
    controlId: string;
    phase: PublicAuditPhaseV1;
    observedAt: string;
    outcome: (typeof OUTCOMES)[number];
    severity: (typeof SEVERITIES)[number];
    certainty: (typeof CERTAINTIES)[number];
    summaryCode: string;
    evidenceRefs: string[];
    sourceRefs: string[];
  }>;
  coverage: {
    observedControlIds: string[];
    unobserved: Array<{
      controlId: string;
      stage: PublicAuditStageV1;
      causeCode: string;
    }>;
    essentialObservationStatus: (typeof ESSENTIAL_STATES)[number];
  };
};

/** Parse a public audit envelope without retaining unknown or untrusted fields. */
export function parsePublicAuditRunV1(input: unknown): PublicAuditRunV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, [
      "policyVersion", "runId", "hostname", "finalHostname", "profileVersion",
      "deterministicRulesVersion", "lunaModelVersion", "startedAt", "completedAt",
      "status", "redirectChain", "stages", "consentStates", "sources", "observations", "coverage",
    ])) invalid();
    if (input.policyVersion !== PUBLIC_AUDIT_RUN_VERSION ||
        typeof input.runId !== "string" || !RUN_ID.test(input.runId) ||
        typeof input.hostname !== "string" || typeof input.finalHostname !== "string" ||
        !isCanonicalPublicAuditHostname(input.hostname) ||
        !isCanonicalPublicAuditHostname(input.finalHostname) ||
        !isVersion(input.profileVersion) || !isVersion(input.deterministicRulesVersion) ||
        input.lunaModelVersion !== null && !isVersion(input.lunaModelVersion) ||
        typeof input.startedAt !== "string" || !isIsoDate(input.startedAt) ||
        typeof input.completedAt !== "string" || !isIsoDate(input.completedAt) ||
        Date.parse(input.completedAt) < Date.parse(input.startedAt) ||
        !isOneOf(RUN_STATES, input.status)) invalid();

    const redirectChain = parseRedirectChain(input.redirectChain, input.hostname, input.finalHostname);
    const stages = parseStages(input.stages);
    const consentStates = parseConsentStates(input.consentStates);
    const sources = parseSources(input.sources);
    const observations = parseObservations(input.observations, input.startedAt, input.completedAt);
    const coverage = parseCoverage(input.coverage);
    const stageStates = new Map(stages.map(({ stage, state }) => [stage, state]));
    if (input.status === "complete" && !completeRunAllowed(input.lunaModelVersion, stageStates, coverage)) invalid();
    if (input.status === "failed" && !stages.some(({ state }) => state === "failed")) invalid();
    if (input.status === "incomplete" &&
        stages.every(({ state }) => state === "complete") &&
        coverage.essentialObservationStatus === "complete") invalid();
    const sourceRefs = new Set(sources.map(({ sourceRef }) => sourceRef));
    if (observations.some(({ controlId, sourceRefs: refs }) =>
      !coverage.observedControlIds.includes(controlId) || refs.some((ref) => !sourceRefs.has(ref)),
    )) invalid();

    return {
      policyVersion: PUBLIC_AUDIT_RUN_VERSION,
      runId: input.runId,
      hostname: input.hostname,
      finalHostname: input.finalHostname,
      profileVersion: input.profileVersion,
      deterministicRulesVersion: input.deterministicRulesVersion,
      lunaModelVersion: input.lunaModelVersion,
      startedAt: input.startedAt,
      completedAt: input.completedAt,
      status: input.status,
      redirectChain,
      stages,
      consentStates,
      sources,
      observations,
      coverage,
    };
  } catch {
    throw new Error("public_audit_run_invalid");
  }
}

function parseStages(input: unknown): PublicAuditRunV1["stages"] {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_STAGES) invalid();
  const stages = input.map((item) => {
    if (!isRecord(item) || !hasExactKeys(item, ["stage", "state"], ["causeCode"]) ||
        !isOneOf(STAGES, item.stage) || !isOneOf(STAGE_STATES, item.state)) invalid();
    const needsCause = item.state !== "complete";
    const causeCode = item.causeCode;
    if (needsCause !== (causeCode !== undefined) ||
        causeCode !== undefined && !isReasonCode(causeCode)) invalid();
    return {
      stage: item.stage as PublicAuditStageV1,
      state: item.state as (typeof STAGE_STATES)[number],
      ...(causeCode === undefined ? {} : { causeCode }),
    };
  });
  if (new Set(stages.map(({ stage }) => stage)).size !== stages.length) invalid();
  return stages;
}

function parseConsentStates(input: unknown): PublicAuditRunV1["consentStates"] {
  if (!isRecord(input) || !hasExactKeys(input, PHASES)) invalid();
  const result = {} as PublicAuditRunV1["consentStates"];
  for (const phase of PHASES) {
    const state = input[phase];
    if (!isOneOf(PHASE_STATES, state)) invalid();
    result[phase] = state;
  }
  return result;
}

function parseRedirectChain(
  input: unknown,
  hostname: string,
  finalHostname: string,
): PublicAuditRunV1["redirectChain"] {
  if (!Array.isArray(input) || input.length > MAX_REDIRECTS) invalid();
  const redirects = input.map((item) => {
    if (!isRecord(item) || !hasExactKeys(item, ["fromHostname", "toHostname", "statusCode"]) ||
        typeof item.fromHostname !== "string" || typeof item.toHostname !== "string" ||
        !isCanonicalPublicAuditHostname(item.fromHostname) ||
        !isCanonicalPublicAuditHostname(item.toHostname) ||
        typeof item.statusCode !== "number" || !Number.isInteger(item.statusCode) ||
        item.statusCode < 300 || item.statusCode > 399) invalid();
    return {
      fromHostname: item.fromHostname,
      toHostname: item.toHostname,
      statusCode: item.statusCode,
    };
  });
  if (redirects.length === 0 && hostname !== finalHostname ||
      redirects.length > 0 && redirects[0]?.fromHostname !== hostname ||
      redirects.length > 0 && redirects.at(-1)?.toHostname !== finalHostname ||
      redirects.some((redirect, index) => index > 0 && redirects[index - 1]?.toHostname !== redirect.fromHostname)) invalid();
  return redirects;
}

function parseSources(input: unknown): PublicAuditRunV1["sources"] {
  if (!Array.isArray(input) || input.length > MAX_OBSERVATIONS) invalid();
  const sources = input.map((item) => {
    if (!isRecord(item) || !hasExactKeys(item, ["sourceRef", "version"]) ||
        typeof item.sourceRef !== "string" || !REFERENCE_ID.test(item.sourceRef) ||
        !isVersion(item.version)) invalid();
    return { sourceRef: item.sourceRef, version: item.version };
  });
  if (new Set(sources.map(({ sourceRef }) => sourceRef)).size !== sources.length) invalid();
  return sources;
}

function parseObservations(
  input: unknown,
  startedAt: string,
  completedAt: string,
): PublicAuditRunV1["observations"] {
  if (!Array.isArray(input) || input.length > MAX_OBSERVATIONS) invalid();
  return input.map((item) => {
    if (!isRecord(item) || !hasExactKeys(item, [
      "controlId", "phase", "observedAt", "outcome", "severity", "certainty",
      "summaryCode", "evidenceRefs", "sourceRefs",
    ]) || typeof item.controlId !== "string" || !CONTROL_ID.test(item.controlId) ||
        !isOneOf(PHASES, item.phase) || typeof item.observedAt !== "string" ||
        !isIsoDate(item.observedAt) || Date.parse(item.observedAt) < Date.parse(startedAt) ||
        Date.parse(item.observedAt) > Date.parse(completedAt) ||
        !isOneOf(OUTCOMES, item.outcome) || !isOneOf(SEVERITIES, item.severity) ||
        !isOneOf(CERTAINTIES, item.certainty) || typeof item.summaryCode !== "string" ||
        !REASON_CODE.test(item.summaryCode)) invalid();
    const evidenceRefs = parseReferences(item.evidenceRefs);
    const sourceRefs = parseReferences(item.sourceRefs);
    if (item.outcome === "fail" && item.severity === "none" ||
        item.outcome !== "fail" && item.severity !== "none") invalid();
    return {
      controlId: item.controlId,
      phase: item.phase as PublicAuditPhaseV1,
      observedAt: item.observedAt,
      outcome: item.outcome as (typeof OUTCOMES)[number],
      severity: item.severity as (typeof SEVERITIES)[number],
      certainty: item.certainty as (typeof CERTAINTIES)[number],
      summaryCode: item.summaryCode,
      evidenceRefs,
      sourceRefs,
    };
  });
}

function parseCoverage(input: unknown): PublicAuditRunV1["coverage"] {
  if (!isRecord(input) || !hasExactKeys(input, [
    "observedControlIds", "unobserved", "essentialObservationStatus",
  ]) || !Array.isArray(input.observedControlIds) ||
      input.observedControlIds.length > MAX_OBSERVATIONS ||
      !input.observedControlIds.every(isControlId) ||
      new Set(input.observedControlIds).size !== input.observedControlIds.length ||
      !Array.isArray(input.unobserved) || input.unobserved.length > MAX_UNOBSERVED_CONTROLS ||
      !isOneOf(ESSENTIAL_STATES, input.essentialObservationStatus)) invalid();
  const unobserved = input.unobserved.map((item) => {
    if (!isRecord(item) || !hasExactKeys(item, ["controlId", "stage", "causeCode"]) ||
        !isControlId(item.controlId) || !isOneOf(STAGES, item.stage) ||
        !isReasonCode(item.causeCode)) invalid();
    return {
      controlId: item.controlId,
      stage: item.stage as PublicAuditStageV1,
      causeCode: item.causeCode,
    };
  });
  const allIds = [...input.observedControlIds, ...unobserved.map(({ controlId }) => controlId)];
  if (new Set(allIds).size !== allIds.length ||
      input.essentialObservationStatus !== "complete" && unobserved.length === 0) invalid();
  return {
    observedControlIds: [...input.observedControlIds],
    unobserved,
    essentialObservationStatus: input.essentialObservationStatus,
  } as PublicAuditRunV1["coverage"];
}

/**
 * `complete` exige la observación esencial completa. Luna es informativa (peso cero): sin modelo (`lunaModelVersion`
 * null) su etapa queda `skipped`; con modelo, debe estar `complete`. La captura de aceptación y retirada puede quedar
 * incompleta solo si la cobertura la declara. El resto de etapas deben estar completas.
 */
function completeRunAllowed(
  lunaModelVersion: string | null,
  stageStates: ReadonlyMap<string, string>,
  coverage: PublicAuditRunV1["coverage"],
): boolean {
  if (coverage.essentialObservationStatus !== "complete") return false;
  const declared = new Set(coverage.unobserved.map(({ stage }) => stage));
  return STAGES.every((stage) => {
    const state = stageStates.get(stage);
    if (stage === "luna_analysis") return lunaModelVersion === null ? state === "skipped" : state === "complete";
    if (stage === "capture") return state === "complete" || declared.has("capture");
    return state === "complete";
  });
}

function parseReferences(input: unknown): string[] {
  if (!Array.isArray(input) || input.length > MAX_REFERENCES_PER_OBSERVATION ||
      !input.every((value) => typeof value === "string" && REFERENCE_ID.test(value)) ||
      new Set(input).size !== input.length) invalid();
  return input;
}

function isControlId(value: unknown): value is string {
  return typeof value === "string" && CONTROL_ID.test(value);
}

function isReasonCode(value: unknown): value is string {
  return typeof value === "string" && value.length <= 64 && REASON_CODE.test(value);
}

function isVersion(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/u.test(value);
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(value)) return false;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return false;
  const normalized = new Date(timestamp).toISOString();
  return normalized === value || normalized.replace(".000Z", "Z") === value;
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function hasExactKeys(value: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean {
  const allowed = new Set([...required, ...optional]);
  return required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every((key) => allowed.has(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(): never {
  throw new Error("invalid");
}
