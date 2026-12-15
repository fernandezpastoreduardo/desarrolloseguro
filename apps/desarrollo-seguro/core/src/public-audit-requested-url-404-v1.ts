import { normalizeHostname } from "./scan-policy.js";
import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

export const PUBLIC_AUDIT_REQUESTED_URL_404_RULE_V1 =
  "requested_url_final_http_404_v1" as const;
export const PUBLIC_AUDIT_DOMAIN_RULES_VERSION_V1 = "public-audit-domain-rules-v1" as const;

type Branch = "reject" | "accept_withdraw";
type Scheme = "http" | "https";

export type RequestedUrl404ContextV1 = {
  requestId: string;
  targetUrl: string;
  openedTargetUrls: Record<Branch, string>;
  findingId: string;
};

export type PublicAuditRequestedUrl404AdmissionContextV1 = Omit<RequestedUrl404ContextV1, "findingId">;

type TerminalResponse = {
  statusCode: number | null;
  observedAt: string | null;
  hostname: string;
  scheme: Scheme;
  lastSequence: number | null;
  transition: "initial" | "http_redirect" | "document_navigation";
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const MAX_TARGET_URL_LENGTH = 2_048;

/**
 * Creates one confirmed availability finding only from a validated RunV2,
 * direct terminal HTTP evidence, and the trusted request/bridge URL binding.
 */
export function evaluateRequestedUrlFinalHttp404V1(
  run: PublicAuditRunV2,
  contextInput: RequestedUrl404ContextV1,
): PublicAuditFindingV1 | null {
  try {
    validateContext(run, contextInput);
    const findings = (["reject", "accept_withdraw"] as const)
      .map((branch) => evaluateBaseline(run, branch))
      .filter(isCreditedFindingEvidence);
    const evidenceRefs = [...new Set(findings.flatMap(({ evidenceRef }) => [evidenceRef]))];
    if (evidenceRefs.length === 0) return null;

    return {
      findingId: contextInput.findingId,
      findingCode: "requested_url_unavailable_404",
      classification: "technical",
      phase: "before_consent",
      status: "accredited",
      severity: "moderate",
      certainty: "confirmed",
      evidenceRefs,
      sourceRefs: [],
      legalBasisRefs: [],
    };
  } catch {
    throw new Error("public_audit_requested_url_404_context_invalid");
  }
}

function evaluateBaseline(run: PublicAuditRunV2, branch: Branch): { evidenceRef: string } | null {
  const baseline = run.navigationEvents.requestedNavigations.find((navigation) =>
    navigation.branch === branch && navigation.phase === "before_consent" && navigation.checkpoint === "initial");
  if (!baseline) return null;

  const transitions = [
    ...run.navigationEvents.redirectChain
      .filter((transition) => transition.navigationId === baseline.navigationId)
      .map((transition) => ({ kind: "http_redirect" as const, ...transition })),
    ...run.navigationEvents.documentNavigations
      .filter((transition) => transition.navigationId === baseline.navigationId)
      .map((transition) => ({ kind: "document_navigation" as const, ...transition })),
  ].sort((left, right) => left.sequence - right.sequence);
  const terminal = resolveTerminalResponse(baseline, transitions);
  if (!terminal || terminal.statusCode !== 404 || terminal.observedAt === null ||
      baseline.finalHostname === null || baseline.finalScheme === null ||
      baseline.finalHostname !== terminal.hostname || baseline.finalScheme !== terminal.scheme) return null;

  const candidates = run.deterministicMeasurements.evidence.filter((evidence) =>
    evidence.kind === "http" && evidence.branch === branch && evidence.phase === "before_consent" &&
    evidence.checkpoint === "initial" && evidence.hostname === terminal.hostname &&
    evidence.scheme === terminal.scheme && evidence.resourceType === "document" &&
    evidence.statusCode === 404 && evidence.observedAt === terminal.observedAt &&
    matchesTerminalTransition(evidence, terminal));
  if (candidates.length !== 1) return null;
  return { evidenceRef: candidates[0]!.evidenceRef };
}

function resolveTerminalResponse(
  baseline: PublicAuditRunV2["navigationEvents"]["requestedNavigations"][number],
  transitions: Array<
    | (PublicAuditRunV2["navigationEvents"]["redirectChain"][number] & { kind: "http_redirect" })
    | (PublicAuditRunV2["navigationEvents"]["documentNavigations"][number] & { kind: "document_navigation" })
  >,
): TerminalResponse | null {
  const last = transitions.at(-1);
  if (!last) {
    if (baseline.requestedDocumentStatusCode === null || baseline.requestedDocumentObservedAt === null) return null;
    return {
      statusCode: baseline.requestedDocumentStatusCode,
      observedAt: baseline.requestedDocumentObservedAt,
      hostname: baseline.requestedDocumentHostname,
      scheme: baseline.requestedDocumentScheme,
      lastSequence: null,
      transition: "initial",
    };
  }

  if (last.kind === "http_redirect") {
    return {
      statusCode: last.destinationStatusCode,
      observedAt: last.destinationObservedAt,
      hostname: last.toHostname,
      scheme: last.toScheme,
      lastSequence: last.sequence,
      transition: "http_redirect",
    };
  }

  return {
    statusCode: last.responseStatusCode,
    observedAt: last.responseObservedAt,
    hostname: last.toHostname,
    scheme: last.toScheme,
    lastSequence: last.sequence,
    transition: "document_navigation",
  };
}

function matchesTerminalTransition(
  evidence: Extract<PublicAuditRunV2["deterministicMeasurements"]["evidence"][number], { kind: "http" }>,
  terminal: TerminalResponse,
): boolean {
  if (terminal.transition === "initial") return evidence.transition === "initial" &&
    evidence.documentSequence === 1 && evidence.requestSequence === 1;
  if (terminal.transition === "document_navigation") {
    return evidence.transition === "document_navigation" && evidence.requestSequence === terminal.lastSequence;
  }
  return terminal.lastSequence !== null && evidence.transition === "redirect_destination" &&
    evidence.redirectSourceSequence === terminal.lastSequence;
}

function validateContext(run: PublicAuditRunV2, input: RequestedUrl404ContextV1): void {
  if (!isPlainRecord(run) || run.policyVersion !== "public-audit-run-v2" || !isUuid(run.runId) ||
      !isCanonicalHostname(run.hostname) || !isPlainRecord(input) ||
      !hasExactKeys(input, ["requestId", "targetUrl", "openedTargetUrls", "findingId"]) ||
      !isUuid(input.requestId) || !isUuid(input.findingId) ||
      run.deterministicMeasurements.policyVersion !== "public-audit-deterministic-measurements-v1" ||
      run.deterministicMeasurements.requestId !== input.requestId ||
      !isPlainRecord(input.openedTargetUrls) ||
      !hasExactKeys(input.openedTargetUrls, ["reject", "accept_withdraw"])) invalid();

  const target = parseCanonicalTargetUrl(input.targetUrl);
  if (target.hostname !== run.hostname || input.openedTargetUrls.reject !== input.targetUrl ||
      input.openedTargetUrls.accept_withdraw !== input.targetUrl) invalid();
}

function parseCanonicalTargetUrl(value: unknown): { hostname: string } {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_TARGET_URL_LENGTH) invalid();
  const url = new URL(value);
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username !== "" ||
      url.password !== "" || url.hash !== "" || url.toString() !== value) invalid();
  const hostname = normalizeHostname(url.hostname);
  return { hostname };
}

function isCreditedFindingEvidence(value: { evidenceRef: string } | null): value is { evidenceRef: string } {
  return value !== null;
}

function isCanonicalHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return normalizeHostname(value) === value;
  } catch {
    return false;
  }
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value) && value === value.toLowerCase();
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasExactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (!isPlainRecord(value)) return false;
  const actual = Reflect.ownKeys(value);
  return actual.length === keys.length && actual.every((key) => typeof key === "string" && keys.includes(key));
}

function invalid(): never {
  throw new Error("public_audit_requested_url_404_context_invalid");
}
