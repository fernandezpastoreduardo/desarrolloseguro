import { normalizePublicAuditHostname as normalizeHostname } from "./hostname-policy.js";
import { PUBLIC_AUDIT_PHASES_V1, type PublicAuditPhaseV1, type PublicAuditStageV1 } from "./public-audit-contract-v1.js";
import { parsePublicAuditFindingsV1, type PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import { parsePublicAuditScoreV1, type PublicAuditScoreV1 } from "./public-audit-score-v1.js";
import { calculatePublicAuditRubricV1, type PublicAuditFactGroupV1, type PublicAuditRubricResultV1 } from "./public-audit-rubric-v1.js";
import { parsePublicAuditSourceRegistryV1, type PublicAuditSourceV1 } from "./public-audit-source-registry-v1.js";
import { PUBLIC_AUDIT_LIMITATION_CODES_V1, parsePublicAuditDiagnosticsV1, type PublicAuditDiagnosticsV1 } from "./public-audit-diagnostics-v1.js";
import { parsePublicAuditPublishedEvidenceV1, type PublicAuditPublishedDataFlowV1, type PublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import { parsePublicAuditPublishedLegalConsequencesV1, type PublicAuditPublishedLegalConsequenceV1 } from "./public-audit-published-report-legal-v1.js";
import { PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1, PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1 } from "./public-audit-published-copy-v1.js";

export const PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V1 = "public-audit-published-report-v1" as const;
export const PUBLIC_AUDIT_PUBLISHED_STAGES_V1 = [
  "target_resolution", "navigation", "capture", "consent", "deterministic_checks", "luna_analysis", "persistence",
] as const satisfies readonly PublicAuditStageV1[];

const MAX_ITEMS = 10_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const CONTROL_ID = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+){1,5}$/u;
const REASON_CODE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+){0,15}$/u;
const PHASE_STATES = ["observed", "unavailable", "blocked", "failed"] as const;
const RUN_STATES = ["complete", "incomplete"] as const;
const STAGE_STATES = ["complete", "incomplete", "failed", "skipped"] as const;
const OBSERVATION_STATES = ["observed", "unknown", "failed"] as const;
const OUTCOMES = ["pass", "fail", "inconclusive", "not_observed"] as const;

export type PublicAuditPublishedTimelineEntryV1 = {
  stage: PublicAuditStageV1;
  state: (typeof STAGE_STATES)[number];
  causeCode?: string;
  startedAt?: string;
  completedAt?: string;
};

export type PublicAuditPublishedObservationV1 = {
  controlId: string;
  phase: PublicAuditPhaseV1;
  observedAt: string;
  status: (typeof OBSERVATION_STATES)[number];
  outcome: (typeof OUTCOMES)[number];
  causeCode: string | null;
  evidenceRefs: string[];
};

export type PublicAuditPublishedReportV1 = {
  policyVersion: typeof PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V1;
  reportId: string;
  runId: string;
  hostname: string;
  finalHostname: string;
  profileVersion: string;
  deterministicRulesVersion: string;
  rubricVersion: string;
  presentationCatalogVersion: typeof PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1;
  summaryCode: (typeof PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1)[number];
  status: (typeof RUN_STATES)[number];
  startedAt: string;
  completedAt: string;
  redirectChain: Array<{ fromHostname: string; toHostname: string; statusCode: number }>;
  timeline: PublicAuditPublishedTimelineEntryV1[];
  consentStates: Record<PublicAuditPhaseV1, (typeof PHASE_STATES)[number]>;
  observations: PublicAuditPublishedObservationV1[];
  findings: PublicAuditFindingV1[];
  factGroups: PublicAuditFactGroupV1[];
  score: PublicAuditScoreV1;
  rubric: PublicAuditRubricResultV1;
  sources: PublicAuditSourceV1[];
  evidence: PublicAuditPublishedEvidenceV1[];
  recipientObservationStatus: "observed" | "none_observed" | "unknown";
  dataFlows: PublicAuditPublishedDataFlowV1[];
  legalConsequences: PublicAuditPublishedLegalConsequenceV1[];
  coverage: {
    observedControlCount: number;
    unobserved: Array<{ controlId: string; stage: PublicAuditStageV1; causeCode: string }>;
    essentialObservationStatus: "complete" | "incomplete" | "failed";
  };
  diagnostics: PublicAuditDiagnosticsV1;
  limitations: (typeof PUBLIC_AUDIT_LIMITATION_CODES_V1)[number][];
};

/**
 * `legalConsequencesOmitted`: el informe V2 no trae `legalConsequences` (AMT2). Solo lo usa el parser V2, que pasa
 * una lista vacía; por defecto el V1 exige la consecuencia de cada hallazgo legal acreditado, como antes.
 */
export type PublicAuditPublishedReportV1ParseOptions = { legalConsequencesOmitted?: boolean };

/** Reconstructs the allowlisted public projection; unknown input fields never survive parsing. */
export function parsePublicAuditPublishedReportV1(
  input: unknown,
  options: PublicAuditPublishedReportV1ParseOptions = {},
): PublicAuditPublishedReportV1 {
  try {
    if (!isRecord(input)) invalid();
    exact(input, [
      "policyVersion", "reportId", "runId", "hostname", "finalHostname", "profileVersion",
      "deterministicRulesVersion", "rubricVersion", "presentationCatalogVersion", "summaryCode", "status", "startedAt", "completedAt",
      "redirectChain", "timeline", "consentStates", "observations", "findings", "factGroups", "score", "rubric", "sources",
      "evidence", "recipientObservationStatus", "dataFlows", "legalConsequences", "coverage", "diagnostics", "limitations",
    ]);
    const header = parseHeader(input);
    const redirectChain = parseRedirectChain(input.redirectChain, header.hostname, header.finalHostname);
    const timeline = parseTimeline(input.timeline, header.startedAt, header.completedAt);
    const consentStates = parseConsentStates(input.consentStates);
    const diagnostics = parsePublicAuditDiagnosticsV1(input.diagnostics);
    const coverage = parseCoverage(input.coverage);
    const sources = parseSources(input.sources);
    const sourceRefs = sources.map(({ sourceRef }) => sourceRef);
    const evidence = parsePublicAuditPublishedEvidenceV1({
      evidence: input.evidence, dataFlows: input.dataFlows,
      recipientObservationStatus: input.recipientObservationStatus, sourceRefs,
    });
    const evidenceRefs = new Set(evidence.evidence.map(({ evidenceRef }) => evidenceRef));
    const observations = parseObservations(input.observations, header.startedAt, header.completedAt, evidenceRefs);
    const findings = parsePublicAuditFindingsV1(input.findings, {
      evidenceRefs: [...evidenceRefs], sourceRefs,
    });
    const factGroups = parseFactGroups(input.factGroups, evidenceRefs);
    const score = parsePublicAuditScoreV1(input.score, coverage.essentialObservationStatus, findings);
    const rubric = calculatePublicAuditRubricV1({
      essentialObservationStatus: coverage.essentialObservationStatus,
      findings, factGroups, evidenceRefs: [...evidenceRefs], sourceRefs,
    });
    if (!sameJson(input.rubric, rubric) || header.rubricVersion !== rubric.rubricVersion || score.rubricVersion !== rubric.rubricVersion ||
        score.value !== rubric.score ||
        (score.state === "scored") !== (rubric.score !== null) ||
        (score.state === "not_evaluable" && rubric.reasonCode !== "essential_observation_incomplete")) invalid();
    const legalConsequences = options.legalConsequencesOmitted === true
      ? omittedLegalConsequences(input.legalConsequences)
      : parsePublicAuditPublishedLegalConsequencesV1(input.legalConsequences, findings, sources);
    const limitations = parseLimitations(input.limitations);
    validateComposition({
      status: header.status, summaryCode: header.summaryCode, timeline, consentStates,
      observations, findings, score, rubric, coverage, diagnostics, legalConsequences,
      recipientObservationStatus: evidence.recipientObservationStatus,
    });
    return {
      policyVersion: PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V1,
      ...header, redirectChain, timeline, consentStates, observations, findings, factGroups, score, rubric, sources,
      ...evidence, legalConsequences, coverage, diagnostics, limitations,
    };
  } catch {
    throw new Error("public_audit_published_report_invalid");
  }
}

function omittedLegalConsequences(input: unknown): PublicAuditPublishedLegalConsequenceV1[] {
  if (!Array.isArray(input) || input.length !== 0) invalid();
  return [];
}

type Header = Pick<PublicAuditPublishedReportV1,
  "reportId" | "runId" | "hostname" | "finalHostname" | "profileVersion" |
  "deterministicRulesVersion" | "rubricVersion" | "presentationCatalogVersion" | "summaryCode" |
  "status" | "startedAt" | "completedAt">;

function parseHeader(input: Record<string, unknown>): Header {
  if (input.policyVersion !== PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V1 ||
      typeof input.reportId !== "string" || !UUID.test(input.reportId) ||
      typeof input.runId !== "string" || !UUID.test(input.runId) ||
      !isCanonicalHostname(input.hostname) || !isCanonicalHostname(input.finalHostname) ||
      !isVersion(input.profileVersion) || !isVersion(input.deterministicRulesVersion) || !isVersion(input.rubricVersion) ||
      input.presentationCatalogVersion !== PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1 ||
      !isOneOf(PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1, input.summaryCode) || !isOneOf(RUN_STATES, input.status) ||
      !isCanonicalUtc(input.startedAt) || !isCanonicalUtc(input.completedAt) ||
      Date.parse(input.completedAt as string) < Date.parse(input.startedAt as string)) invalid();
  return {
    reportId: input.reportId as string,
    runId: input.runId as string,
    hostname: input.hostname as string,
    finalHostname: input.finalHostname as string,
    profileVersion: input.profileVersion as string,
    deterministicRulesVersion: input.deterministicRulesVersion as string,
    rubricVersion: input.rubricVersion as string,
    presentationCatalogVersion: input.presentationCatalogVersion as Header["presentationCatalogVersion"],
    summaryCode: input.summaryCode as Header["summaryCode"],
    status: input.status as Header["status"],
    startedAt: input.startedAt as string,
    completedAt: input.completedAt as string,
  };
}

function parseRedirectChain(input: unknown, hostname: string, finalHostname: string): PublicAuditPublishedReportV1["redirectChain"] {
  if (!Array.isArray(input) || input.length > 20) invalid();
  const chain = input.map((item) => {
    if (!isRecord(item)) invalid();
    exact(item, ["fromHostname", "toHostname", "statusCode"]);
    if (!isCanonicalHostname(item.fromHostname) || !isCanonicalHostname(item.toHostname) ||
        typeof item.statusCode !== "number" || !Number.isInteger(item.statusCode) || item.statusCode < 300 || item.statusCode > 399) invalid();
    return { fromHostname: item.fromHostname, toHostname: item.toHostname, statusCode: item.statusCode };
  });
  if (chain.length === 0 ? hostname !== finalHostname :
      chain[0]?.fromHostname !== hostname || chain.at(-1)?.toHostname !== finalHostname ||
      chain.some((item, index) => index > 0 && chain[index - 1]?.toHostname !== item.fromHostname)) invalid();
  return chain;
}

function parseTimeline(input: unknown, startedAt: string, completedAt: string): PublicAuditPublishedTimelineEntryV1[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > PUBLIC_AUDIT_PUBLISHED_STAGES_V1.length) invalid();
  const timeline = input.map((item) => {
    if (!isRecord(item)) invalid();
    exactOptional(item, ["stage", "state"], ["causeCode", "startedAt", "completedAt"]);
    if (!isOneOf(PUBLIC_AUDIT_PUBLISHED_STAGES_V1, item.stage) || !isOneOf(STAGE_STATES, item.state)) invalid();
    const causeRequired = item.state !== "complete";
    if (causeRequired !== (typeof item.causeCode === "string" && REASON_CODE.test(item.causeCode))) invalid();
    for (const key of ["startedAt", "completedAt"] as const) {
      if (item[key] !== undefined && (!isCanonicalUtc(item[key]) ||
          Date.parse(item[key] as string) < Date.parse(startedAt) || Date.parse(item[key] as string) > Date.parse(completedAt))) invalid();
    }
    if (item.startedAt !== undefined && item.completedAt !== undefined &&
        Date.parse(item.completedAt as string) < Date.parse(item.startedAt as string)) invalid();
    return {
      stage: item.stage as PublicAuditStageV1,
      state: item.state as PublicAuditPublishedTimelineEntryV1["state"],
      ...(item.causeCode === undefined ? {} : { causeCode: item.causeCode as string }),
      ...(item.startedAt === undefined ? {} : { startedAt: item.startedAt as string }),
      ...(item.completedAt === undefined ? {} : { completedAt: item.completedAt as string }),
    };
  });
  if (new Set(timeline.map(({ stage }) => stage)).size !== timeline.length ||
      timeline.some((item, index) => PUBLIC_AUDIT_PUBLISHED_STAGES_V1.indexOf(item.stage) !== index)) invalid();
  return timeline;
}

function parseConsentStates(input: unknown): PublicAuditPublishedReportV1["consentStates"] {
  if (!isRecord(input)) invalid();
  exact(input, [...PUBLIC_AUDIT_PHASES_V1]);
  if (PUBLIC_AUDIT_PHASES_V1.some((phase) => !isOneOf(PHASE_STATES, input[phase]))) invalid();
  return {
    before_consent: input.before_consent as PublicAuditPublishedReportV1["consentStates"]["before_consent"],
    rejected: input.rejected as PublicAuditPublishedReportV1["consentStates"]["rejected"],
    accepted: input.accepted as PublicAuditPublishedReportV1["consentStates"]["accepted"],
    withdrawn: input.withdrawn as PublicAuditPublishedReportV1["consentStates"]["withdrawn"],
  };
}

function parseObservations(input: unknown, startedAt: string, completedAt: string, evidenceRefs: ReadonlySet<string>): PublicAuditPublishedObservationV1[] {
  if (!Array.isArray(input) || input.length > MAX_ITEMS) invalid();
  const result = input.map((item) => {
    if (!isRecord(item)) invalid();
    exact(item, ["controlId", "phase", "observedAt", "status", "outcome", "causeCode", "evidenceRefs"]);
    if (typeof item.controlId !== "string" || !CONTROL_ID.test(item.controlId) ||
        !isOneOf(PUBLIC_AUDIT_PHASES_V1, item.phase) || !isCanonicalUtc(item.observedAt) ||
        Date.parse(item.observedAt as string) < Date.parse(startedAt) || Date.parse(item.observedAt as string) > Date.parse(completedAt) ||
        !isOneOf(OBSERVATION_STATES, item.status) || !isOneOf(OUTCOMES, item.outcome) ||
        item.causeCode !== null && (typeof item.causeCode !== "string" || !REASON_CODE.test(item.causeCode))) invalid();
    const refs = parseReferences(item.evidenceRefs, evidenceRefs);
    const causeRequired = item.status !== "observed";
    if (causeRequired !== (item.causeCode !== null) || item.status === "observed" && refs.length === 0 ||
        item.status === "observed" && item.outcome === "not_observed" ||
        item.status !== "observed" && item.outcome !== "not_observed" && item.outcome !== "inconclusive") invalid();
    return {
      controlId: item.controlId,
      phase: item.phase as PublicAuditPhaseV1,
      observedAt: item.observedAt as string,
      status: item.status as PublicAuditPublishedObservationV1["status"],
      outcome: item.outcome as PublicAuditPublishedObservationV1["outcome"],
      causeCode: item.causeCode as string | null,
      evidenceRefs: refs,
    };
  });
  if (new Set(result.map(({ phase, controlId }) => phase + ":" + controlId)).size !== result.length) invalid();
  return result;
}

function parseCoverage(input: unknown): PublicAuditPublishedReportV1["coverage"] {
  if (!isRecord(input)) invalid();
  exact(input, ["observedControlCount", "unobserved", "essentialObservationStatus"]);
  if (!isCount(input.observedControlCount) || !Array.isArray(input.unobserved) || input.unobserved.length > MAX_ITEMS ||
      !isOneOf(["complete", "incomplete", "failed"] as const, input.essentialObservationStatus)) invalid();
  const unobserved = input.unobserved.map((item) => {
    if (!isRecord(item)) invalid();
    exact(item, ["controlId", "stage", "causeCode"]);
    if (typeof item.controlId !== "string" || !CONTROL_ID.test(item.controlId) ||
        !isOneOf(PUBLIC_AUDIT_PUBLISHED_STAGES_V1, item.stage) ||
        typeof item.causeCode !== "string" || !REASON_CODE.test(item.causeCode)) invalid();
    return { controlId: item.controlId, stage: item.stage as PublicAuditStageV1, causeCode: item.causeCode };
  });
  if (new Set(unobserved.map(({ controlId }) => controlId)).size !== unobserved.length) invalid();
  return {
    observedControlCount: input.observedControlCount,
    unobserved,
    essentialObservationStatus: input.essentialObservationStatus as PublicAuditPublishedReportV1["coverage"]["essentialObservationStatus"],
  };
}

function parseSources(input: unknown): PublicAuditSourceV1[] {
  if (!Array.isArray(input) || input.length > MAX_ITEMS) invalid();
  if (input.length === 0) return [];
  return [...parsePublicAuditSourceRegistryV1({
    policyVersion: "public-audit-source-registry-v1",
    sources: input,
  }).sources];
}

function parseLimitations(input: unknown): PublicAuditPublishedReportV1["limitations"] {
  if (!Array.isArray(input) || input.length > PUBLIC_AUDIT_LIMITATION_CODES_V1.length ||
      input.some((code) => !isOneOf(PUBLIC_AUDIT_LIMITATION_CODES_V1, code)) || new Set(input).size !== input.length) invalid();
  return input as PublicAuditPublishedReportV1["limitations"];
}

function parseFactGroups(input: unknown, evidenceRefs: ReadonlySet<string>): PublicAuditFactGroupV1[] {
  if (!Array.isArray(input) || input.length > 2_000) invalid();
  return input.map((item) => {
    if (!isRecord(item) || Object.keys(item).length !== 3 ||
        !Object.hasOwn(item, "factGroupRef") || !Object.hasOwn(item, "findingIds") || !Object.hasOwn(item, "evidenceRefs") ||
        typeof item.factGroupRef !== "string" || !Array.isArray(item.findingIds) || !Array.isArray(item.evidenceRefs) ||
        item.evidenceRefs.length === 0 || item.evidenceRefs.some((ref) => typeof ref !== "string" || !evidenceRefs.has(ref))) invalid();
    return {
      factGroupRef: item.factGroupRef,
      findingIds: item.findingIds as string[],
      evidenceRefs: item.evidenceRefs as string[],
    };
  });
}

function validateComposition(input: {
  status: PublicAuditPublishedReportV1["status"];
  summaryCode: PublicAuditPublishedReportV1["summaryCode"];
  timeline: readonly PublicAuditPublishedTimelineEntryV1[];
  consentStates: PublicAuditPublishedReportV1["consentStates"];
  observations: readonly PublicAuditPublishedObservationV1[];
  findings: readonly PublicAuditFindingV1[];
  score: PublicAuditScoreV1;
  coverage: PublicAuditPublishedReportV1["coverage"];
  diagnostics: PublicAuditDiagnosticsV1;
  rubric: PublicAuditRubricResultV1;
  legalConsequences: readonly PublicAuditPublishedLegalConsequenceV1[];
  recipientObservationStatus: PublicAuditPublishedReportV1["recipientObservationStatus"];
}): void {
  if (input.coverage.observedControlCount !== input.observations.filter(({ status }) => status === "observed").length) invalid();
  const diagnosticKeys = new Set(input.diagnostics.diagnostics.map(({ stage, code }) => stage + ":" + code));
  if (input.timeline.some(({ stage, causeCode }) => causeCode !== undefined && !diagnosticKeys.has(stage + ":" + causeCode))) invalid();
  for (const missing of input.coverage.unobserved) {
    if (!input.timeline.some(({ stage, state }) => stage === missing.stage && state !== "complete") ||
        !input.diagnostics.diagnostics.some(({ stage, code, controlId }) => stage === missing.stage && code === missing.causeCode && controlId === missing.controlId)) invalid();
  }
  // Mismo criterio que el run: Luna informativa (omitida) y captura incompleta declarada en la cobertura son admisibles.
  const declaredStages = new Set(input.coverage.unobserved.map(({ stage }) => stage));
  if (input.status === "complete" && (input.timeline.length !== PUBLIC_AUDIT_PUBLISHED_STAGES_V1.length ||
      input.timeline.some(({ stage, state }) => state !== "complete" &&
        !(stage === "luna_analysis" && state === "skipped") && !(stage === "capture" && declaredStages.has("capture"))) ||
      input.coverage.essentialObservationStatus !== "complete")) invalid();
  if (input.status === "incomplete" && input.timeline.every(({ state }) => state === "complete") &&
      input.coverage.essentialObservationStatus === "complete" && input.coverage.unobserved.length === 0) invalid();
  if (input.score.state === "scored" && input.coverage.essentialObservationStatus !== "complete") invalid();
  const hasAccreditedFindings = input.findings.some(({ status }) => status === "accredited");
  const hasConfirmedLegalViolation = input.findings.some(({ classification, status, certainty }) => classification === "legal" && status === "accredited" && certainty === "confirmed");
  if (input.summaryCode === "audit_complete" && (input.status !== "complete" || hasAccreditedFindings) ||
      input.summaryCode === "audit_incomplete" && input.status !== "incomplete" ||
      input.summaryCode === "audit_failed" ||
      input.summaryCode === "audit_incomplete" && hasAccreditedFindings ||
      input.summaryCode === "accredited_findings" && (!hasAccreditedFindings || hasConfirmedLegalViolation) ||
      input.summaryCode !== "confirmed_legal_violation" &&
        hasConfirmedLegalViolation ||
      input.summaryCode === "confirmed_legal_violation" &&
        !hasConfirmedLegalViolation) invalid();
  if (input.legalConsequences.some(({ findingId }) =>
    !input.findings.some(({ findingId: id, classification, status }) => id === findingId && classification === "legal" && status === "accredited"))) invalid();
  if (input.recipientObservationStatus === "none_observed" &&
      (input.timeline.some(({ stage, state }) => (stage === "capture" || stage === "consent") && state !== "complete") ||
       Object.values(input.consentStates).some((state) => state !== "observed"))) invalid();
}

function sameJson(left: unknown, right: unknown): boolean {
  return canonicalJson(left) === canonicalJson(right);
}

function canonicalJson(input: unknown): string {
  if (Array.isArray(input)) return `[${input.map(canonicalJson).join(",")}]`;
  if (isRecord(input)) {
    const keys = Object.keys(input).sort((left, right) => left.localeCompare(right, "en"));
    const entries = keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(input[key])}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(input);
}

function parseReferences(input: unknown, available: ReadonlySet<string>): string[] {
  if (!Array.isArray(input) || input.length > MAX_ITEMS ||
      input.some((item) => typeof item !== "string" || !available.has(item)) || new Set(input).size !== input.length) invalid();
  return input as string[];
}

function isCanonicalHostname(input: unknown): input is string {
  if (typeof input !== "string") return false;
  try {
    return normalizeHostname(input) === input;
  } catch {
    // El módulo canónico lanza ante entradas no válidas (p. ej. «%»): no son canónicas.
    return false;
  }
}

function isCanonicalUtc(input: unknown): input is string {
  if (typeof input !== "string") return false;
  const timestamp = Date.parse(input);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === input;
}

function isCount(input: unknown): input is number {
  return typeof input === "number" && Number.isSafeInteger(input) && input >= 0 && input <= MAX_ITEMS;
}

function isVersion(input: unknown): input is string {
  return typeof input === "string" && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-v[1-9][0-9]*$/u.test(input);
}

function exact(value: Record<string, unknown>, required: string[]): void {
  if (Object.keys(value).length !== required.length || !required.every((key) => Object.hasOwn(value, key))) invalid();
}

function exactOptional(value: Record<string, unknown>, required: string[], optional: string[]): void {
  const accepted = new Set([...required, ...optional]);
  if (!required.every((key) => Object.hasOwn(value, key)) || Object.keys(value).some((key) => !accepted.has(key))) invalid();
}

function isOneOf<const T extends readonly string[]>(values: T, input: unknown): input is T[number] {
  return typeof input === "string" && values.includes(input);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(): never {
  throw new Error("invalid_public_audit_published_report");
}
