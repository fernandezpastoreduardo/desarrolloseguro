import { isDeepStrictEqual } from "node:util";
import {
  parsePublicAuditNavigationEventsV1,
  parsePublicAuditRunV2,
  type PublicAuditRunV2,
} from "@desarrolloseguro/core";
import {
  requireValidatedPublicAuditCaptureBundleV2,
  type PublicAuditCaptureBundleV2,
} from "./public-audit-capture-bundle-v2.js";
import { projectPublicAuditNavigationFactsToEventsV1 } from "./public-audit-navigation-facts-projector-v2.js";

export type PublicAuditRunAssemblerV2Input = {
  bundle: PublicAuditCaptureBundleV2;
  navigationEvents: PublicAuditRunV2["navigationEvents"];
  deterministicMeasurements: PublicAuditRunV2["deterministicMeasurements"];
  runId: string;
  hostname: string;
  startedAt: string;
  completedAt: string;
  status: PublicAuditRunV2["status"];
  profileVersion: string;
  deterministicRulesVersion: string;
  lunaModelVersion: string | null;
  stages: PublicAuditRunV2["stages"];
  consentStates: PublicAuditRunV2["consentStates"];
  sources: PublicAuditRunV2["sources"];
  observations: PublicAuditRunV2["observations"];
  coverage: PublicAuditRunV2["coverage"];
};

const BASELINES = ["reject", "accept_withdraw"] as const;
const NAVIGATION_CAUSE_MISSING = "baseline_response_missing";
const NAVIGATION_CAUSE_UNRESOLVED = "baseline_destination_unresolved";
const NAVIGATION_CAUSE_DIVERGED = "baseline_destination_diverged";
const INPUT_KEYS = [
  "bundle", "navigationEvents", "deterministicMeasurements", "runId", "hostname", "startedAt", "completedAt",
  "status", "profileVersion", "deterministicRulesVersion", "lunaModelVersion", "stages", "consentStates",
  "sources", "observations", "coverage",
];

/** Assembles a strict RunV2 from validated, sanitized capture projections and explicit metadata. */
export function assemblePublicAuditRunV2(input: PublicAuditRunAssemblerV2Input): PublicAuditRunV2 {
  try {
    if (!isPlainRecord(input) || !hasExactKeys(input, INPUT_KEYS)) invalid();
    const bundle = requireValidatedPublicAuditCaptureBundleV2(input.bundle);
    assertIdentity(input, bundle);
    const navigationEvents = correlateNavigationEvents(input, bundle);

    const destination = commonBaselineDestination(navigationEvents);
    const run = {
      policyVersion: "public-audit-run-v2",
      runId: input.runId,
      hostname: input.hostname,
      finalHostname: destination?.hostname ?? null,
      finalScheme: destination?.scheme ?? null,
      profileVersion: input.profileVersion,
      deterministicRulesVersion: input.deterministicRulesVersion,
      lunaModelVersion: input.lunaModelVersion,
      startedAt: input.startedAt,
      completedAt: input.completedAt,
      status: destination ? input.status : "incomplete",
      redirectChain: sharedBaselineRedirectChain(navigationEvents),
      navigationEventsVersion: "public-audit-navigation-events-v1",
      navigationEvents,
      deterministicMeasurements: input.deterministicMeasurements,
      stages: destination ? input.stages : markNavigationIncomplete(input.stages, destinationCause(navigationEvents)),
      consentStates: input.consentStates,
      sources: input.sources,
      observations: input.observations,
      coverage: destination ? input.coverage : markNavigationUnobserved(input.coverage, destinationCause(navigationEvents)),
    };

    return parsePublicAuditRunV2(run, { facts: bundle.deterministicFacts });
  } catch {
    throw new Error("public_audit_run_assembler_v2_invalid");
  }
}

function assertIdentity(input: PublicAuditRunAssemblerV2Input, bundle: PublicAuditCaptureBundleV2): void {
  if (input.runId !== bundle.runId || input.hostname !== bundle.requestedHostname ||
      input.navigationEvents.requestedNavigations.length < 2 ||
      input.navigationEvents.requestedNavigations.some((navigation) =>
        navigation.phase === "before_consent" && navigation.requestedDocumentHostname !== input.hostname) ||
      input.deterministicMeasurements.requestId !== bundle.requestId) invalid();
}

function correlateNavigationEvents(
  input: PublicAuditRunAssemblerV2Input,
  bundle: PublicAuditCaptureBundleV2,
): PublicAuditRunV2["navigationEvents"] {
  const parsedInput = parsePublicAuditNavigationEventsV1(input.navigationEvents, {
    requestedHostname: bundle.requestedHostname,
    startedAt: input.startedAt,
    completedAt: input.completedAt,
  });
  const idsByAttribution = new Map(parsedInput.requestedNavigations.map((navigation) =>
    [attributionKey(navigation), navigation.navigationId]));
  const ids: string[] = [];

  for (const coverage of bundle.navigationFacts.coverage) {
    const hasRequestedDocument = bundle.navigationFacts.events.some((event) =>
      sameAttribution(event, coverage) && event.kind === "requested_document");
    const isBaseline = coverage.phase === "before_consent" && coverage.checkpoint === "initial" &&
      (coverage.branch === "reject" || coverage.branch === "accept_withdraw");
    const key = attributionKey(coverage);
    const navigationId = idsByAttribution.get(key);
    if (hasRequestedDocument || isBaseline) {
      if (!navigationId) invalid();
      ids.push(navigationId);
    } else if (navigationId) {
      invalid();
    }
  }
  if (ids.length !== parsedInput.requestedNavigations.length) invalid();

  let idIndex = 0;
  const projected = projectPublicAuditNavigationFactsToEventsV1({
    facts: bundle.navigationFacts,
    startedAt: input.startedAt,
    completedAt: input.completedAt,
    createId: () => ids[idIndex++] ?? invalid(),
  });
  if (idIndex !== ids.length || !isDeepStrictEqual(projected, parsedInput)) invalid();
  return projected;
}

function attributionKey(value: { branch: string; phase: string; checkpoint: string }): string {
  return `${value.branch}:${value.phase}:${value.checkpoint}`;
}

function sameAttribution(
  left: { branch: string; phase: string; checkpoint: string },
  right: { branch: string; phase: string; checkpoint: string },
): boolean {
  return left.branch === right.branch && left.phase === right.phase && left.checkpoint === right.checkpoint;
}

function commonBaselineDestination(
  events: PublicAuditRunV2["navigationEvents"],
): { hostname: string; scheme: "http" | "https" } | null {
  const baselines = BASELINES.map((branch) => events.requestedNavigations.find((navigation) =>
    navigation.branch === branch && navigation.phase === "before_consent" && navigation.checkpoint === "initial"));
  if (baselines.some((baseline) => !baseline)) return null;
  const [reject, accept] = baselines as [NonNullable<(typeof baselines)[number]>, NonNullable<(typeof baselines)[number]>];
  const complete = [reject, accept].every((baseline) => baseline.requestedDocumentStatusCode !== null &&
    baseline.requestedDocumentObservedAt !== null && baseline.finalHostname !== null && baseline.finalScheme !== null);
  if (!complete || reject.finalHostname !== accept.finalHostname || reject.finalScheme !== accept.finalScheme) return null;
  return { hostname: reject.finalHostname!, scheme: reject.finalScheme! };
}

function sharedBaselineRedirectChain(
  events: PublicAuditRunV2["navigationEvents"],
): PublicAuditRunV2["redirectChain"] {
  const chains = BASELINES.map((branch) => {
    const baseline = events.requestedNavigations.find((navigation) =>
      navigation.branch === branch && navigation.phase === "before_consent" && navigation.checkpoint === "initial");
    return baseline ? events.redirectChain.filter((redirect) => redirect.navigationId === baseline.navigationId)
      .map(({ fromHostname, toHostname, statusCode }) => ({ fromHostname, toHostname, statusCode })) : [];
  });
  if (JSON.stringify(chains[0]) !== JSON.stringify(chains[1])) return [];
  return chains[0] ?? [];
}

function destinationCause(events: PublicAuditRunV2["navigationEvents"]): string {
  const baselines = BASELINES.map((branch) => events.requestedNavigations.find((navigation) =>
    navigation.branch === branch && navigation.phase === "before_consent" && navigation.checkpoint === "initial"));
  if (baselines.some((baseline) => !baseline || baseline.requestedDocumentStatusCode === null)) {
    return NAVIGATION_CAUSE_MISSING;
  }
  if (baselines.some((baseline) => baseline === undefined || baseline.finalHostname === null || baseline.finalScheme === null)) {
    return NAVIGATION_CAUSE_UNRESOLVED;
  }
  return NAVIGATION_CAUSE_DIVERGED;
}

function markNavigationIncomplete(
  stages: PublicAuditRunV2["stages"],
  causeCode: string,
): PublicAuditRunV2["stages"] {
  const exists = stages.some(({ stage }) => stage === "navigation");
  return exists
    ? stages.map((stage) => stage.stage === "navigation"
      ? { stage: "navigation", state: "incomplete", causeCode }
      : stage)
    : [...stages, { stage: "navigation", state: "incomplete", causeCode }];
}

function markNavigationUnobserved(
  coverage: PublicAuditRunV2["coverage"],
  causeCode: string,
): PublicAuditRunV2["coverage"] {
  const unobserved = coverage.unobserved.filter((item) => item.stage !== "navigation");
  return {
    ...coverage,
    essentialObservationStatus: coverage.essentialObservationStatus === "failed" ? "failed" : "incomplete",
    unobserved: [...unobserved, { controlId: "DS-NAV-01", stage: "navigation", causeCode }],
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function invalid(): never {
  throw new Error("public_audit_run_assembler_v2_invalid");
}
