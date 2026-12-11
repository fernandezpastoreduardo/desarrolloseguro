import { normalizeHostname } from "./scan-policy.js";
import {
  parsePublicAuditRunV1,
  PUBLIC_AUDIT_RUN_VERSION,
  type PublicAuditRunV1,
} from "./public-audit-contract-v1.js";
import {
  parsePublicAuditCaptureDeterministicFactsV2,
} from "./public-audit-capture-deterministic-facts-v2.js";
import {
  parsePublicAuditDeterministicMeasurementsV1,
  type PublicAuditDeterministicMeasurementsV1,
} from "./public-audit-deterministic-measurements-v1.js";
import {
  parsePublicAuditNavigationEventsV1,
  PUBLIC_AUDIT_NAVIGATION_EVENTS_VERSION_V1,
  type PublicAuditNavigationEventsV1,
} from "./public-audit-navigation-events-v1.js";

export const PUBLIC_AUDIT_RUN_VERSION_V2 = "public-audit-run-v2" as const;
export const PUBLIC_AUDIT_RUN_PROFILE_VERSION_V2 = "public-audit-v1" as const;

export type PublicAuditRunV2 = Omit<PublicAuditRunV1, "policyVersion" | "finalHostname" | "redirectChain"> & {
  policyVersion: typeof PUBLIC_AUDIT_RUN_VERSION_V2;
  finalHostname: string | null;
  finalScheme: "http" | "https" | null;
  redirectChain: PublicAuditRunV1["redirectChain"];
  navigationEventsVersion: typeof PUBLIC_AUDIT_NAVIGATION_EVENTS_VERSION_V1;
  navigationEvents: PublicAuditNavigationEventsV1;
  deterministicMeasurements: PublicAuditDeterministicMeasurementsV1;
};

export type PublicAuditRunV2Context = {
  facts: unknown;
};

type BaselineDestination = {
  complete: boolean;
  hostname: string | null;
  scheme: "http" | "https" | null;
};

type Redirect = PublicAuditRunV1["redirectChain"][number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const NAVIGATION_CAUSE_REQUIRED_STAGE = "navigation";

const RUN_V2_KEYS = [
  "policyVersion", "runId", "hostname", "finalHostname", "finalScheme", "profileVersion",
  "deterministicRulesVersion", "lunaModelVersion", "startedAt", "completedAt", "status",
  "redirectChain", "navigationEventsVersion", "navigationEvents", "deterministicMeasurements",
  "stages", "consentStates", "sources", "observations", "coverage",
];

/** Parse a RunV2 envelope using transient FactsV2 context; the facts are not returned or stored. */
export function parsePublicAuditRunV2(
  input: unknown,
  contextInput: PublicAuditRunV2Context,
): PublicAuditRunV2 {
  try {
    if (!isPlainRecord(contextInput) || !hasExactKeys(contextInput, ["facts"]) ||
        !isPlainRecord(input) || !hasExactKeys(input, RUN_V2_KEYS) ||
        input.policyVersion !== PUBLIC_AUDIT_RUN_VERSION_V2 ||
        !isUuid(input.runId) || !isCanonicalHostname(input.hostname) ||
        input.profileVersion !== PUBLIC_AUDIT_RUN_PROFILE_VERSION_V2 ||
        !isVersion(input.deterministicRulesVersion) ||
        input.lunaModelVersion !== null && !isVersion(input.lunaModelVersion) ||
        !isCanonicalUtc(input.startedAt) || !isCanonicalUtc(input.completedAt) ||
        Date.parse(input.completedAt) < Date.parse(input.startedAt) ||
        !hasCanonicalObservationTimes(input.observations) ||
        !isOneOf(["complete", "incomplete", "failed"] as const, input.status) ||
        input.navigationEventsVersion !== PUBLIC_AUDIT_NAVIGATION_EVENTS_VERSION_V1 ||
        !isPair(input.finalHostname, input.finalScheme)) invalid();

    const facts = parsePublicAuditCaptureDeterministicFactsV2(contextInput.facts);
    if (facts.runId !== input.runId || facts.requestedHostname !== input.hostname) invalid();

    const navigationEvents = parsePublicAuditNavigationEventsV1(input.navigationEvents, {
      requestedHostname: input.hostname,
      startedAt: input.startedAt,
      completedAt: input.completedAt,
    });
    const deterministicMeasurements = parsePublicAuditDeterministicMeasurementsV1(
      input.deterministicMeasurements,
      {
        startedAt: input.startedAt,
        completedAt: input.completedAt,
        facts,
        navigationEvents,
      },
    );

    const redirectChain = parseSharedBaselineRedirectChain(input.redirectChain, navigationEvents);
    const destination = commonBaselineDestination(navigationEvents);
    validateCommonDestination(input, destination);

    const legacy = parsePublicAuditRunV1(createV1ValidationProjection(input, redirectChain));
    return {
      ...legacy,
      policyVersion: PUBLIC_AUDIT_RUN_VERSION_V2,
      finalHostname: input.finalHostname as string | null,
      finalScheme: input.finalScheme as "http" | "https" | null,
      redirectChain,
      navigationEventsVersion: PUBLIC_AUDIT_NAVIGATION_EVENTS_VERSION_V1,
      navigationEvents,
      deterministicMeasurements,
    };
  } catch {
    throw new Error("public_audit_run_v2_invalid");
  }
}

function commonBaselineDestination(events: PublicAuditNavigationEventsV1): BaselineDestination {
  const baselines = (["reject", "accept_withdraw"] as const).map((branch) =>
    events.requestedNavigations.find((navigation) =>
      navigation.branch === branch && navigation.phase === "before_consent" && navigation.checkpoint === "initial"));
  if (baselines.some((baseline) => baseline === undefined)) return { complete: false, hostname: null, scheme: null };

  const [reject, accept] = baselines as [
    NonNullable<(typeof baselines)[number]>,
    NonNullable<(typeof baselines)[number]>,
  ];
  const complete = [reject, accept].every((baseline) =>
    baseline.requestedDocumentStatusCode !== null && baseline.requestedDocumentObservedAt !== null &&
    baseline.finalHostname !== null && baseline.finalScheme !== null);
  if (!complete || reject.finalHostname !== accept.finalHostname || reject.finalScheme !== accept.finalScheme) {
    return { complete: false, hostname: null, scheme: null };
  }
  return {
    complete: true,
    hostname: reject.finalHostname,
    scheme: reject.finalScheme,
  };
}

function validateCommonDestination(
  input: Record<string, unknown>,
  destination: BaselineDestination,
): void {
  if (destination.complete) {
    if (input.finalHostname !== destination.hostname || input.finalScheme !== destination.scheme) invalid();
    return;
  }

  if (input.finalHostname !== null || input.finalScheme !== null || input.status !== "incomplete" ||
      !isPlainRecord(input.coverage) || input.coverage.essentialObservationStatus === "complete" ||
      !Array.isArray(input.stages) ||
      !input.stages.some((stage) => isPlainRecord(stage) && stage.stage === NAVIGATION_CAUSE_REQUIRED_STAGE && stage.state !== "complete") ||
      !isPlainRecord(input.coverage) || !Array.isArray(input.coverage.unobserved) ||
      !input.coverage.unobserved.some((entry) => isPlainRecord(entry) && entry.stage === NAVIGATION_CAUSE_REQUIRED_STAGE)) {
    invalid();
  }
}

function parseSharedBaselineRedirectChain(
  input: unknown,
  events: PublicAuditNavigationEventsV1,
): Redirect[] {
  const baselineChains = (["reject", "accept_withdraw"] as const).map((branch) => {
    const baseline = events.requestedNavigations.find((navigation) =>
      navigation.branch === branch && navigation.phase === "before_consent" && navigation.checkpoint === "initial");
    if (!baseline) invalid();
    return events.redirectChain
      .filter((redirect) => redirect.navigationId === baseline.navigationId)
      .map(({ fromHostname, toHostname, statusCode }) => ({ fromHostname, toHostname, statusCode }));
  });
  const expected = sameJson(baselineChains[0], baselineChains[1]) ? baselineChains[0]! : [];
  if (!Array.isArray(input) || input.length > 20) invalid();
  const parsed = input.map((item) => {
    if (!isPlainRecord(item) || !hasExactKeys(item, ["fromHostname", "toHostname", "statusCode"]) ||
        !isCanonicalHostname(item.fromHostname) || !isCanonicalHostname(item.toHostname) ||
        !isIntegerInRange(item.statusCode, 300, 399)) invalid();
    return {
      fromHostname: item.fromHostname,
      toHostname: item.toHostname,
      statusCode: item.statusCode,
    };
  });
  if (!sameJson(parsed, expected)) invalid();
  return parsed;
}

function createV1ValidationProjection(input: Record<string, unknown>, redirectChain: Redirect[]): unknown {
  const hostname = input.hostname as string;
  const legacyFinalHostname = redirectChain.at(-1)?.toHostname ?? hostname;
  return {
    policyVersion: PUBLIC_AUDIT_RUN_VERSION,
    runId: input.runId,
    hostname,
    finalHostname: legacyFinalHostname,
    profileVersion: input.profileVersion,
    deterministicRulesVersion: input.deterministicRulesVersion,
    lunaModelVersion: input.lunaModelVersion,
    startedAt: input.startedAt,
    completedAt: input.completedAt,
    status: input.status,
    redirectChain,
    stages: input.stages,
    consentStates: input.consentStates,
    sources: input.sources,
    observations: input.observations,
    coverage: input.coverage,
  };
}

function isPair(hostname: unknown, scheme: unknown): boolean {
  return hostname === null && scheme === null ||
    isCanonicalHostname(hostname) && isOneOf(["http", "https"] as const, scheme);
}

function isCanonicalHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return normalizeHostname(value) === value;
  } catch {
    return false;
  }
}

function isCanonicalUtc(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

function hasCanonicalObservationTimes(value: unknown): boolean {
  return Array.isArray(value) && value.every((observation) =>
    isPlainRecord(observation) && isCanonicalUtc(observation.observedAt));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value) && value === value.toLowerCase();
}

function isVersion(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/u.test(value);
}

function isOneOf<const Values extends readonly string[]>(values: Values, value: unknown): value is Values[number] {
  return typeof value === "string" && values.includes(value);
}

function isIntegerInRange(value: unknown, minimum: number, maximum: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= minimum && (value as number) <= maximum;
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasExactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isPlainRecord(value) && Reflect.ownKeys(value).length === keys.length &&
    Reflect.ownKeys(value).every((key) => typeof key === "string" && keys.includes(key));
}

function invalid(): never {
  throw new Error("public_audit_run_v2_invalid");
}
