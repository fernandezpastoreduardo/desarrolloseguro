import { normalizeHostname } from "@desarrolloseguro/core";
import {
  PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_ATTEMPTS_V1,
  PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_OBSERVATION_ANSWERS_V1,
  type PublicAuditCaptureProxyDnsBranchV1,
  type PublicAuditCaptureProxyDnsCheckpointV1,
  type PublicAuditCaptureProxyDnsContextSetResponseV1,
  type PublicAuditCaptureProxyDnsFactsResponseV1,
  type PublicAuditCaptureProxyDnsPhaseV1,
  type PublicAuditCaptureProxyDnsReadFactsRequestV1,
  type PublicAuditCaptureProxyDnsSetContextRequestV1,
  type PublicAuditCaptureProxyDnsObservationV1,
} from "./public-audit-capture-proxy-dns-control-protocol-v1.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const BRANCHES = ["reject", "accept_withdraw"] as const;
const PHASES = ["before_consent", "rejected", "accepted", "after_withdrawal"] as const;
const CHECKPOINTS = ["initial", "after_action", "after_reload"] as const;
const INCOMPLETE_CAUSES = ["dns_metadata_unavailable", "dns_observation_limit_exceeded", "dns_resolution_blocked"] as const;
type IncompleteCause = (typeof INCOMPLETE_CAUSES)[number];
const CONFIG_INVALID = "public_audit_capture_proxy_dns_collector_config_invalid";
const CONTEXT_INVALID = "public_audit_capture_proxy_dns_collector_context_invalid";
const READ_INVALID = "public_audit_capture_proxy_dns_collector_read_invalid";

export type PublicAuditCaptureProxyDnsCollectorConfigV1 = {
  analysisId: string;
  runId: string;
  requestId: string;
  branch: PublicAuditCaptureProxyDnsBranchV1;
  maxAttempts: number;
};

export type PublicAuditCaptureProxyDnsResolutionAttemptV1 = Readonly<{
  localSequence: number;
  contextSequence: number;
  branch: PublicAuditCaptureProxyDnsBranchV1;
  phase: PublicAuditCaptureProxyDnsPhaseV1;
  checkpoint: PublicAuditCaptureProxyDnsCheckpointV1;
  hostname: string;
}>;

type ContextSnapshot = Pick<
  PublicAuditCaptureProxyDnsResolutionAttemptV1,
  "contextSequence" | "branch" | "phase" | "checkpoint"
>;

type ResolutionObservation = Omit<PublicAuditCaptureProxyDnsObservationV1, "localSequence" | "contextSequence" | "branch" | "phase" | "checkpoint">;

type Collector = {
  setContext(request: PublicAuditCaptureProxyDnsSetContextRequestV1): PublicAuditCaptureProxyDnsContextSetResponseV1;
  beginResolution(hostname: string): PublicAuditCaptureProxyDnsResolutionAttemptV1 | null;
  completeResolution(attempt: PublicAuditCaptureProxyDnsResolutionAttemptV1, observation: unknown): boolean;
  readFacts(request: PublicAuditCaptureProxyDnsReadFactsRequestV1): PublicAuditCaptureProxyDnsFactsResponseV1;
};

/** Creates the public-capture-only bounded DNS collector used by loopback control callbacks. */
export function createPublicAuditCaptureProxyDnsCollectorV1(
  config: PublicAuditCaptureProxyDnsCollectorConfigV1,
): Collector {
  validateConfig(config);

  let context: ContextSnapshot | null = null;
  let attemptsConsumed = 0;
  let incompleteCause: IncompleteCause | null = null;
  let factsRead = false;
  const pending = new WeakMap<object, ContextSnapshot>();
  const completedAttempts = new WeakSet<object>();
  const observations: PublicAuditCaptureProxyDnsObservationV1[] = [];

  const markIncomplete = (cause: IncompleteCause): void => {
    incompleteCause ??= cause;
  };

  return {
    setContext(request) {
      try {
        if (factsRead) throw new Error(CONTEXT_INVALID);
        validateContextRequest(request, config, context);
      } catch {
        markIncomplete("dns_metadata_unavailable");
        throw new Error(CONTEXT_INVALID);
      }
      context = {
        contextSequence: request.contextSequence,
        branch: request.branch,
        phase: request.phase,
        checkpoint: request.checkpoint,
      };
      return {
        protocolVersion: 1,
        kind: "context_set",
        analysisId: config.analysisId,
        runId: config.runId,
        requestId: config.requestId,
        branch: request.branch,
        phase: request.phase,
        checkpoint: request.checkpoint,
        contextSequence: request.contextSequence,
        status: "accepted",
      };
    },

    beginResolution(hostname) {
      if (factsRead || !context) {
        markIncomplete("dns_metadata_unavailable");
        return null;
      }
      if (attemptsConsumed >= config.maxAttempts) {
        markIncomplete("dns_observation_limit_exceeded");
        return null;
      }

      let canonicalHostname: string;
      try {
        canonicalHostname = normalizeHostname(hostname);
      } catch {
        markIncomplete("dns_metadata_unavailable");
        return null;
      }
      if (canonicalHostname !== hostname) {
        markIncomplete("dns_metadata_unavailable");
        return null;
      }

      attemptsConsumed += 1;
      const attempt = Object.freeze({
        localSequence: attemptsConsumed,
        contextSequence: context.contextSequence,
        branch: context.branch,
        phase: context.phase,
        checkpoint: context.checkpoint,
        hostname: canonicalHostname,
      });
      pending.set(attempt, context);
      return attempt;
    },

    completeResolution(attempt, input) {
      if (factsRead || completedAttempts.has(attempt)) {
        markIncomplete("dns_metadata_unavailable");
        return false;
      }
      const snapshot = pending.get(attempt);
      if (!snapshot) {
        markIncomplete("dns_metadata_unavailable");
        return false;
      }
      pending.delete(attempt);
      completedAttempts.add(attempt);

      const incompleteObservationCause = parseIncompleteObservation(input, attempt.hostname);
      if (incompleteObservationCause) {
        markIncomplete(incompleteObservationCause);
        return false;
      }

      const parsed = parseObservation(input, attempt.hostname);
      if (!parsed) {
        if (isOverAnswerLimit(input)) markIncomplete("dns_observation_limit_exceeded");
        else markIncomplete("dns_metadata_unavailable");
        return false;
      }

      observations.push({
        localSequence: attempt.localSequence,
        contextSequence: snapshot.contextSequence,
        phase: snapshot.phase,
        checkpoint: snapshot.checkpoint,
        hostname: parsed.hostname,
        status: parsed.status,
        aRecordCount: parsed.aRecordCount,
        aaaaRecordCount: parsed.aaaaRecordCount,
        addressClass: parsed.addressClass,
        authorization: parsed.authorization,
      });
      return true;
    },

    readFacts(request) {
      if (factsRead || !matchesReadRequest(request, config)) throw new Error(READ_INVALID);
      factsRead = true;
      if (pendingCountGuard(attemptsConsumed, observations.length)) markIncomplete("dns_metadata_unavailable");
      return {
        protocolVersion: 1,
        kind: "dns_facts",
        analysisId: config.analysisId,
        runId: config.runId,
        requestId: config.requestId,
        branch: config.branch,
        status: incompleteCause === null ? "complete" : "incomplete",
        causeCode: incompleteCause,
        attemptsConsumed,
        observations: observations.slice().sort((left, right) => left.localSequence - right.localSequence),
      };
    },
  };
}

function validateConfig(config: PublicAuditCaptureProxyDnsCollectorConfigV1): void {
  if (!isRecord(config) || !hasExactKeys(config, ["analysisId", "runId", "requestId", "branch", "maxAttempts"]) ||
      !isUuid(config.analysisId) || !isUuid(config.runId) || !isUuid(config.requestId) ||
      config.analysisId === config.runId || config.analysisId === config.requestId || config.runId === config.requestId ||
      !isOneOf(config.branch, BRANCHES) || !isIntegerInRange(config.maxAttempts, 1, PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_ATTEMPTS_V1)) {
    throw new Error(CONFIG_INVALID);
  }
}

function validateContextRequest(
  input: PublicAuditCaptureProxyDnsSetContextRequestV1,
  config: PublicAuditCaptureProxyDnsCollectorConfigV1,
  previous: ContextSnapshot | null,
): void {
  if (!isRecord(input) || !hasExactKeys(input, [
    "protocolVersion", "kind", "analysisId", "runId", "requestId", "branch", "phase", "checkpoint", "contextSequence",
  ]) || input.protocolVersion !== 1 || input.kind !== "set_context" ||
      input.analysisId !== config.analysisId || input.runId !== config.runId || input.requestId !== config.requestId ||
      input.branch !== config.branch || !isOneOf(input.phase, PHASES) || !isOneOf(input.checkpoint, CHECKPOINTS) ||
      !isIntegerInRange(input.contextSequence, 1, 5)) {
    throw new Error(CONTEXT_INVALID);
  }
  const expected = legalContext(config.branch, input.contextSequence);
  if (!expected || expected.phase !== input.phase || expected.checkpoint !== input.checkpoint ||
      (previous === null ? input.contextSequence !== 1 : input.contextSequence !== previous.contextSequence + 1)) {
    throw new Error(CONTEXT_INVALID);
  }
}

function legalContext(
  branch: PublicAuditCaptureProxyDnsBranchV1,
  sequence: number,
): { phase: PublicAuditCaptureProxyDnsPhaseV1; checkpoint: PublicAuditCaptureProxyDnsCheckpointV1 } | null {
  const steps = branch === "reject"
    ? [
      { phase: "before_consent", checkpoint: "initial" },
      { phase: "rejected", checkpoint: "after_action" },
    ] as const
    : [
      { phase: "before_consent", checkpoint: "initial" },
      { phase: "accepted", checkpoint: "after_action" },
      { phase: "accepted", checkpoint: "after_reload" },
      { phase: "after_withdrawal", checkpoint: "after_action" },
      { phase: "after_withdrawal", checkpoint: "after_reload" },
    ] as const;
  return steps[sequence - 1] ?? null;
}

function matchesReadRequest(
  input: PublicAuditCaptureProxyDnsReadFactsRequestV1,
  config: PublicAuditCaptureProxyDnsCollectorConfigV1,
): boolean {
  return isRecord(input) && hasExactKeys(input, ["protocolVersion", "kind", "analysisId", "runId", "requestId"]) &&
    input.protocolVersion === 1 && input.kind === "read_dns_facts" && input.analysisId === config.analysisId &&
    input.runId === config.runId && input.requestId === config.requestId;
}

function parseObservation(input: unknown, expectedHostname: string): ResolutionObservation | null {
  if (!isRecord(input) || !hasExactKeys(input, [
    "hostname", "status", "aRecordCount", "aaaaRecordCount", "addressClass", "authorization",
  ]) || !isCanonicalHostname(input.hostname) || input.hostname !== expectedHostname ||
      !isOneOf(input.status, ["resolved", "resolution_failed"]) ||
      !isOneOf(input.addressClass, ["all_public", "contains_non_public", "unknown"]) ||
      !isOneOf(input.authorization, ["authorized", "blocked", "unknown"])) return null;

  if (input.status === "resolution_failed") {
    if (input.aRecordCount !== null || input.aaaaRecordCount !== null ||
        input.addressClass !== "unknown" || input.authorization !== "unknown") return null;
  } else {
    if (!isIntegerInRange(input.aRecordCount, 0, Number.MAX_SAFE_INTEGER) ||
        !isIntegerInRange(input.aaaaRecordCount, 0, Number.MAX_SAFE_INTEGER) ||
        input.aRecordCount + input.aaaaRecordCount < 1 || input.authorization === "unknown") return null;
    if (input.aRecordCount + input.aaaaRecordCount > PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_OBSERVATION_ANSWERS_V1) {
      return null;
    }
  }

  return {
    hostname: input.hostname,
    status: input.status,
    aRecordCount: input.aRecordCount as number | null,
    aaaaRecordCount: input.aaaaRecordCount as number | null,
    addressClass: input.addressClass,
    authorization: input.authorization,
  };
}

function parseIncompleteObservation(input: unknown, expectedHostname: string): IncompleteCause | null {
  if (!isRecord(input) || !hasExactKeys(input, ["hostname", "status", "causeCode"]) ||
      !isCanonicalHostname(input.hostname) || input.hostname !== expectedHostname || input.status !== "incomplete" ||
      !isOneOf(input.causeCode, INCOMPLETE_CAUSES)) return null;
  return input.causeCode;
}

function isOverAnswerLimit(input: unknown): boolean {
  if (!isRecord(input) || !hasExactKeys(input, [
    "hostname", "status", "aRecordCount", "aaaaRecordCount", "addressClass", "authorization",
  ]) || input.status !== "resolved" || !isIntegerInRange(input.aRecordCount, 0, Number.MAX_SAFE_INTEGER) ||
      !isIntegerInRange(input.aaaaRecordCount, 0, Number.MAX_SAFE_INTEGER)) return false;
  return input.aRecordCount + input.aaaaRecordCount > PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_OBSERVATION_ANSWERS_V1;
}

function isCanonicalHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return normalizeHostname(value) === value;
  } catch {
    return false;
  }
}

function pendingCountGuard(attempts: number, completed: number): boolean {
  return completed < attempts;
}

function hasExactKeys(input: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(input).length === keys.length && keys.every((key) => Object.hasOwn(input, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function isOneOf<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === "string" && values.includes(value as T);
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
}
