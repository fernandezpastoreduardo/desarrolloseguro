import {
  parsePublicAuditNavigationEventsV1,
  type PublicAuditNavigationEventsV1,
} from "@desarrolloseguro/core";
import {
  parsePublicAuditNavigationFactsV2,
  type PublicAuditNavigationFactsV2,
} from "./public-audit-navigation-facts-capture-v2.js";

export type PublicAuditNavigationFactsProjectorV2Options = {
  facts: unknown;
  startedAt: string;
  completedAt: string;
  createId(): string;
};

type Attribution = Pick<PublicAuditNavigationFactsV2["coverage"][number], "branch" | "phase" | "checkpoint">;
type EventBase = Attribution & {
  sequence: number;
  observedAt: string;
  fromHostname: string;
  fromScheme: "http" | "https";
  statusCode: number | null;
};
type RequestedDocumentFact = EventBase & {
  kind: "requested_document";
  toHostname: null;
  toScheme: null;
  responseObservedAt: string | null;
};
type RedirectFact = EventBase & {
  kind: "http_redirect";
  toHostname: string;
  toScheme: "http" | "https";
  destinationStatusCode: number | null;
  destinationObservedAt: string | null;
  sourceSequence: number;
  destinationSequence: number;
};
type DocumentNavigationFact = EventBase & {
  kind: "document_navigation";
  toHostname: string;
  toScheme: "http" | "https";
  responseObservedAt: string | null;
  initiatorType: "script" | "parser" | "other" | "unknown";
  sourceSequence: number;
  destinationSequence: number;
};
type FactEvent = RequestedDocumentFact | RedirectFact | DocumentNavigationFact;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const BASELINES: readonly Attribution[] = [
  { branch: "reject", phase: "before_consent", checkpoint: "initial" },
  { branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" },
];

/** Projects correlated NavigationFactsV2 to the compatible RunV2 navigation sub-contract. */
export function projectPublicAuditNavigationFactsToEventsV1(
  options: PublicAuditNavigationFactsProjectorV2Options,
): PublicAuditNavigationEventsV1 {
  try {
    if (!options || typeof options.createId !== "function" ||
        !isUtc(options.startedAt) || !isUtc(options.completedAt) || Date.parse(options.startedAt) > Date.parse(options.completedAt)) invalid();
    const facts = parsePublicAuditNavigationFactsV2(options.facts);
    if (facts.coverage.length !== 7) invalid();
    const requestedNavigations: PublicAuditNavigationEventsV1["requestedNavigations"] = [];
    const redirectChain: PublicAuditNavigationEventsV1["redirectChain"] = [];
    const documentNavigations: PublicAuditNavigationEventsV1["documentNavigations"] = [];
    const ids = new Set<string>();

    for (const coverage of facts.coverage) {
      // The strict parser validates the exact nullable wire shape; this local union
      // expresses the non-null fields guaranteed for each event kind.
      const validatedEvents = facts.events as unknown as FactEvent[];
      const attributed = validatedEvents.filter((event) => sameAttribution(event, coverage));
      const base = attributed.find((event): event is Extract<FactEvent, { kind: "requested_document" }> => event.kind === "requested_document");
      if (!base) {
        if (attributed.length !== 0) invalid();
        if (isBaseline(coverage)) {
          requestedNavigations.push({
            navigationId: createNavigationId(options, ids),
            branch: coverage.branch,
            phase: coverage.phase,
            checkpoint: coverage.checkpoint,
            requestedDocumentHostname: facts.requestedHostname,
            requestedDocumentStatusCode: null,
            requestedDocumentObservedAt: null,
            requestedDocumentScheme: "https",
            finalHostname: null,
            finalScheme: null,
          });
        }
        continue;
      }

      const navigationId = createNavigationId(options, ids);
      const ordered = [...attributed].sort((left, right) => left.sequence - right.sequence);
      validateTransitionContinuity(ordered, base);

      const destination = finalDestination(ordered, base);
      requestedNavigations.push({
        navigationId,
        branch: coverage.branch,
        phase: coverage.phase,
        checkpoint: coverage.checkpoint,
        requestedDocumentHostname: base.fromHostname,
        requestedDocumentStatusCode: base.statusCode,
        requestedDocumentObservedAt: base.responseObservedAt,
        requestedDocumentScheme: base.fromScheme,
        finalHostname: destination?.hostname ?? null,
        finalScheme: destination?.scheme ?? null,
      });

      for (const event of ordered) {
        if (event.kind === "requested_document") continue;
        if (event.kind === "http_redirect") {
          redirectChain.push({
            navigationId,
            branch: event.branch,
            phase: event.phase,
            checkpoint: event.checkpoint,
            sequence: event.sequence,
            observedAt: event.observedAt,
            fromHostname: event.fromHostname,
            fromScheme: event.fromScheme,
            toHostname: event.toHostname,
            toScheme: event.toScheme,
            statusCode: requireStatus(event.statusCode),
            destinationStatusCode: event.destinationStatusCode,
            destinationObservedAt: event.destinationObservedAt,
          });
        } else {
          documentNavigations.push({
            navigationId,
            branch: event.branch,
            phase: event.phase,
            checkpoint: event.checkpoint,
            sequence: event.sequence,
            observedAt: event.observedAt,
            responseObservedAt: event.responseObservedAt,
            fromHostname: event.fromHostname,
            fromScheme: event.fromScheme,
            toHostname: event.toHostname,
            toScheme: event.toScheme,
            responseStatusCode: event.statusCode,
            initiatorType: event.initiatorType ?? invalid(),
          });
        }
      }
    }

    return parsePublicAuditNavigationEventsV1({
      navigationEventsVersion: "public-audit-navigation-events-v1",
      requestedNavigations,
      redirectChain,
      documentNavigations,
    }, {
      requestedHostname: facts.requestedHostname,
      startedAt: options.startedAt,
      completedAt: options.completedAt,
    });
  } catch {
    throw new Error("public_audit_navigation_facts_projector_v2_invalid");
  }
}

function createNavigationId(options: PublicAuditNavigationFactsProjectorV2Options, used: Set<string>): string {
  const id = options.createId();
  if (!UUID_V4.test(id) || used.has(id)) invalid();
  used.add(id);
  return id;
}

function validateTransitionContinuity(ordered: FactEvent[], base: RequestedDocumentFact): void {
  if (ordered[0] !== base || base.sequence !== 1) invalid();
  let sourceSequence = base.sequence;
  let sourceHostname = base.fromHostname;
  let sourceScheme = base.fromScheme;
  let previousSequence = base.sequence;
  for (const event of ordered.slice(1)) {
    if (event.kind === "requested_document" || event.sequence <= previousSequence ||
        event.sourceSequence !== sourceSequence || event.destinationSequence !== event.sequence ||
        event.fromHostname !== sourceHostname || event.fromScheme !== sourceScheme) invalid();
    sourceSequence = event.destinationSequence;
    sourceHostname = event.toHostname;
    sourceScheme = event.toScheme;
    previousSequence = event.sequence;
  }
}

function finalDestination(
  ordered: FactEvent[],
  base: RequestedDocumentFact,
): { hostname: string; scheme: "http" | "https" } | null {
  if (base.statusCode === null || base.responseObservedAt === null) return null;
  let destination = { hostname: base.fromHostname, scheme: base.fromScheme };
  for (const event of ordered.slice(1)) {
    if (event.kind === "requested_document") invalid();
    if (event.kind === "http_redirect") {
      if (event.destinationStatusCode === null || event.destinationObservedAt === null) return null;
    } else if (event.statusCode === null || event.responseObservedAt === null) {
      return null;
    }
    destination = { hostname: event.toHostname, scheme: event.toScheme };
  }
  return destination;
}

function sameAttribution(event: Attribution, coverage: Attribution): boolean {
  return event.branch === coverage.branch && event.phase === coverage.phase && event.checkpoint === coverage.checkpoint;
}

function isBaseline(coverage: Attribution): boolean {
  return BASELINES.some((baseline) => sameAttribution(baseline, coverage));
}

function requireStatus(status: number | null): number {
  if (status === null) invalid();
  return status;
}

function isUtc(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function invalid(): never {
  throw new Error("public_audit_navigation_facts_projector_v2_invalid");
}
