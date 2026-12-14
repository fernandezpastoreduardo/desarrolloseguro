import { normalizePublicAuditHostname as normalizeHostname } from "./hostname-policy.js";

export const PUBLIC_AUDIT_NAVIGATION_EVENTS_VERSION_V1 =
  "public-audit-navigation-events-v1" as const;

type Branch = "reject" | "accept_withdraw";
type Phase = "before_consent" | "rejected" | "accepted" | "after_withdrawal";
type Checkpoint = "initial" | "after_action" | "after_reload";
type Scheme = "http" | "https";

type NavigationAttribution = {
  navigationId: string;
  branch: Branch;
  phase: Phase;
  checkpoint: Checkpoint;
};

export type PublicAuditNavigationEventsV1 = {
  navigationEventsVersion: typeof PUBLIC_AUDIT_NAVIGATION_EVENTS_VERSION_V1;
  requestedNavigations: Array<NavigationAttribution & {
    requestedDocumentHostname: string;
    requestedDocumentStatusCode: number | null;
    requestedDocumentObservedAt: string | null;
    requestedDocumentScheme: Scheme;
    finalHostname: string | null;
    finalScheme: Scheme | null;
  }>;
  redirectChain: Array<NavigationAttribution & {
    sequence: number;
    observedAt: string;
    fromHostname: string;
    fromScheme: Scheme;
    toHostname: string;
    toScheme: Scheme;
    statusCode: number;
    destinationStatusCode: number | null;
    destinationObservedAt: string | null;
  }>;
  documentNavigations: Array<NavigationAttribution & {
    sequence: number;
    observedAt: string;
    responseObservedAt: string | null;
    fromHostname: string;
    fromScheme: Scheme;
    toHostname: string;
    toScheme: Scheme;
    responseStatusCode: number | null;
    initiatorType: "script" | "parser" | "other" | "unknown";
  }>;
};

export type NavigationEventsContextV1 = {
  requestedHostname: string;
  startedAt: string;
  completedAt: string;
};

type Transition = {
  navigationId: string;
  sequence: number;
  observedAt: string;
  fromHostname: string;
  fromScheme: Scheme;
  toHostname: string;
  toScheme: Scheme;
};

const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const BRANCHES = ["reject", "accept_withdraw"] as const;
const PHASES = ["before_consent", "rejected", "accepted", "after_withdrawal"] as const;
const CHECKPOINTS = ["initial", "after_action", "after_reload"] as const;
const SCHEMES = ["http", "https"] as const;
const INITIATORS = ["script", "parser", "other", "unknown"] as const;

const ENVELOPE_KEYS = [
  "navigationEventsVersion", "requestedNavigations", "redirectChain", "documentNavigations",
];
const NAVIGATION_KEYS = [
  "navigationId", "branch", "phase", "checkpoint", "requestedDocumentHostname",
  "requestedDocumentStatusCode", "requestedDocumentObservedAt", "requestedDocumentScheme",
  "finalHostname", "finalScheme",
];
const TRANSITION_KEYS = [
  "navigationId", "branch", "phase", "checkpoint", "sequence", "observedAt",
  "fromHostname", "fromScheme", "toHostname", "toScheme",
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isIsoTimestamp(value: unknown): value is string {
  return typeof value === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value) &&
    new Date(value).toISOString() === value;
}

function isOneOf(values: readonly string[], value: unknown): boolean {
  return typeof value === "string" && values.includes(value);
}

function isValidStatus(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599;
}

function isNormalizedHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return normalizeHostname(value) === value;
  } catch {
    return false;
  }
}

function isAllowedAttribution(value: Record<string, unknown>): boolean {
  if (!isOneOf(BRANCHES, value.branch) || !isOneOf(PHASES, value.phase) ||
      !isOneOf(CHECKPOINTS, value.checkpoint)) return false;

  if (value.phase === "before_consent") return value.checkpoint === "initial";
  if (value.branch === "reject") return value.phase === "rejected" && value.checkpoint === "after_action";
  return (value.phase === "accepted" || value.phase === "after_withdrawal") &&
    (value.checkpoint === "after_action" || value.checkpoint === "after_reload");
}

function isInRun(value: unknown, context: NavigationEventsContextV1): value is string {
  return isIsoTimestamp(value) && Date.parse(value) >= Date.parse(context.startedAt) &&
    Date.parse(value) <= Date.parse(context.completedAt);
}

function validateContext(context: NavigationEventsContextV1): void {
  if (!isNormalizedHostname(context.requestedHostname) || !isIsoTimestamp(context.startedAt) ||
      !isIsoTimestamp(context.completedAt) || Date.parse(context.startedAt) > Date.parse(context.completedAt)) {
    invalid();
  }
}

function parseRequestedNavigations(
  input: unknown[],
  context: NavigationEventsContextV1,
): PublicAuditNavigationEventsV1["requestedNavigations"] {
  if (input.length < 2 || input.length > 400) invalid();
  const ids = new Set<string>();
  const parsed = input.map((raw) => parseRequestedNavigation(raw, context, ids));

  for (const branch of BRANCHES) {
    const hasBaseline = parsed.some((navigation) =>
      navigation.branch === branch && navigation.phase === "before_consent" &&
      navigation.checkpoint === "initial");
    if (!hasBaseline) invalid();
  }
  return parsed;
}

function parseRequestedNavigation(
  raw: unknown,
  context: NavigationEventsContextV1,
  ids: Set<string>,
): PublicAuditNavigationEventsV1["requestedNavigations"][number] {
  if (!isRecord(raw) || !hasExactKeys(raw, NAVIGATION_KEYS) ||
      typeof raw.navigationId !== "string" || !UUID4.test(raw.navigationId) || ids.has(raw.navigationId) ||
      !isAllowedAttribution(raw) || !isNormalizedHostname(raw.requestedDocumentHostname) ||
      !isOneOf(SCHEMES, raw.requestedDocumentScheme) ||
      raw.requestedDocumentStatusCode !== null && !isValidStatus(raw.requestedDocumentStatusCode) ||
      raw.requestedDocumentObservedAt !== null && !isInRun(raw.requestedDocumentObservedAt, context) ||
      (raw.requestedDocumentStatusCode === null) !== (raw.requestedDocumentObservedAt === null) ||
      raw.finalHostname !== null && !isNormalizedHostname(raw.finalHostname) ||
      raw.finalScheme !== null && !isOneOf(SCHEMES, raw.finalScheme) ||
      (raw.finalHostname === null) !== (raw.finalScheme === null)) invalid();

  if (raw.phase === "before_consent" &&
      (raw.requestedDocumentHostname !== context.requestedHostname || raw.requestedDocumentScheme !== "https")) {
    invalid();
  }

  ids.add(raw.navigationId);
  return {
    navigationId: raw.navigationId,
    branch: raw.branch as Branch,
    phase: raw.phase as Phase,
    checkpoint: raw.checkpoint as Checkpoint,
    requestedDocumentHostname: raw.requestedDocumentHostname,
    requestedDocumentStatusCode: raw.requestedDocumentStatusCode as number | null,
    requestedDocumentObservedAt: raw.requestedDocumentObservedAt as string | null,
    requestedDocumentScheme: raw.requestedDocumentScheme as Scheme,
    finalHostname: raw.finalHostname as string | null,
    finalScheme: raw.finalScheme as Scheme | null,
  };
}

function parseTransitions(
  input: unknown[],
  kind: "redirect" | "document",
  navigationsById: Map<string, PublicAuditNavigationEventsV1["requestedNavigations"][number]>,
  context: NavigationEventsContextV1,
): Array<Record<string, unknown>> {
  if (input.length > 400) invalid();
  const additionalKeys = kind === "redirect"
    ? ["statusCode", "destinationStatusCode", "destinationObservedAt"]
    : ["responseObservedAt", "responseStatusCode", "initiatorType"];
  const lastSequence = new Map<string, number>();

  return input.map((raw) => {
    if (!isRecord(raw)) invalid();
    const navigation = typeof raw.navigationId === "string"
      ? navigationsById.get(raw.navigationId)
      : undefined;
    if (!hasExactKeys(raw, [...TRANSITION_KEYS, ...additionalKeys]) || !navigation ||
        raw.branch !== navigation.branch || raw.phase !== navigation.phase ||
        raw.checkpoint !== navigation.checkpoint || !isAllowedAttribution(raw) ||
        !Number.isInteger(raw.sequence) || (raw.sequence as number) < 1 ||
        (raw.sequence as number) > 400 ||
        (lastSequence.get(raw.navigationId as string) ?? 0) >= (raw.sequence as number) ||
        !isInRun(raw.observedAt, context) || !isNormalizedHostname(raw.fromHostname) ||
        !isNormalizedHostname(raw.toHostname) || !isOneOf(SCHEMES, raw.fromScheme) ||
        !isOneOf(SCHEMES, raw.toScheme) ||
        navigation.requestedDocumentObservedAt !== null &&
          Date.parse(raw.observedAt as string) < Date.parse(navigation.requestedDocumentObservedAt)) {
      invalid();
    }
    lastSequence.set(raw.navigationId as string, raw.sequence as number);
    if (kind === "redirect") validateRedirect(raw, context);
    else validateDocumentNavigation(raw, context);
    return { ...raw };
  });
}

function validateRedirect(raw: Record<string, unknown>, context: NavigationEventsContextV1): void {
  if (typeof raw.statusCode !== "number" || !Number.isInteger(raw.statusCode) ||
      raw.statusCode < 300 || raw.statusCode > 399 ||
      raw.destinationStatusCode !== null && !isValidStatus(raw.destinationStatusCode) ||
      raw.destinationObservedAt !== null &&
        (!isInRun(raw.destinationObservedAt, context) ||
          Date.parse(raw.destinationObservedAt) < Date.parse(raw.observedAt as string)) ||
      (raw.destinationStatusCode === null) !== (raw.destinationObservedAt === null)) invalid();
}

function validateDocumentNavigation(raw: Record<string, unknown>, context: NavigationEventsContextV1): void {
  if (!isOneOf(INITIATORS, raw.initiatorType) ||
      raw.responseStatusCode !== null && !isValidStatus(raw.responseStatusCode) ||
      raw.responseObservedAt !== null &&
        (!isInRun(raw.responseObservedAt, context) ||
          Date.parse(raw.responseObservedAt) < Date.parse(raw.observedAt as string)) ||
      (raw.responseStatusCode === null) !== (raw.responseObservedAt === null)) invalid();
}

function validateContinuity(
  navigations: PublicAuditNavigationEventsV1["requestedNavigations"],
  redirects: PublicAuditNavigationEventsV1["redirectChain"],
  documents: PublicAuditNavigationEventsV1["documentNavigations"],
  context: NavigationEventsContextV1,
): void {
  const transitionsByNavigation = new Map<string, Transition[]>();
  for (const event of [...redirects, ...documents]) {
    const transitions = transitionsByNavigation.get(event.navigationId) ?? [];
    transitions.push(event);
    transitionsByNavigation.set(event.navigationId, transitions);
  }

  for (const navigation of navigations) {
    const transitions = transitionsByNavigation.get(navigation.navigationId) ?? [];
    validateNavigationContinuity(navigation, transitions, redirects, context);
  }
}

function validateNavigationContinuity(
  navigation: PublicAuditNavigationEventsV1["requestedNavigations"][number],
  transitions: Transition[],
  redirects: PublicAuditNavigationEventsV1["redirectChain"],
  context: NavigationEventsContextV1,
): void {
  const sequences = new Set<number>();
  for (const transition of transitions) {
    if (sequences.has(transition.sequence)) invalid();
    sequences.add(transition.sequence);
  }
  transitions.sort((left, right) => left.sequence - right.sequence);

  let hostname = navigation.requestedDocumentHostname;
  let scheme = navigation.requestedDocumentScheme;
  let previousSequence = 0;
  let previousTime = Date.parse(navigation.requestedDocumentObservedAt ?? context.startedAt);

  for (let index = 0; index < transitions.length; index++) {
    const event = transitions[index]!;
    if (event.sequence <= previousSequence || Date.parse(event.observedAt) < previousTime ||
        event.fromHostname !== hostname || event.fromScheme !== scheme) invalid();
    validateNextRedirect(event, transitions[index + 1], redirects, navigation.navigationId);
    previousSequence = event.sequence;
    previousTime = Date.parse(event.observedAt);
    hostname = event.toHostname;
    scheme = event.toScheme;
  }

  if ((navigation.finalHostname === null) !== (navigation.finalScheme === null)) invalid();
  if (navigation.finalHostname !== null &&
      (navigation.finalHostname !== hostname || navigation.finalScheme !== scheme)) invalid();
}

function validateNextRedirect(
  event: Transition,
  next: Transition | undefined,
  redirects: PublicAuditNavigationEventsV1["redirectChain"],
  navigationId: string,
): void {
  const redirect = redirects.find((item) =>
    item.navigationId === navigationId && item.sequence === event.sequence);
  if (!redirect || redirect.destinationStatusCode === null ||
      redirect.destinationStatusCode < 300 || redirect.destinationStatusCode > 399) return;

  const matchingNextRedirect = next && redirects.some((item) =>
    item.navigationId === navigationId && item.sequence === next.sequence &&
    item.statusCode === redirect.destinationStatusCode);
  if (!next || !matchingNextRedirect || redirect.destinationObservedAt === null ||
      Date.parse(redirect.destinationObservedAt) > Date.parse(next.observedAt)) invalid();
}

/** Parse the sanitized projection and validate its per-navigation document continuity. */
export function parsePublicAuditNavigationEventsV1(
  input: unknown,
  context: NavigationEventsContextV1,
): PublicAuditNavigationEventsV1 {
  try {
    validateContext(context);
    if (!isRecord(input) || !hasExactKeys(input, ENVELOPE_KEYS) ||
        input.navigationEventsVersion !== PUBLIC_AUDIT_NAVIGATION_EVENTS_VERSION_V1 ||
        !Array.isArray(input.requestedNavigations) || !Array.isArray(input.redirectChain) ||
        !Array.isArray(input.documentNavigations)) invalid();

    const requestedNavigations = parseRequestedNavigations(input.requestedNavigations, context);
    const navigationsById = new Map(requestedNavigations.map((item) => [item.navigationId, item]));
    const redirectChain = parseTransitions(
      input.redirectChain,
      "redirect",
      navigationsById,
      context,
    ) as PublicAuditNavigationEventsV1["redirectChain"];
    const documentNavigations = parseTransitions(
      input.documentNavigations,
      "document",
      navigationsById,
      context,
    ) as PublicAuditNavigationEventsV1["documentNavigations"];

    validateContinuity(requestedNavigations, redirectChain, documentNavigations, context);
    return {
      navigationEventsVersion: PUBLIC_AUDIT_NAVIGATION_EVENTS_VERSION_V1,
      requestedNavigations,
      redirectChain,
      documentNavigations,
    };
  } catch {
    throw new Error("invalid_public_audit_navigation_events_v1");
  }
}

function invalid(): never {
  throw new Error("invalid");
}
