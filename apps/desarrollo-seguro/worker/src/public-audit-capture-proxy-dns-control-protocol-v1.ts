import { normalizeHostname } from "@desarrolloseguro/core";

export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_PROTOCOL_VERSION_V1 = 1 as const;
export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_REQUEST_BYTES_V1 = 4 * 1024;
export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_RESPONSE_BYTES_V1 = 1024 * 1024;
export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_ATTEMPTS_V1 = 300;
export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_OBSERVATION_ANSWERS_V1 = 32;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const BRANCHES = ["reject", "accept_withdraw"] as const;
const PHASES = ["before_consent", "rejected", "accepted", "after_withdrawal"] as const;
const CHECKPOINTS = ["initial", "after_action", "after_reload"] as const;
const DNS_CAUSES = ["dns_metadata_unavailable", "dns_observation_limit_exceeded", "dns_resolution_blocked"] as const;
const INVALID_REQUEST = "public_audit_capture_proxy_dns_control_request_invalid";
const INVALID_RESPONSE = "public_audit_capture_proxy_dns_control_response_invalid";

export type PublicAuditCaptureProxyDnsBranchV1 = (typeof BRANCHES)[number];
export type PublicAuditCaptureProxyDnsPhaseV1 = (typeof PHASES)[number];
export type PublicAuditCaptureProxyDnsCheckpointV1 = (typeof CHECKPOINTS)[number];

type PublicAuditCaptureProxyDnsIdentityV1 = {
  analysisId: string;
  runId: string;
  requestId: string;
};

export type PublicAuditCaptureProxyDnsSetContextRequestV1 = PublicAuditCaptureProxyDnsIdentityV1 & {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_PROTOCOL_VERSION_V1;
  kind: "set_context";
  branch: PublicAuditCaptureProxyDnsBranchV1;
  phase: PublicAuditCaptureProxyDnsPhaseV1;
  checkpoint: PublicAuditCaptureProxyDnsCheckpointV1;
  contextSequence: number;
};

export type PublicAuditCaptureProxyDnsReadFactsRequestV1 = PublicAuditCaptureProxyDnsIdentityV1 & {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_PROTOCOL_VERSION_V1;
  kind: "read_dns_facts";
};

export type PublicAuditCaptureProxyDnsControlRequestV1 =
  | PublicAuditCaptureProxyDnsSetContextRequestV1
  | PublicAuditCaptureProxyDnsReadFactsRequestV1;

export type PublicAuditCaptureProxyDnsControlStateV1 = PublicAuditCaptureProxyDnsIdentityV1 & {
  branch: PublicAuditCaptureProxyDnsBranchV1;
  phase: PublicAuditCaptureProxyDnsPhaseV1;
  checkpoint: PublicAuditCaptureProxyDnsCheckpointV1;
  contextSequence: number;
  factsRead: boolean;
};

export type PublicAuditCaptureProxyDnsContextSetResponseV1 = PublicAuditCaptureProxyDnsIdentityV1 & {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_PROTOCOL_VERSION_V1;
  kind: "context_set";
  branch: PublicAuditCaptureProxyDnsBranchV1;
  phase: PublicAuditCaptureProxyDnsPhaseV1;
  checkpoint: PublicAuditCaptureProxyDnsCheckpointV1;
  contextSequence: number;
  status: "accepted";
};

export type PublicAuditCaptureProxyDnsObservationV1 = {
  localSequence: number;
  contextSequence: number;
  phase: PublicAuditCaptureProxyDnsPhaseV1;
  checkpoint: PublicAuditCaptureProxyDnsCheckpointV1;
  hostname: string;
  status: "resolved" | "resolution_failed";
  aRecordCount: number | null;
  aaaaRecordCount: number | null;
  addressClass: "all_public" | "contains_non_public" | "unknown";
  authorization: "authorized" | "blocked" | "unknown";
};

export type PublicAuditCaptureProxyDnsFactsResponseV1 = PublicAuditCaptureProxyDnsIdentityV1 & {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_PROTOCOL_VERSION_V1;
  kind: "dns_facts";
  branch: PublicAuditCaptureProxyDnsBranchV1;
  status: "complete" | "incomplete";
  causeCode: (typeof DNS_CAUSES)[number] | null;
  attemptsConsumed: number;
  observations: PublicAuditCaptureProxyDnsObservationV1[];
};

export type PublicAuditCaptureProxyDnsControlResponseV1 =
  | PublicAuditCaptureProxyDnsContextSetResponseV1
  | PublicAuditCaptureProxyDnsFactsResponseV1;

export type PublicAuditCaptureProxyDnsControlRequestResultV1 = {
  request: PublicAuditCaptureProxyDnsControlRequestV1;
  state: PublicAuditCaptureProxyDnsControlStateV1;
};

/** Parses one bounded LF-terminated control request and advances its branch state. */
export function parsePublicAuditCaptureProxyDnsControlRequestLineV1(
  line: string,
  previousState?: PublicAuditCaptureProxyDnsControlStateV1,
): PublicAuditCaptureProxyDnsControlRequestResultV1 {
  const input = parseJsonLine(line, PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_REQUEST_BYTES_V1, INVALID_REQUEST);
  if (!isRecord(input) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_PROTOCOL_VERSION_V1) {
    invalidRequest();
  }
  if (input.kind === "set_context") {
    const request = parseSetContextRequest(input);
    const state = advanceContext(request, previousState);
    return { request, state };
  }
  if (input.kind === "read_dns_facts") {
    const request = parseReadFactsRequest(input);
    const state = beginFactsRead(request, previousState);
    return { request, state };
  }
  return invalidRequest();
}

/** Parses one bounded response and binds it to the request/state that caused it. */
export function parsePublicAuditCaptureProxyDnsControlResponseLineV1(
  line: string,
  requestInput: PublicAuditCaptureProxyDnsControlRequestV1,
  stateInput: PublicAuditCaptureProxyDnsControlStateV1,
): PublicAuditCaptureProxyDnsControlResponseV1 {
  const input = parseJsonLine(line, PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_RESPONSE_BYTES_V1, INVALID_RESPONSE);
  const request = validateRequestObject(requestInput);
  const state = validateState(stateInput);
  if (!sameIdentity(request, state)) return invalidResponse();

  if (request.kind === "set_context") {
    if (state.factsRead || !isRecord(input) || input.kind !== "context_set" ||
        !hasExactKeys(input, [
          "protocolVersion", "kind", "analysisId", "runId", "requestId", "branch",
          "phase", "checkpoint", "contextSequence", "status",
        ]) || input.protocolVersion !== 1 || input.kind !== "context_set" || input.status !== "accepted" ||
        input.analysisId !== request.analysisId || input.runId !== request.runId || input.requestId !== request.requestId ||
        input.branch !== request.branch || input.phase !== request.phase || input.checkpoint !== request.checkpoint ||
        input.contextSequence !== request.contextSequence) return invalidResponse();
    return {
      protocolVersion: 1,
      kind: "context_set",
      analysisId: request.analysisId,
      runId: request.runId,
      requestId: request.requestId,
      branch: request.branch,
      phase: request.phase,
      checkpoint: request.checkpoint,
      contextSequence: request.contextSequence,
      status: "accepted",
    };
  }

  if (!state.factsRead || !isRecord(input) || input.kind !== "dns_facts") return invalidResponse();
  return parseFactsResponse(input, request, state);
}

function parseSetContextRequest(input: Record<string, unknown>): PublicAuditCaptureProxyDnsSetContextRequestV1 {
  if (!hasExactKeys(input, [
    "protocolVersion", "kind", "analysisId", "runId", "requestId", "branch",
    "phase", "checkpoint", "contextSequence",
  ]) || input.kind !== "set_context" || !validIdentity(input) ||
      !isOneOf(input.branch, BRANCHES) || !isOneOf(input.phase, PHASES) ||
      !isOneOf(input.checkpoint, CHECKPOINTS) || !isPositiveInteger(input.contextSequence)) {
    return invalidRequest();
  }
  return {
    protocolVersion: 1,
    kind: "set_context",
    analysisId: input.analysisId,
    runId: input.runId,
    requestId: input.requestId,
    branch: input.branch,
    phase: input.phase,
    checkpoint: input.checkpoint,
    contextSequence: input.contextSequence,
  };
}

function parseReadFactsRequest(input: Record<string, unknown>): PublicAuditCaptureProxyDnsReadFactsRequestV1 {
  if (!hasExactKeys(input, ["protocolVersion", "kind", "analysisId", "runId", "requestId"]) ||
      input.kind !== "read_dns_facts" || !validIdentity(input)) return invalidRequest();
  return {
    protocolVersion: 1,
    kind: "read_dns_facts",
    analysisId: input.analysisId,
    runId: input.runId,
    requestId: input.requestId,
  };
}

function advanceContext(
  request: PublicAuditCaptureProxyDnsSetContextRequestV1,
  previousStateInput?: PublicAuditCaptureProxyDnsControlStateV1,
): PublicAuditCaptureProxyDnsControlStateV1 {
  if (previousStateInput === undefined) {
    if (request.contextSequence !== 1 || !isInitialContext(request)) return invalidRequest();
  } else {
    const previousState = validateState(previousStateInput);
    const next = legalNextContext(previousState.branch, previousState.contextSequence);
    if (previousState.factsRead || !sameIdentity(request, previousState) ||
        request.branch !== previousState.branch || request.contextSequence !== previousState.contextSequence + 1 ||
        !next || request.phase !== next.phase || request.checkpoint !== next.checkpoint) {
      return invalidRequest();
    }
  }
  return {
    analysisId: request.analysisId,
    runId: request.runId,
    requestId: request.requestId,
    branch: request.branch,
    phase: request.phase,
    checkpoint: request.checkpoint,
    contextSequence: request.contextSequence,
    factsRead: false,
  };
}

function beginFactsRead(
  request: PublicAuditCaptureProxyDnsReadFactsRequestV1,
  previousStateInput?: PublicAuditCaptureProxyDnsControlStateV1,
): PublicAuditCaptureProxyDnsControlStateV1 {
  if (!previousStateInput) return invalidRequest();
  const previousState = validateState(previousStateInput);
  if (previousState.factsRead || !sameIdentity(request, previousState)) return invalidRequest();
  return { ...previousState, factsRead: true };
}

function legalNextContext(
  branch: PublicAuditCaptureProxyDnsBranchV1,
  currentSequence: number,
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
  return steps[currentSequence] ?? null;
}

function isInitialContext(request: PublicAuditCaptureProxyDnsSetContextRequestV1): boolean {
  return request.phase === "before_consent" && request.checkpoint === "initial" &&
    isOneOf(request.branch, BRANCHES);
}

function parseFactsResponse(
  input: Record<string, unknown>,
  request: PublicAuditCaptureProxyDnsReadFactsRequestV1,
  state: PublicAuditCaptureProxyDnsControlStateV1,
): PublicAuditCaptureProxyDnsFactsResponseV1 {
  if (!hasExactKeys(input, [
    "protocolVersion", "kind", "analysisId", "runId", "requestId", "branch",
    "status", "causeCode", "attemptsConsumed", "observations",
  ]) || input.protocolVersion !== 1 || input.kind !== "dns_facts" ||
      input.analysisId !== request.analysisId || input.runId !== request.runId || input.requestId !== request.requestId ||
      input.branch !== state.branch || !isOneOf(input.branch, BRANCHES) ||
      !isOneOf(input.status, ["complete", "incomplete"]) ||
      !(input.causeCode === null || isOneOf(input.causeCode, DNS_CAUSES)) ||
      !isIntegerInRange(input.attemptsConsumed, 0, PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_ATTEMPTS_V1) ||
      !Array.isArray(input.observations) || input.observations.length > input.attemptsConsumed ||
      input.observations.length > PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_ATTEMPTS_V1) {
    return invalidResponse();
  }

  if (input.status === "complete"
      ? input.causeCode !== null || input.observations.length !== input.attemptsConsumed
      : input.causeCode === null) return invalidResponse();

  const observations: PublicAuditCaptureProxyDnsObservationV1[] = [];
  let previousLocalSequence = 0;
  let previousContextSequence = 0;
  for (const rawObservation of input.observations) {
    const observation = parseObservation(rawObservation, input.branch, state);
    if (observation.localSequence <= previousLocalSequence ||
        observation.localSequence > input.attemptsConsumed ||
        observation.contextSequence < previousContextSequence) return invalidResponse();
    previousLocalSequence = observation.localSequence;
    previousContextSequence = observation.contextSequence;
    observations.push(observation);
  }

  return {
    protocolVersion: 1,
    kind: "dns_facts",
    analysisId: request.analysisId,
    runId: request.runId,
    requestId: request.requestId,
    branch: state.branch,
    status: input.status,
    causeCode: input.causeCode as PublicAuditCaptureProxyDnsFactsResponseV1["causeCode"],
    attemptsConsumed: input.attemptsConsumed,
    observations,
  };
}

function parseObservation(
  input: unknown,
  branch: PublicAuditCaptureProxyDnsBranchV1,
  state: PublicAuditCaptureProxyDnsControlStateV1,
): PublicAuditCaptureProxyDnsObservationV1 {
  if (!isRecord(input) || !hasExactKeys(input, [
    "localSequence", "contextSequence", "phase", "checkpoint", "hostname", "status",
    "aRecordCount", "aaaaRecordCount", "addressClass", "authorization",
  ]) || !isPositiveInteger(input.localSequence) || !isPositiveInteger(input.contextSequence) ||
      input.contextSequence > state.contextSequence || !isOneOf(input.phase, PHASES) ||
      !isOneOf(input.checkpoint, CHECKPOINTS) ||
      !isCanonicalHostname(input.hostname) || !isOneOf(input.status, ["resolved", "resolution_failed"]) ||
      !isOneOf(input.addressClass, ["all_public", "contains_non_public", "unknown"]) ||
      !isOneOf(input.authorization, ["authorized", "blocked", "unknown"]) ||
      !contextMatchesAtSequence(branch, input.phase, input.checkpoint, input.contextSequence)) return invalidResponse();

  if (input.status === "resolved") {
    if (!isIntegerInRange(input.aRecordCount, 0, PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_OBSERVATION_ANSWERS_V1) ||
        !isIntegerInRange(input.aaaaRecordCount, 0, PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_OBSERVATION_ANSWERS_V1) ||
        input.aRecordCount + input.aaaaRecordCount < 1 ||
        input.aRecordCount + input.aaaaRecordCount > PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_OBSERVATION_ANSWERS_V1 ||
        input.authorization === "unknown") return invalidResponse();
  } else if (input.aRecordCount !== null || input.aaaaRecordCount !== null ||
      input.addressClass !== "unknown" || input.authorization !== "unknown") {
    return invalidResponse();
  }

  return {
    localSequence: input.localSequence,
    contextSequence: input.contextSequence,
    phase: input.phase,
    checkpoint: input.checkpoint,
    hostname: input.hostname,
    status: input.status,
    aRecordCount: input.aRecordCount as number | null,
    aaaaRecordCount: input.aaaaRecordCount as number | null,
    addressClass: input.addressClass,
    authorization: input.authorization,
  };
}

function contextMatchesAtSequence(
  branch: PublicAuditCaptureProxyDnsBranchV1,
  phase: PublicAuditCaptureProxyDnsPhaseV1,
  checkpoint: PublicAuditCaptureProxyDnsCheckpointV1,
  contextSequence: number,
): boolean {
  const context = legalContextAt(branch, contextSequence);
  return context !== null && context.phase === phase && context.checkpoint === checkpoint;
}

function validateRequestObject(
  input: PublicAuditCaptureProxyDnsControlRequestV1,
): PublicAuditCaptureProxyDnsControlRequestV1 {
  if (!isRecord(input) || input.protocolVersion !== 1) return invalidResponse();
  return input.kind === "set_context" ? parseSetContextRequest(input) : parseReadFactsRequest(input);
}

function validateState(input: PublicAuditCaptureProxyDnsControlStateV1): PublicAuditCaptureProxyDnsControlStateV1 {
  if (!isRecord(input) || !hasExactKeys(input, [
    "analysisId", "runId", "requestId", "branch", "phase", "checkpoint", "contextSequence", "factsRead",
  ]) || !validIdentity(input) || !isOneOf(input.branch, BRANCHES) ||
      !isOneOf(input.phase, PHASES) || !isOneOf(input.checkpoint, CHECKPOINTS) ||
      !isPositiveInteger(input.contextSequence) || typeof input.factsRead !== "boolean" ||
      !stateMatchesContext(input)) return invalidResponse();
  return input;
}

function stateMatchesContext(input: Record<string, unknown>): boolean {
  const context = legalContextAt(input.branch as PublicAuditCaptureProxyDnsBranchV1, input.contextSequence as number);
  return context !== null && context.phase === input.phase && context.checkpoint === input.checkpoint;
}

function legalContextAt(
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
  return sequence >= 1 ? steps[sequence - 1] ?? null : null;
}

function sameIdentity(
  left: PublicAuditCaptureProxyDnsIdentityV1,
  right: PublicAuditCaptureProxyDnsIdentityV1,
): boolean {
  return left.analysisId === right.analysisId && left.runId === right.runId && left.requestId === right.requestId;
}

function validIdentity(input: Record<string, unknown>): input is Record<string, unknown> & PublicAuditCaptureProxyDnsIdentityV1 {
  return isUuid(input.analysisId) && isUuid(input.runId) && isUuid(input.requestId) &&
    input.analysisId !== input.runId && input.analysisId !== input.requestId && input.runId !== input.requestId;
}

function isCanonicalHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return normalizeHostname(value) === value;
  } catch {
    return false;
  }
}

function parseJsonLine(line: string, maximumBytes: number, errorCode: string): unknown {
  if (typeof line !== "string" || Buffer.byteLength(line, "utf8") < 2 ||
      Buffer.byteLength(line, "utf8") > maximumBytes || !line.endsWith("\n") ||
      line.includes("\r") || line.slice(0, -1).includes("\n")) {
    throw new Error(errorCode);
  }
  try {
    return JSON.parse(line.slice(0, -1)) as unknown;
  } catch {
    throw new Error(errorCode);
  }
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

function isPositiveInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1;
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
}

function invalidRequest(): never {
  throw new Error(INVALID_REQUEST);
}

function invalidResponse(): never {
  throw new Error(INVALID_RESPONSE);
}
