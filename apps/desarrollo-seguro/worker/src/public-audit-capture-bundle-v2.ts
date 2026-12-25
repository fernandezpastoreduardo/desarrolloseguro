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
    return createPublicAuditCaptureBundleFromParsedFactsV2(
      { analysisId: input.analysisId, runId: input.runId, requestId: input.requestId,
        requestedHostname: input.requestedHostname },
      deterministicFacts,
      navigationFacts,
    );
  } catch (error) {
    // El mensaje no cambia; el campo que rechazó la parte de navegador (si lo declara) viaja para el diagnóstico cerrado.
    const validationField = (error as { validationField?: unknown } | null)?.validationField;
    throw Object.assign(new Error("public_audit_capture_bundle_v2_invalid"),
      typeof validationField === "string" ? { validationField } : {});
  }
}

/** Combines parser outputs without reparsing or copying their DTO arrays. */
export function createPublicAuditCaptureBundleFromParsedFactsV2(
  identity: Pick<PublicAuditCaptureBundleV2, "analysisId" | "runId" | "requestId" | "requestedHostname">,
  deterministicFacts: PublicAuditCaptureDeterministicFactsV2,
  navigationFacts: PublicAuditNavigationFactsV2,
): PublicAuditCaptureBundleV2 {
  if (identity.analysisId !== deterministicFacts.analysisId || identity.runId !== deterministicFacts.runId ||
      identity.requestId !== deterministicFacts.requestId || identity.requestedHostname !== deterministicFacts.requestedHostname ||
      identity.analysisId !== navigationFacts.analysisId || identity.runId !== navigationFacts.runId ||
      identity.requestId !== navigationFacts.requestId || identity.requestedHostname !== navigationFacts.requestedHostname) invalid();
  let attributionIndex = 0;
  for (const branch of deterministicFacts.branches) {
    for (const phase of branch.phases) {
      for (const checkpoint of phase.checkpoints) {
        if (!sameAttribution({ branch: branch.branch, phase: phase.phase, checkpoint: checkpoint.checkpoint },
          navigationFacts.coverage[attributionIndex])) invalid();
        attributionIndex += 1;
      }
    }
  }
  if (attributionIndex !== 7 || navigationFacts.coverage.length !== 7) invalid();
  const bundle: PublicAuditCaptureBundleV2 = {
    contractVersion: 2,
    analysisId: identity.analysisId,
    runId: identity.runId,
    requestId: identity.requestId,
    requestedHostname: identity.requestedHostname,
    deterministicFacts,
    navigationFacts,
  };
  freezeBundle(bundle);
  VALIDATED_BUNDLES_V2.set(bundle, bundle);
  return bundle;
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
      for (const checkpoint of phase.checkpoints) {
        Object.freeze(checkpoint.sourceCauses);
        Object.freeze(checkpoint);
      }
      Object.freeze(phase.checkpoints);
      for (const row of phase.events) {
        if (row.redirect) Object.freeze(row.redirect);
        if (row.securityHeaders) Object.freeze(row.securityHeaders);
        Object.freeze(row);
      }
      for (const row of phase.dnsResolutions) Object.freeze(row);
      for (const row of phase.tlsConnections) Object.freeze(row);
      for (const row of [...phase.cookies, ...phase.webStorage, ...phase.thirdPartyRequests]) {
        if (row.recognition) Object.freeze(row.recognition);
        Object.freeze(row);
      }
      Object.freeze(phase.events);
      Object.freeze(phase.dnsResolutions);
      Object.freeze(phase.tlsConnections);
      Object.freeze(phase.cookies);
      Object.freeze(phase.webStorage);
      Object.freeze(phase.thirdPartyRequests);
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
