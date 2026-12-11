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

const VALIDATED_BUNDLES_V2 = new WeakMap<object, PublicAuditCaptureBundleV2>();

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

    const bundle: PublicAuditCaptureBundleV2 = {
      contractVersion: 2,
      analysisId: input.analysisId,
      runId: input.runId,
      requestId: input.requestId,
      requestedHostname: input.requestedHostname,
      deterministicFacts,
      navigationFacts,
    };
    freezeBundle(bundle);
    VALIDATED_BUNDLES_V2.set(bundle, bundle);
    return bundle;
  } catch {
    throw new Error("public_audit_capture_bundle_v2_invalid");
  }
}

/** Returns the original already-parsed bundle; it never reparses or clones the DTO. */
export function requireValidatedPublicAuditCaptureBundleV2(input: unknown): PublicAuditCaptureBundleV2 {
  if (!isRecord(input)) invalid();
  const bundle = VALIDATED_BUNDLES_V2.get(input);
  if (!bundle) invalid();
  return bundle;
}

function freezeBundle(bundle: PublicAuditCaptureBundleV2): void {
  for (const branch of bundle.deterministicFacts.branches) {
    for (const phase of branch.phases) {
      for (const checkpoint of phase.checkpoints) Object.freeze(checkpoint);
      Object.freeze(phase.checkpoints);
      for (const row of phase.events) {
        if (row.redirect) Object.freeze(row.redirect);
        if (row.securityHeaders) Object.freeze(row.securityHeaders);
        Object.freeze(row);
      }
      for (const row of phase.dnsResolutions) Object.freeze(row);
      for (const row of phase.tlsConnections) Object.freeze(row);
      Object.freeze(phase.events);
      Object.freeze(phase.dnsResolutions);
      Object.freeze(phase.tlsConnections);
      Object.freeze(phase.sources);
      Object.freeze(phase.causes);
      Object.freeze(phase);
    }
    Object.freeze(branch.phases);
    Object.freeze(branch);
  }
  Object.freeze(bundle.deterministicFacts.branches);
  for (const row of bundle.navigationFacts.coverage) Object.freeze(row);
  for (const row of bundle.navigationFacts.events) Object.freeze(row);
  Object.freeze(bundle.navigationFacts.coverage);
  Object.freeze(bundle.navigationFacts.events);
  Object.freeze(bundle.deterministicFacts);
  Object.freeze(bundle.navigationFacts);
  Object.freeze(bundle);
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
