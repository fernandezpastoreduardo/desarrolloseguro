import {
  parsePublicAuditPublishedReportV1,
  type PublicAuditPublishedReportV1,
} from "./public-audit-published-report-v1.js";
import type {
  PublicAuditPublishedDataFlowV1,
  PublicAuditPublishedEvidenceV1,
} from "./public-audit-published-report-evidence-v1.js";
import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import { calculatePublicAuditRubricV1 } from "./public-audit-rubric-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import type { PublicAuditFactGroupV2 } from "./public-audit-fact-groups-v2.js";
import { parsePublicAuditFactGroupsV2 } from "./public-audit-fact-groups-v2.js";
import {
  parsePublicAuditScoreV2,
  type PublicAuditScoreV2,
} from "./public-audit-score-v2.js";
import type { PublicAuditSourceV1 } from "./public-audit-source-registry-v1.js";
import type { PublicAuditNavigationEventsV1 } from "./public-audit-navigation-events-v1.js";
import type { PublicAuditDeterministicMeasurementsV1 } from "./public-audit-deterministic-measurements-v1.js";

export const PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2 = "public-audit-published-report-v2" as const;
export const PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1 = "public-audit-fact-grouping-v1" as const;

export type PublicAuditPublishedReportV2 = Omit<
  PublicAuditPublishedReportV1,
  "policyVersion" | "finalHostname" | "score" | "factGroups"
> & {
  policyVersion: typeof PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2;
  finalHostname: string | null;
  finalScheme: "http" | "https" | null;
  causalGroupingVersion: typeof PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1;
  navigationEventsVersion: PublicAuditRunV2["navigationEventsVersion"];
  navigationEvents: PublicAuditNavigationEventsV1;
  deterministicMeasurements: PublicAuditDeterministicMeasurementsV1;
  factGroups: PublicAuditFactGroupV2[];
  score: PublicAuditScoreV2;
};

export type PublicAuditCausalGroupValidationContextV2 = {
  run: PublicAuditRunV2;
  findings: readonly PublicAuditFindingV1[];
  evidence: readonly PublicAuditPublishedEvidenceV1[];
  dataFlows: readonly PublicAuditPublishedDataFlowV1[];
  sources: readonly PublicAuditSourceV1[];
};

export type PublicAuditPublishedReportV2Context = {
  run: PublicAuditRunV2;
  causalRuleRefs: readonly string[];
  validateCausalGroup: (
    group: PublicAuditFactGroupV2,
    context: PublicAuditCausalGroupValidationContextV2,
  ) => boolean;
};

export type PublicAuditStoredReportV2Context = {
  run: PublicAuditRunV2;
  causalRuleRefs: readonly string[];
};

const MAX_REPORT_BYTES_ITEMS = 10_000;

/** Parses a V2 report only against its validated Run and registered causal validators. */
export function parsePublicAuditPublishedReportV2(
  input: unknown,
  context: PublicAuditPublishedReportV2Context,
): PublicAuditPublishedReportV2 {
  return parseReport(input, context, true);
}

/** Revalidates a persisted report without re-running checks that require ephemeral admission context. */
export function parsePublicAuditStoredReportV2(
  input: unknown,
  context: PublicAuditStoredReportV2Context,
): PublicAuditPublishedReportV2 {
  return parseReport(input, context, false);
}

function parseReport(
  input: unknown,
  context: PublicAuditPublishedReportV2Context | PublicAuditStoredReportV2Context,
  verifyCausality: boolean,
): PublicAuditPublishedReportV2 {
  try {
    validateContext(context, verifyCausality);
    if (!isPlainRecord(input)) invalid();
    const v2Keys = [
      "policyVersion", "reportId", "runId", "hostname", "finalHostname", "finalScheme",
      "profileVersion", "deterministicRulesVersion", "rubricVersion", "presentationCatalogVersion",
      "summaryCode", "status", "startedAt", "completedAt", "redirectChain", "timeline", "consentStates",
      "observations", "findings", "causalGroupingVersion", "factGroups", "score", "rubric", "sources",
      "evidence", "recipientObservationStatus", "dataFlows", "legalConsequences", "coverage", "diagnostics",
      "limitations", "navigationEventsVersion", "navigationEvents", "deterministicMeasurements",
    ];
    if (!hasExactKeys(input, v2Keys) || input.policyVersion !== PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2 ||
        input.causalGroupingVersion !== PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1) invalid();

    const run = context.run;
    if (input.runId !== run.runId || input.hostname !== run.hostname ||
        input.finalHostname !== run.finalHostname || input.finalScheme !== run.finalScheme ||
        input.profileVersion !== run.profileVersion || input.deterministicRulesVersion !== run.deterministicRulesVersion ||
        input.startedAt !== run.startedAt || input.completedAt !== run.completedAt || input.status !== run.status ||
        input.navigationEventsVersion !== run.navigationEventsVersion ||
        !sameJson(input.navigationEvents, run.navigationEvents) ||
        !sameJson(input.deterministicMeasurements, run.deterministicMeasurements) ||
        !sameJson(input.redirectChain, run.redirectChain) ||
        !sameStages(input.timeline, run.stages) || !sameJson(input.consentStates, run.consentStates) ||
        !sameCoverage(input.coverage, run.coverage) || !sameSources(input.sources, run.sources)) invalid();

    const v1Input = makeV1Projection(input, run);
    const parsedV1 = parsePublicAuditPublishedReportV1(v1Input);
    const factGroups = parsePublicAuditFactGroupsV2(input.factGroups, {
      findings: parsedV1.findings.map(({ findingId, status, classification, evidenceRefs }) => ({
        findingId, status, classification, evidenceRefs,
      })),
      evidenceRefs: parsedV1.evidence.map(({ evidenceRef }) => evidenceRef),
      causalRuleRefs: context.causalRuleRefs,
    });
    const validationContext: PublicAuditCausalGroupValidationContextV2 = {
      run,
      findings: parsedV1.findings,
      evidence: parsedV1.evidence,
      dataFlows: parsedV1.dataFlows,
      sources: parsedV1.sources,
    };
    for (const group of factGroups) {
      if (!verifyCausality) continue;
      let verified: boolean;
      try {
        verified = (context as PublicAuditPublishedReportV2Context).validateCausalGroup(group, validationContext);
      } catch {
        invalid();
      }
      if (!verified && group.findingIds.some((findingId) =>
        parsedV1.findings.some((finding) => finding.findingId === findingId && finding.status === "accredited"))) invalid();
    }

    const factGroupsV1 = factGroups.map((group) => {
      const { causalRuleRef, ...arithmeticGroup } = group;
      void causalRuleRef;
      return arithmeticGroup;
    });
    const rubric = calculatePublicAuditRubricV1({
      essentialObservationStatus: parsedV1.coverage.essentialObservationStatus,
      findings: parsedV1.findings,
      factGroups: factGroupsV1,
      evidenceRefs: parsedV1.evidence.map(({ evidenceRef }) => evidenceRef),
      sourceRefs: parsedV1.sources.map(({ sourceRef }) => sourceRef),
    });
    if (!sameJson(input.rubric, rubric)) invalid();
    const score = parsePublicAuditScoreV2(input.score, parsedV1.coverage.essentialObservationStatus, rubric.groups);
    if (score.rubricVersion !== rubric.rubricVersion || score.value !== rubric.score ||
        (score.state === "scored") !== (rubric.score !== null) ||
        score.state === "not_evaluable" && rubric.reasonCode !== "essential_observation_incomplete") invalid();

    return {
      ...parsedV1,
      policyVersion: PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2,
      finalHostname: run.finalHostname,
      finalScheme: run.finalScheme,
      causalGroupingVersion: PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1,
      navigationEventsVersion: run.navigationEventsVersion,
      navigationEvents: run.navigationEvents,
      deterministicMeasurements: run.deterministicMeasurements,
      factGroups: factGroups,
      score,
    };
  } catch {
    throw new Error("public_audit_published_report_v2_invalid");
  }
}

function makeV1Projection(input: Record<string, unknown>, run: PublicAuditRunV2): Record<string, unknown> {
  const finalHostname = run.finalHostname ?? run.hostname;
  if (run.finalHostname === null && Array.isArray(input.redirectChain) && input.redirectChain.length !== 0) invalid();
  const factGroups = parseStructuralGroupsForProjection(input.factGroups);
  const findings = parseFindingProjection(input.findings);
  const v1Score = {
    policyVersion: "public-audit-score-v1",
    rubricVersion: input.rubricVersion,
    state: isPlainRecord(input.score) ? input.score.state : null,
    value: isPlainRecord(input.score) ? input.score.value : null,
    reasonCodes: isPlainRecord(input.score) ? input.score.reasonCodes : null,
    severityCaps: findings.filter((finding) => finding.status === "accredited" &&
      (finding.severity === "grave" || finding.severity === "critical"))
      .map((finding) => ({
        findingId: finding.findingId,
        severity: finding.severity,
        maximum: finding.severity === "critical" ? 39 : 50,
      })),
  };
  const result: Record<string, unknown> = {};
  const sharedKeys = [
    "reportId", "runId", "hostname", "profileVersion", "deterministicRulesVersion", "rubricVersion",
    "presentationCatalogVersion", "summaryCode", "status", "startedAt", "completedAt", "redirectChain",
    "timeline", "consentStates", "observations", "findings", "rubric", "sources", "evidence",
    "recipientObservationStatus", "dataFlows", "legalConsequences", "coverage", "diagnostics", "limitations",
  ];
  for (const key of sharedKeys) result[key] = input[key];
  result.policyVersion = "public-audit-published-report-v1";
  result.finalHostname = finalHostname;
  result.redirectChain = run.finalHostname === null ? [] : input.redirectChain;
  result.factGroups = factGroups;
  result.findings = findings;
  result.score = v1Score;
  return result;
}

function parseStructuralGroupsForProjection(input: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(input) || input.length > 2_000) invalid();
  return input.map((item) => {
    if (!isPlainRecord(item)) invalid();
    const projected: Record<string, unknown> = {};
    for (const key of ["factGroupRef", "findingIds", "evidenceRefs", "scaleBasis", "verifiedOrganizations"]) {
      if (Object.hasOwn(item, key)) projected[key] = item[key];
    }
    return projected;
  });
}

function parseFindingProjection(input: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(input) || input.length > MAX_REPORT_BYTES_ITEMS) invalid();
  return input.map((item) => {
    if (!isPlainRecord(item)) invalid();
    return { ...item };
  });
}

function sameStages(reportTimeline: unknown, runStages: PublicAuditRunV2["stages"]): boolean {
  if (!Array.isArray(reportTimeline) || reportTimeline.length !== runStages.length) return false;
  return reportTimeline.every((entry, index) => {
    if (!isPlainRecord(entry)) return false;
    const stage = runStages[index];
    return stage !== undefined && entry.stage === stage.stage && entry.state === stage.state &&
      (entry.causeCode ?? undefined) === (stage.causeCode ?? undefined);
  });
}

function sameCoverage(reportCoverage: unknown, runCoverage: PublicAuditRunV2["coverage"]): boolean {
  return isPlainRecord(reportCoverage) &&
    reportCoverage.essentialObservationStatus === runCoverage.essentialObservationStatus &&
    sameJson(reportCoverage.unobserved, runCoverage.unobserved);
}

function sameSources(reportSources: unknown, runSources: PublicAuditRunV2["sources"]): boolean {
  if (!Array.isArray(reportSources) || reportSources.length !== runSources.length) return false;
  const refs = new Map<string, string>();
  for (const source of reportSources) {
    if (!isPlainRecord(source) || typeof source.sourceRef !== "string" || typeof source.version !== "string" ||
        refs.has(source.sourceRef)) return false;
    refs.set(source.sourceRef, source.version);
  }
  return runSources.every(({ sourceRef, version }) => refs.get(sourceRef) === version);
}

function validateContext(
  context: PublicAuditPublishedReportV2Context | PublicAuditStoredReportV2Context,
  verifyCausality: boolean,
): void {
  if (!isPlainRecord(context) || !isPlainRecord(context.run) || context.run.policyVersion !== "public-audit-run-v2" ||
      !Array.isArray(context.causalRuleRefs) || context.causalRuleRefs.length > 256 ||
      context.causalRuleRefs.some((ref) => typeof ref !== "string") ||
      verifyCausality && typeof (context as PublicAuditPublishedReportV2Context).validateCausalGroup !== "function" ||
      !verifyCausality && Object.hasOwn(context, "validateCausalGroup")) invalid();
  const refs = context.causalRuleRefs as readonly string[];
  if (new Set(refs).size !== refs.length || refs.some((ref) => !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(ref))) invalid();
}

function sameJson(left: unknown, right: unknown): boolean {
  return canonicalJson(left) === canonicalJson(right);
}

function canonicalJson(input: unknown): string {
  if (Array.isArray(input)) return `[${input.map(canonicalJson).join(",")}]`;
  if (isPlainRecord(input)) {
    const keys = Object.keys(input).sort(compareCanonicalKeys);
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(input[key])}`).join(",")}}`;
  }
  return JSON.stringify(input);
}

function compareCanonicalKeys(left: string, right: string): number {
  const localeOrder = left.localeCompare(right, "en-US", {
    usage: "sort",
    sensitivity: "variant",
    caseFirst: "false",
    numeric: false,
  });
  if (localeOrder !== 0) return localeOrder;
  return left < right ? -1 : left > right ? 1 : 0;
}

function hasExactKeys(input: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Reflect.ownKeys(input);
  return actual.length === keys.length && actual.every((key) => typeof key === "string" && keys.includes(key));
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}

function invalid(): never {
  throw new Error("invalid_public_audit_published_report_v2");
}
