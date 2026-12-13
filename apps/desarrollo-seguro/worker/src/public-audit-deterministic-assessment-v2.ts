import {
  createPublicAuditCausalValidationV1,
  evaluateRequestedUrlFinalHttp404V1,
  normalizeHostname,
  parseScanTargetUrl,
  parsePublicAuditFactGroupsV2,
  parsePublicAuditFindingsV1,
  type PublicAuditFactGroupV2,
  type PublicAuditCausalValidationV1,
} from "@desarrolloseguro/core";
import type {
  PublicAuditProcessorV2AssessmentResult,
  PublicAuditProcessorV2Dependencies,
} from "./public-audit-processor-v2.js";
import type { PublicAuditRunLunaAnalysisResultV2 } from "./public-audit-run-luna-analysis-v2.js";

const INPUT_KEYS = ["claim", "ids", "runComposition", "luna", "admission", "signal", "reserveBytes"];
const CLAIM_KEYS = ["jobId", "analysisId", "hostname", "profileVersion", "targetUrl", "leaseToken"];
const ID_KEYS = ["analysisId", "runId", "requestId", "reportId", "findingId"];
const GROUP_RULE = "requested_url_unavailable_404_v1";

export type PublicAuditDeterministicAssessmentV2Input = Parameters<
  NonNullable<PublicAuditProcessorV2Dependencies["assessment"]>["execute"]
>[0];

/** Supplies only the existing evidence-bound requested-URL 404 finding to Processor V2. */
export function createPublicAuditDeterministicAssessmentV2(
  trustedCausalValidation: PublicAuditCausalValidationV1 = createPublicAuditCausalValidationV1(),
): { execute(input: PublicAuditDeterministicAssessmentV2Input): Promise<PublicAuditProcessorV2AssessmentResult> } {
  const causalValidation = trustedCausalValidation;
  return {
    async execute(input) {
      try {
        validateInput(input);
        const { runComposition, ids, admission } = input;
        const rawFinding = evaluateRequestedUrlFinalHttp404V1(runComposition.run, {
          ...admission.requestedUrl404Context,
          findingId: ids.findingId,
        });
        const evidenceRefs = runComposition.evidence.map(({ evidenceRef }) => evidenceRef);
        const findings = parsePublicAuditFindingsV1(rawFinding === null ? [] : [rawFinding], {
          evidenceRefs,
          sourceRefs: [],
        });
        const rawGroups: PublicAuditFactGroupV2[] = findings.length === 0 ? [] : [{
          factGroupRef: "requested-url-404",
          causalRuleRef: GROUP_RULE,
          findingIds: [ids.findingId],
          evidenceRefs: findings[0]!.evidenceRefs,
        }];
        const factGroups = parsePublicAuditFactGroupsV2(rawGroups, {
          findings: findings.map(({ findingId, status, classification, evidenceRefs: refs }) => ({
            findingId, status, classification, evidenceRefs: refs,
          })),
          evidenceRefs,
          causalRuleRefs: causalValidation.causalRuleRefs,
        });
        if (factGroups.some((group) => !causalValidation.validateCausalGroup(group, {
          run: runComposition.run,
          findings,
          evidence: runComposition.evidence,
          dataFlows: [],
          sources: [],
          requestedUrl404Context: admission.requestedUrl404Context,
        }))) invalid();

        return {
          finalRunInput: {},
          reportInput: {
            findings,
            factGroups,
            sources: [],
            legalConsequences: [],
            diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics: [], limitations: [] },
            limitations: [],
            summaryCode: runComposition.run.status === "incomplete" ||
              runComposition.run.coverage.essentialObservationStatus !== "complete"
              ? "audit_incomplete"
              : findings.length > 0 ? "accredited_findings" : "audit_complete",
          },
        };
      } catch {
        throw new Error("public_audit_deterministic_assessment_v2_invalid");
      }
    },
  };
}

function validateInput(input: unknown): asserts input is PublicAuditDeterministicAssessmentV2Input {
  if (!isRecord(input) || !exactKeys(input, INPUT_KEYS) || !isRecord(input.claim) ||
      !exactKeys(input.claim, CLAIM_KEYS) || input.claim.jobId !== input.claim.analysisId ||
      !isUuidV4(input.claim.jobId) || !isUuidV4(input.claim.leaseToken) ||
      input.claim.profileVersion !== "public-audit-v1" || typeof input.claim.hostname !== "string" ||
      typeof input.claim.targetUrl !== "string" || !isCanonicalTarget(input.claim.hostname, input.claim.targetUrl) ||
      !isRecord(input.ids) || !exactKeys(input.ids, ID_KEYS) ||
      !ID_KEYS.every((key) => isUuidV4((input.ids as Record<string, unknown>)[key])) || input.ids.analysisId !== input.claim.analysisId ||
      new Set([input.claim.analysisId, ...Object.values(input.ids as Record<string, unknown>)]).size !== ID_KEYS.length || !isRecord(input.runComposition) ||
      !exactKeys(input.runComposition, ["run", "captureFacts", "evidence", "recipientObservationStatus", "dataFlows"]) ||
      !isRecord(input.runComposition.run) || input.runComposition.run.policyVersion !== "public-audit-run-v2" ||
      input.runComposition.run.runId !== input.ids.runId || input.runComposition.run.hostname !== input.claim.hostname ||
      input.runComposition.run.profileVersion !== input.claim.profileVersion ||
      !["complete", "incomplete"].includes(String(input.runComposition.run.status)) ||
      !isRecord(input.runComposition.run.coverage) ||
      !["complete", "incomplete", "failed"].includes(String(input.runComposition.run.coverage.essentialObservationStatus)) ||
      (input.runComposition.run.coverage.essentialObservationStatus !== "complete" &&
        input.runComposition.run.status === "complete") ||
      !isRecord(input.runComposition.run.deterministicMeasurements) ||
      input.runComposition.run.deterministicMeasurements.policyVersion !== "public-audit-deterministic-measurements-v1" ||
      input.runComposition.run.deterministicMeasurements.requestId !== input.ids.requestId ||
      !Array.isArray(input.runComposition.evidence) ||
      input.runComposition.recipientObservationStatus !== "unknown" ||
      !Array.isArray(input.runComposition.dataFlows) || input.runComposition.dataFlows.length !== 0 ||
      !validateLuna(input.luna) || !isRecord(input.admission) || !exactKeys(input.admission, ["requestedUrl404Context"]) ||
      !isRecord(input.admission.requestedUrl404Context) ||
      !exactKeys(input.admission.requestedUrl404Context, ["requestId", "targetUrl", "openedTargetUrls"]) ||
      input.admission.requestedUrl404Context.requestId !== input.ids.requestId ||
      input.admission.requestedUrl404Context.targetUrl !== input.claim.targetUrl ||
      !isRecord(input.admission.requestedUrl404Context.openedTargetUrls) ||
      !exactKeys(input.admission.requestedUrl404Context.openedTargetUrls, ["reject", "accept_withdraw"]) ||
      input.admission.requestedUrl404Context.openedTargetUrls.reject !== input.claim.targetUrl ||
      input.admission.requestedUrl404Context.openedTargetUrls.accept_withdraw !== input.claim.targetUrl ||
      !isAbortSignal(input.signal) || input.signal.aborted || typeof input.reserveBytes !== "function") invalid();
}

function validateLuna(input: unknown): input is PublicAuditRunLunaAnalysisResultV2 {
  return isRecord(input) && exactKeys(input, ["status", "manifest", "investigation", "modelAdvisories"]) &&
    input.status === "completed" && Array.isArray(input.modelAdvisories);
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    typeof (value as AbortSignal).aborted === "boolean" &&
    typeof (value as AbortSignal).addEventListener === "function" &&
    typeof (value as AbortSignal).removeEventListener === "function";
}

function isCanonicalTarget(hostname: string, targetUrl: string): boolean {
  try {
    return normalizeHostname(hostname) === hostname && parseScanTargetUrl(targetUrl).hostname === hostname;
  } catch { return false; }
}

function isUuidV4(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Reflect.ownKeys(value);
  return actual.length === keys.length && actual.every((key) => typeof key === "string" && keys.includes(key));
}

function invalid(): never {
  throw new Error("public_audit_deterministic_assessment_v2_invalid");
}
