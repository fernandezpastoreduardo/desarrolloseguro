import { normalizePublicAuditHostname as normalizeHostname } from "./hostname-policy.js";
import { PUBLIC_AUDIT_PHASES_V1, type PublicAuditPhaseV1 } from "./public-audit-contract-v1.js";
import { parsePublicAuditFindingsV1, type PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import { PUBLIC_AUDIT_LIMITATION_CODES_V1 } from "./public-audit-diagnostics-v1.js";

export const PUBLIC_AUDIT_SCORE_VERSION = "public-audit-score-v1" as const;
export const PUBLIC_AUDIT_REPORT_VERSION = "public-audit-report-v1" as const;

const MAX_REDIRECTS = 20;
const MAX_ITEMS = 2_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const REASON_CODES = [
  "essential_observation_incomplete", "required_evidence_missing",
  "evidence_uncertain", "source_unavailable", "assessment_incomplete",
] as const;
const PHASE_STATES = ["observed", "unavailable", "blocked", "failed"] as const;
const RUN_STATES = ["complete", "incomplete", "failed"] as const;

export type PublicAuditScoreCapV1 = {
  findingId: string;
  severity: "grave" | "critical";
  maximum: 50 | 39;
};

export type PublicAuditScoreV1 =
  | {
    policyVersion: typeof PUBLIC_AUDIT_SCORE_VERSION;
    rubricVersion: string;
    state: "scored";
    value: number;
    reasonCodes: [];
    severityCaps: PublicAuditScoreCapV1[];
  }
  | {
    policyVersion: typeof PUBLIC_AUDIT_SCORE_VERSION;
    rubricVersion: string;
    state: "not_evaluable";
    value: null;
    reasonCodes: (typeof REASON_CODES)[number][];
    severityCaps: PublicAuditScoreCapV1[];
  };

export type PublicAuditReportV1 = {
  policyVersion: typeof PUBLIC_AUDIT_REPORT_VERSION;
  runId: string;
  hostname: string;
  finalHostname: string;
  completedAt: string;
  status: (typeof RUN_STATES)[number];
  redirectChain: Array<{ fromHostname: string; toHostname: string; statusCode: number }>;
  consentStates: Record<PublicAuditPhaseV1, (typeof PHASE_STATES)[number]>;
  coverage: { observedControlCount: number; unobservedControlCount: number; essentialObservationStatus: "complete" | "incomplete" | "failed" };
  score: PublicAuditScoreV1;
  findings: PublicAuditFindingV1[];
  sourceRefs: string[];
  publicEvidenceRefs: string[];
  limitationCodes: string[];
};

/** Enforce the public score's evidence gate and severity ceilings without inventing point weights. */
export function parsePublicAuditScoreV1(
  input: unknown,
  essentialObservationStatus: "complete" | "incomplete" | "failed",
  findings: readonly Pick<PublicAuditFindingV1, "findingId" | "severity" | "status">[],
): PublicAuditScoreV1 {
  try {
    if (!isRecord(input) || input.policyVersion !== PUBLIC_AUDIT_SCORE_VERSION ||
        typeof input.rubricVersion !== "string" || !isVersion(input.rubricVersion) ||
        !hasExactKeys(input, ["policyVersion", "rubricVersion", "state", "value", "reasonCodes", "severityCaps"])) invalid();
    const reasonCodes = parseReasonCodes(input.reasonCodes);
    const severityCaps = parseSeverityCaps(input.severityCaps, findings);
    if (input.state === "scored") {
      if (essentialObservationStatus !== "complete" || !Number.isInteger(input.value) ||
          (input.value as number) < 0 || (input.value as number) > 100 || reasonCodes.length !== 0 ||
          !hasExactSeverityCaps(severityCaps, findings) ||
          severityCaps.some(({ maximum }) => (input.value as number) > maximum)) invalid();
      return { policyVersion: PUBLIC_AUDIT_SCORE_VERSION, rubricVersion: input.rubricVersion, state: "scored", value: input.value as number, reasonCodes: [], severityCaps };
    }
    if (input.state !== "not_evaluable" || input.value !== null || reasonCodes.length === 0 ||
        essentialObservationStatus !== "complete" && !reasonCodes.includes("essential_observation_incomplete") ||
        !hasExactSeverityCaps(severityCaps, findings)) invalid();
    return { policyVersion: PUBLIC_AUDIT_SCORE_VERSION, rubricVersion: input.rubricVersion, state: "not_evaluable", value: null, reasonCodes, severityCaps };
  } catch {
    throw new Error("public_audit_score_invalid");
  }
}

/** Parse the safe, single-domain report projection and reject raw evidence fields. */
export function parsePublicAuditReportV1(input: unknown): PublicAuditReportV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, [
      "policyVersion", "runId", "hostname", "finalHostname", "completedAt", "status",
      "redirectChain", "consentStates", "coverage", "score", "findings", "sourceRefs",
      "publicEvidenceRefs", "limitationCodes",
    ]) || input.policyVersion !== PUBLIC_AUDIT_REPORT_VERSION ||
        typeof input.runId !== "string" || !UUID.test(input.runId) ||
        typeof input.hostname !== "string" || normalizeHostname(input.hostname) !== input.hostname ||
        typeof input.finalHostname !== "string" || normalizeHostname(input.finalHostname) !== input.finalHostname ||
        typeof input.completedAt !== "string" || !isCanonicalUtc(input.completedAt) ||
        !isOneOf(RUN_STATES, input.status)) invalid();
    const redirectChain = parseRedirectChain(input.redirectChain, input.hostname, input.finalHostname);
    const consentStates = parseConsentStates(input.consentStates);
    const coverage = parseCoverage(input.coverage);
    const sourceRefs = parseReferences(input.sourceRefs);
    const publicEvidenceRefs = parseUuids(input.publicEvidenceRefs);
    const findings = parsePublicAuditFindingsV1(input.findings, { sourceRefs, evidenceRefs: publicEvidenceRefs });
    const score = parsePublicAuditScoreV1(input.score, coverage.essentialObservationStatus, findings);
    const limitationCodes = parseLimitationCodes(input.limitationCodes);
    return {
      policyVersion: PUBLIC_AUDIT_REPORT_VERSION,
      runId: input.runId,
      hostname: input.hostname,
      finalHostname: input.finalHostname,
      completedAt: input.completedAt,
      status: input.status,
      redirectChain,
      consentStates,
      coverage,
      score,
      findings,
      sourceRefs,
      publicEvidenceRefs,
      limitationCodes,
    };
  } catch {
    throw new Error("public_audit_report_invalid");
  }
}

function parseSeverityCaps(
  input: unknown,
  findings: readonly Pick<PublicAuditFindingV1, "findingId" | "severity" | "status">[],
): PublicAuditScoreCapV1[] {
  if (!Array.isArray(input) || input.length > MAX_ITEMS) invalid();
  const caps = input.map((item) => {
    if (!isRecord(item) || !hasExactKeys(item, ["findingId", "severity", "maximum"]) ||
        typeof item.findingId !== "string" || !UUID.test(item.findingId) ||
        item.severity !== "grave" && item.severity !== "critical" ||
        item.maximum !== (item.severity === "critical" ? 39 : 50)) invalid();
    return { findingId: item.findingId, severity: item.severity, maximum: item.maximum } as PublicAuditScoreCapV1;
  });
  if (new Set(caps.map(({ findingId }) => findingId)).size !== caps.length ||
      caps.some((cap) => !findings.some((finding) => finding.findingId === cap.findingId &&
        finding.status === "accredited" && finding.severity === cap.severity))) invalid();
  return caps;
}

function hasExactSeverityCaps(
  caps: readonly PublicAuditScoreCapV1[],
  findings: readonly Pick<PublicAuditFindingV1, "findingId" | "severity" | "status">[],
): boolean {
  const required = findings.filter((finding) => finding.status === "accredited" &&
    (finding.severity === "grave" || finding.severity === "critical"));
  return caps.length === required.length && required.every((finding) =>
    caps.some((cap) => cap.findingId === finding.findingId && cap.severity === finding.severity));
}

function parseReasonCodes(input: unknown): (typeof REASON_CODES)[number][] {
  if (!Array.isArray(input) || input.length > REASON_CODES.length ||
      input.some((item) => !isOneOf(REASON_CODES, item)) || new Set(input).size !== input.length) invalid();
  return input as (typeof REASON_CODES)[number][];
}

function parseRedirectChain(input: unknown, hostname: string, finalHostname: string): PublicAuditReportV1["redirectChain"] {
  if (!Array.isArray(input) || input.length > MAX_REDIRECTS) invalid();
  const chain = input.map((item) => {
    if (!isRecord(item) || !hasExactKeys(item, ["fromHostname", "toHostname", "statusCode"]) ||
        typeof item.fromHostname !== "string" || normalizeHostname(item.fromHostname) !== item.fromHostname ||
        typeof item.toHostname !== "string" || normalizeHostname(item.toHostname) !== item.toHostname ||
        typeof item.statusCode !== "number" || !Number.isInteger(item.statusCode) || item.statusCode < 300 || item.statusCode > 399) invalid();
    return { fromHostname: item.fromHostname, toHostname: item.toHostname, statusCode: item.statusCode };
  });
  if (chain.length === 0 ? hostname !== finalHostname :
      chain[0]?.fromHostname !== hostname || chain.at(-1)?.toHostname !== finalHostname ||
      chain.some((item, index) => index > 0 && chain[index - 1]?.toHostname !== item.fromHostname)) invalid();
  return chain;
}

function parseConsentStates(input: unknown): PublicAuditReportV1["consentStates"] {
  if (!isRecord(input) || !hasExactKeys(input, PUBLIC_AUDIT_PHASES_V1) ||
      PUBLIC_AUDIT_PHASES_V1.some((phase) => !isOneOf(PHASE_STATES, input[phase]))) invalid();
  return {
    before_consent: input.before_consent as PublicAuditReportV1["consentStates"]["before_consent"],
    rejected: input.rejected as PublicAuditReportV1["consentStates"]["rejected"],
    accepted: input.accepted as PublicAuditReportV1["consentStates"]["accepted"],
    withdrawn: input.withdrawn as PublicAuditReportV1["consentStates"]["withdrawn"],
  };
}

function parseCoverage(input: unknown): PublicAuditReportV1["coverage"] {
  if (!isRecord(input) || !hasExactKeys(input, ["observedControlCount", "unobservedControlCount", "essentialObservationStatus"]) ||
      !isNonNegativeCount(input.observedControlCount) || !isNonNegativeCount(input.unobservedControlCount) ||
      !isOneOf(["complete", "incomplete", "failed"] as const, input.essentialObservationStatus)) invalid();
  return {
    observedControlCount: input.observedControlCount,
    unobservedControlCount: input.unobservedControlCount,
    essentialObservationStatus: input.essentialObservationStatus,
  };
}

function parseReferences(input: unknown): string[] {
  if (!Array.isArray(input) || input.length > MAX_ITEMS ||
      input.some((item) => typeof item !== "string" || !REFERENCE.test(item)) || new Set(input).size !== input.length) invalid();
  return input as string[];
}

function parseUuids(input: unknown): string[] {
  if (!Array.isArray(input) || input.length > MAX_ITEMS ||
      input.some((item) => typeof item !== "string" || !UUID.test(item)) || new Set(input).size !== input.length) invalid();
  return input as string[];
}

function parseLimitationCodes(input: unknown): string[] {
  if (!Array.isArray(input) || input.length > 100 ||
      input.some((item) => !isOneOf(PUBLIC_AUDIT_LIMITATION_CODES_V1, item)) || new Set(input).size !== input.length) invalid();
  return input as string[];
}

function isCanonicalUtc(value: string): boolean {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

function isNonNegativeCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_ITEMS;
}

function isVersion(value: string): boolean {
  return /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-v[1-9][0-9]*$/u.test(value);
}

function hasExactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).length === keys.length && keys.every((key) => Object.hasOwn(record, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function invalid(): never {
  throw new Error("invalid_public_audit_score_or_report");
}
