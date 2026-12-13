import {
  parsePublicAuditLunaAdvisoryV2,
  parsePublicAuditLunaInputV2,
  parsePublicAuditModelAdvisoriesV2,
  type PublicAuditModelAdvisoryV2,
} from "@desarrolloseguro/core";
import type { PublicAuditLunaInvestigationFlowResultV2 } from "./public-audit-luna-investigation-flow-v2.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const FLOW_KEYS = ["action", "initialAdvisory", "finalAdvisory", "followupStatus", "requestPending"];

/** Projects only a validated terminal candidate report to non-scoring report advisories. */
export function projectPublicAuditLunaModelAdvisoriesV2(
  flowInput: unknown,
  manifestInput: unknown,
  createId: () => string,
): PublicAuditModelAdvisoryV2[] {
  try {
    const manifest = parsePublicAuditLunaInputV2(manifestInput);
    const flow = parseFlowResult(flowInput, manifest);
    if (flow.action === "cancelled") return [];

    const candidateAdvisory = flow.finalAdvisory ??
      (flow.action === "no_request" ? flow.initialAdvisory : null);
    if (!candidateAdvisory || flow.requestPending) return [];

    const advisory = parsePublicAuditLunaAdvisoryV2(candidateAdvisory, manifest);
    if (advisory.terminal.kind !== "candidate_report") return [];

    const usedIds = new Set<string>();
    const projected = advisory.terminal.candidates.map((candidate) => {
      const advisoryRef = createId();
      if (typeof advisoryRef !== "string" || !UUID.test(advisoryRef) || usedIds.has(advisoryRef)) invalid();
      usedIds.add(advisoryRef);
      return {
        advisoryRef,
        category: candidate.category,
        summaryCode: candidate.summaryCode,
        evidenceRefs: [...candidate.evidenceRefs],
        sourceRefs: [...candidate.sourceRefs],
      };
    });
    return parsePublicAuditModelAdvisoriesV2(projected, {
      evidenceRefs: manifest.evidence.map(({ evidenceRef }) => evidenceRef),
      sourceRefs: manifest.sources.map(({ sourceRef }) => sourceRef),
    });
  } catch {
    throw new Error("public_audit_luna_model_advisories_projector_v2_invalid");
  }
}

function parseFlowResult(input: unknown, manifest: ReturnType<typeof parsePublicAuditLunaInputV2>): PublicAuditLunaInvestigationFlowResultV2 {
  if (!isRecord(input) || !hasExactKeys(input, FLOW_KEYS) ||
      !isOneOf(["no_request", "registered_source", "recheck", "cancelled"] as const, input.action) ||
      !isOneOf(["not_requested", "available", "unavailable", "cancelled"] as const, input.followupStatus) ||
      typeof input.requestPending !== "boolean" ||
      input.initialAdvisory !== null && !isRecord(input.initialAdvisory) ||
      input.finalAdvisory !== null && !isRecord(input.finalAdvisory)) invalid();
  const flow = input as unknown as PublicAuditLunaInvestigationFlowResultV2;
  const initial = flow.initialAdvisory === null ? null : parsePublicAuditLunaAdvisoryV2(flow.initialAdvisory, manifest);
  const final = flow.finalAdvisory === null ? null : parsePublicAuditLunaAdvisoryV2(flow.finalAdvisory, manifest);

  if (flow.action === "cancelled") {
    if (flow.followupStatus !== "cancelled" || final !== null || flow.requestPending) invalid();
  } else if (flow.action === "no_request") {
    if (flow.followupStatus !== "not_requested" || flow.requestPending || final !== null ||
        initial?.terminal.kind !== "candidate_report") invalid();
  } else {
    const expectedKind = flow.action === "registered_source" ? "request_registered_source" : "request_recheck";
    if (initial?.terminal.kind !== expectedKind || flow.followupStatus === "cancelled") invalid();
    if (flow.followupStatus === "available") {
      if (!final || flow.requestPending !== (final.terminal.kind !== "candidate_report")) invalid();
    } else if (final !== null || !flow.requestPending) invalid();
  }
  return flow;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function isOneOf<const Values extends readonly string[]>(values: Values, value: unknown): value is Values[number] {
  return typeof value === "string" && values.includes(value);
}

function invalid(): never {
  throw new Error("invalid_public_audit_luna_flow_result");
}
