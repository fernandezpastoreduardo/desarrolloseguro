import {
  parsePublicAuditCaptureDeterministicFactsV2,
  type PublicAuditCaptureDeterministicFactsV2,
} from "@desarrolloseguro/core";
import {
  parsePublicAuditNavigationFactsV2,
  type PublicAuditNavigationFactsV2,
} from "./public-audit-navigation-facts-capture-v2.js";

export type PublicAuditCaptureBundleV2 = {
  contractVersion: 2;
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  deterministicFacts: PublicAuditCaptureDeterministicFactsV2;
  navigationFacts: PublicAuditNavigationFactsV2;
};

type Attribution = { branch: string; phase: string; checkpoint: string };

/** Validates the correlated, sanitized V2 outputs of one public capture session. */
export function createPublicAuditCaptureBundleV2(input: unknown): PublicAuditCaptureBundleV2 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, [
      "contractVersion", "analysisId", "runId", "requestId", "requestedHostname", "deterministicFacts", "navigationFacts",
    ]) || input.contractVersion !== 2 || typeof input.analysisId !== "string" ||
        typeof input.runId !== "string" || typeof input.requestId !== "string" ||
        typeof input.requestedHostname !== "string") invalid();

    const deterministicFacts = parsePublicAuditCaptureDeterministicFactsV2(input.deterministicFacts);
    const navigationFacts = parsePublicAuditNavigationFactsV2(input.navigationFacts);
    const identity = [input.analysisId, input.runId, input.requestId, input.requestedHostname];
    const deterministicIdentity = [deterministicFacts.analysisId, deterministicFacts.runId,
      deterministicFacts.requestId, deterministicFacts.requestedHostname];
    const navigationIdentity = [navigationFacts.analysisId, navigationFacts.runId,
      navigationFacts.requestId, navigationFacts.requestedHostname];
    if (!sameValues(identity, deterministicIdentity) || !sameValues(identity, navigationIdentity)) invalid();

    const expectedAttributions = deterministicFacts.branches.flatMap(({ branch, phases }) =>
      phases.flatMap(({ phase, checkpoints }) => checkpoints.map(({ checkpoint }) => ({ branch, phase, checkpoint }))));
    if (expectedAttributions.length !== 7 || navigationFacts.coverage.length !== expectedAttributions.length ||
        expectedAttributions.some((expected, index) => !sameAttribution(expected, navigationFacts.coverage[index]))) invalid();

    return {
      contractVersion: 2,
      analysisId: input.analysisId,
      runId: input.runId,
      requestId: input.requestId,
      requestedHostname: input.requestedHostname,
      deterministicFacts,
      navigationFacts,
    };
  } catch {
    throw new Error("public_audit_capture_bundle_v2_invalid");
  }
}

function sameValues(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function sameAttribution(left: Attribution, right: Attribution | undefined): boolean {
  return right !== undefined && left.branch === right.branch && left.phase === right.phase &&
    left.checkpoint === right.checkpoint;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function invalid(): never {
  throw new Error("public_audit_capture_bundle_v2_invalid");
}
