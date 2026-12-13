export const PUBLIC_AUDIT_CAPTURE_FRAME_PROTOCOL_VERSION_V2 = 2 as const;
export const PUBLIC_AUDIT_CAPTURE_FRAME_HEADER_MAX_BYTES_V2 = 4_096;
export const PUBLIC_AUDIT_CAPTURE_FRAME_PAYLOAD_MAX_BYTES_V2 = 524_288;

export const PUBLIC_AUDIT_CAPTURE_FRAME_KINDS_V2 = [
  "start", "ready", "capture_checkpoint", "budget_reserve", "budget_grant", "consent_prompt",
  "consent_image", "consent_decision", "consent_action_result", "checkpoint_fact", "checkpoint_complete", "close", "closed", "abort", "error",
] as const;

export type PublicAuditCaptureFrameKindV2 = (typeof PUBLIC_AUDIT_CAPTURE_FRAME_KINDS_V2)[number];
export type PublicAuditCaptureFrameAttributionV2 = {
  branch: "reject" | "accept_withdraw";
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal";
  checkpoint: "initial" | "after_action" | "after_reload";
};

export type PublicAuditCaptureFrameIdentityV2 = {
  analysisId: string;
  runId: string;
  requestId: string;
};

export const PUBLIC_AUDIT_CAPTURE_CONSENT_ACTION_CAUSES_V2 = [
  "consent_capture_unavailable", "consent_capture_budget_exceeded", "consent_capture_image_invalid",
  "consent_capture_ax_limit", "consent_prompt_candidate_limit", "consent_prompt_control_limit",
  "consent_prompt_name_limit", "consent_prompt_bytes_limit", "consent_prompt_control_character",
  "consent_decision_unavailable", "consent_decision_unconfirmed", "consent_decision_invalid",
  "consent_control_stale", "consent_control_not_actionable", "consent_action_cancelled",
  "consent_action_timeout", "consent_action_outcome_uncertain", "capture_budget_exceeded",
  "capture_timeout", "capture_observation_incomplete",
] as const;
export type PublicAuditCaptureConsentActionCauseV2 =
  (typeof PUBLIC_AUDIT_CAPTURE_CONSENT_ACTION_CAUSES_V2)[number];
export type PublicAuditCaptureConsentActionResultMetadataV2 = {
  promptId: string;
  requiredIntent: "reject_all" | "reject_optional" | "accept_all" | "withdraw";
  outcome: "applied" | "not_applied" | "uncertain";
  causeCode: PublicAuditCaptureConsentActionCauseV2 | null;
};

export type PublicAuditCaptureFrameHeaderV2 = {
  protocolVersion: 2;
  kind: PublicAuditCaptureFrameKindV2;
  sequence: number;
  payloadBytes: number;
  identity: PublicAuditCaptureFrameIdentityV2;
  attribution: PublicAuditCaptureFrameAttributionV2 | null;
  metadata: Record<string, unknown>;
};

export type PublicAuditCaptureFrameV2 = PublicAuditCaptureFrameHeaderV2 & {
  payload: Uint8Array;
};

export type PublicAuditCaptureFrameDecoderV2 = {
  push(chunk: Uint8Array): PublicAuditCaptureFrameReadV2;
  finish(): void;
};

export type PublicAuditCaptureFrameReadV2 = {
  frame: PublicAuditCaptureFrameV2 | null;
  consumedBytes: number;
  remainder: Uint8Array;
};

const HEADER_KEYS = ["protocolVersion", "kind", "sequence", "payloadBytes", "identity", "attribution", "metadata"];
const IDENTITY_KEYS = ["analysisId", "runId", "requestId"];
const ATTRIBUTION_KEYS = ["branch", "phase", "checkpoint"];
const NULL_ATTRIBUTION_KINDS = new Set<PublicAuditCaptureFrameKindV2>([
  "start", "ready", "close", "closed", "abort", "error",
]);
const PAYLOAD_KINDS = new Set<PublicAuditCaptureFrameKindV2>([
  "consent_prompt", "consent_image", "checkpoint_fact",
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const CAUSE_CODES = new Set([
  "capture_protocol_failed", "capture_budget_exceeded", "capture_timeout", "capture_observation_incomplete",
  "capture_cleanup_failed", "dns_metadata_unavailable", "dns_observation_limit_exceeded", "dns_resolution_blocked",
  "tls_metadata_unavailable", "tls_validation_failed", "http_metadata_unavailable",
  "redirect_metadata_inconsistent", "headers_metadata_unavailable", "required_evidence_missing",
  "observer_result_invalid", ...PUBLIC_AUDIT_CAPTURE_CONSENT_ACTION_CAUSES_V2,
]);
const SOURCES = new Set([
  "network", "dns", "tls", "headers", "navigation", "payload", "cookie", "storage", "websocket", "beacon",
  "iframe", "deferred_script", "form", "consent",
]);
const ATTRIBUTIONS: readonly PublicAuditCaptureFrameAttributionV2[] = [
  { branch: "reject", phase: "before_consent", checkpoint: "initial" },
  { branch: "reject", phase: "rejected", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "accepted", checkpoint: "after_reload" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_action" },
  { branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_reload" },
];
const JSON_DECODER = new TextDecoder("utf-8", { fatal: true });
const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Encodes one complete frame as uint32 BE header length + JSON header + payload. */
export function encodePublicAuditCaptureFrameV2(input: PublicAuditCaptureFrameV2): Buffer {
  try {
    if (!isPlainRecord(input) || !hasExactKeys(input, [...HEADER_KEYS, "payload"]) ||
        !(input.payload instanceof Uint8Array)) invalid();
    const header = parseFrameHeader({
      protocolVersion: input.protocolVersion,
      kind: input.kind,
      sequence: input.sequence,
      payloadBytes: input.payloadBytes,
      identity: input.identity,
      attribution: input.attribution,
      metadata: input.metadata,
    });
    validatePayload(header, input.payload);
    const headerBytes = Buffer.from(JSON.stringify(header), "utf8");
    if (headerBytes.byteLength < 1 || headerBytes.byteLength > PUBLIC_AUDIT_CAPTURE_FRAME_HEADER_MAX_BYTES_V2) invalid();
    const frame = Buffer.allocUnsafe(4 + headerBytes.byteLength + input.payload.byteLength);
    frame.writeUInt32BE(headerBytes.byteLength, 0);
    headerBytes.copy(frame, 4);
    Buffer.from(input.payload.buffer, input.payload.byteOffset, input.payload.byteLength)
      .copy(frame, 4 + headerBytes.byteLength);
    return frame;
  } catch {
    throw new Error("public_audit_capture_frame_v2_invalid");
  }
}

/** Creates an incremental decoder that authorizes a validated header before payload allocation/copy. */
export function createPublicAuditCaptureFrameDecoderV2(options: {
  authorize(header: PublicAuditCaptureFrameHeaderV2, encodedHeaderBytes: number): boolean;
}): PublicAuditCaptureFrameDecoderV2 {
  if (!options || typeof options.authorize !== "function") invalid();
  let prefix = Buffer.alloc(4);
  let prefixBytes = 0;
  let headerBytes: Buffer | null = null;
  let headerLength = 0;
  let headerOffset = 0;
  let pendingHeader: PublicAuditCaptureFrameHeaderV2 | null = null;
  let payload: Buffer | null = null;
  let payloadOffset = 0;

  const reset = (): void => {
    prefix = Buffer.alloc(4);
    prefixBytes = 0;
    headerBytes = null;
    headerLength = 0;
    headerOffset = 0;
    pendingHeader = null;
    payload = null;
    payloadOffset = 0;
  };

  const emit = (): PublicAuditCaptureFrameV2 => {
    if (!pendingHeader || !payload || payloadOffset !== pendingHeader.payloadBytes) invalid();
    const frame = { ...pendingHeader, payload };
    reset();
    return frame;
  };

  return {
    push(chunk): PublicAuditCaptureFrameReadV2 {
      try {
        if (!(chunk instanceof Uint8Array)) invalid();
        let offset = 0;
        while (offset < chunk.byteLength) {
          if (prefixBytes < 4) {
            const count = Math.min(4 - prefixBytes, chunk.byteLength - offset);
            Buffer.from(chunk.buffer, chunk.byteOffset + offset, count).copy(prefix, prefixBytes);
            prefixBytes += count;
            offset += count;
            if (prefixBytes < 4) continue;
            headerLength = prefix.readUInt32BE(0);
            if (headerLength < 1 || headerLength > PUBLIC_AUDIT_CAPTURE_FRAME_HEADER_MAX_BYTES_V2) invalid();
            headerBytes = Buffer.allocUnsafe(headerLength);
          }

          if (headerOffset < headerLength) {
            const count = Math.min(headerLength - headerOffset, chunk.byteLength - offset);
            Buffer.from(chunk.buffer, chunk.byteOffset + offset, count).copy(headerBytes!, headerOffset);
            headerOffset += count;
            offset += count;
            if (headerOffset < headerLength) continue;
            pendingHeader = parseFrameHeader(parseHeaderJson(headerBytes!));
            if (!options.authorize(deepFreeze(pendingHeader), headerLength)) invalid();
            payload = Buffer.alloc(pendingHeader.payloadBytes);
            if (pendingHeader.payloadBytes === 0) {
              validatePayload(pendingHeader, payload);
              const frame = emit();
              return { frame, consumedBytes: offset, remainder: viewRemainder(chunk, offset) };
            }
          }

          const bytesNeeded = pendingHeader!.payloadBytes - payloadOffset;
          const count = Math.min(bytesNeeded, chunk.byteLength - offset);
          Buffer.from(chunk.buffer, chunk.byteOffset + offset, count).copy(payload!, payloadOffset);
          payloadOffset += count;
          offset += count;
          if (payloadOffset === pendingHeader!.payloadBytes) {
            validatePayload(pendingHeader!, payload!);
            const frame = emit();
            return { frame, consumedBytes: offset, remainder: viewRemainder(chunk, offset) };
          }
        }
        return { frame: null, consumedBytes: offset, remainder: viewRemainder(chunk, offset) };
      } catch {
        reset();
        throw new Error("public_audit_capture_frame_v2_invalid");
      }
    },
    finish(): void {
      if (prefixBytes !== 0 || headerBytes !== null || pendingHeader !== null || payload !== null) {
        reset();
        invalid();
      }
    },
  };
}

function parseFrameHeader(input: unknown): PublicAuditCaptureFrameHeaderV2 {
  if (!isPlainRecord(input) || !hasExactKeys(input, HEADER_KEYS) || input.protocolVersion !== 2 ||
      !isOneOf(PUBLIC_AUDIT_CAPTURE_FRAME_KINDS_V2, input.kind) || !isPositiveSafeInteger(input.sequence) ||
      !isSafeIntegerInRange(input.payloadBytes, 0, PUBLIC_AUDIT_CAPTURE_FRAME_PAYLOAD_MAX_BYTES_V2)) invalid();
  const identity = parseIdentity(input.identity);
  const attribution = parseAttribution(input.attribution, input.kind);
  const metadata = parseMetadata(input.kind, input.metadata, attribution);
  validatePayloadLength(input.kind, input.payloadBytes);
  return {
    protocolVersion: 2,
    kind: input.kind,
    sequence: input.sequence,
    payloadBytes: input.payloadBytes,
    identity,
    attribution,
    metadata,
  };
}

function parseIdentity(input: unknown): PublicAuditCaptureFrameIdentityV2 {
  if (!isPlainRecord(input) || !hasExactKeys(input, IDENTITY_KEYS) ||
      !isUuid(input.analysisId) || !isUuid(input.runId) || !isUuid(input.requestId) ||
      new Set([input.analysisId, input.runId, input.requestId]).size !== 3) invalid();
  return { analysisId: input.analysisId, runId: input.runId, requestId: input.requestId };
}

function parseAttribution(
  input: unknown,
  kind: PublicAuditCaptureFrameKindV2,
): PublicAuditCaptureFrameAttributionV2 | null {
  if (NULL_ATTRIBUTION_KINDS.has(kind)) {
    if (input !== null) invalid();
    return null;
  }
  if (!isPlainRecord(input) || !hasExactKeys(input, ATTRIBUTION_KEYS) ||
      !isOneOf(["reject", "accept_withdraw"] as const, input.branch) ||
      !isOneOf(["before_consent", "rejected", "accepted", "after_withdrawal"] as const, input.phase) ||
      !isOneOf(["initial", "after_action", "after_reload"] as const, input.checkpoint)) invalid();
  const attribution = input as PublicAuditCaptureFrameAttributionV2;
  if (!ATTRIBUTIONS.some((row) => sameAttribution(row, attribution))) invalid();
  return { branch: attribution.branch, phase: attribution.phase, checkpoint: attribution.checkpoint };
}

function parseMetadata(
  kind: PublicAuditCaptureFrameKindV2,
  input: unknown,
  attribution: PublicAuditCaptureFrameAttributionV2 | null,
): Record<string, unknown> {
  if (!isPlainRecord(input)) invalid();
  const keys = metadataKeys(kind);
  if (!hasExactKeys(input, keys)) invalid();
  switch (kind) {
    case "start":
      if (!isNonEmptyString(input.requestedHostname) || !isNonEmptyString(input.targetUrl) ||
          Buffer.byteLength(input.targetUrl, "utf8") > 2_048 || !isFiniteNonNegative(input.deadlineAt) ||
          !isNonEmptyString(input.proxyUrl) || !isNonEmptyString(input.profileVersion) ||
          !isOneOf(["reject", "accept_withdraw"] as const, input.branch)) invalid();
      break;
    case "ready":
    case "close":
    case "closed":
      break;
    case "capture_checkpoint":
      if (!isSafeIntegerInRange(input.checkpointIndex, 0, 6) ||
          !attribution || !sameAttribution(ATTRIBUTIONS[input.checkpointIndex]!, attribution)) invalid();
      break;
    case "budget_reserve":
      if (!isSafeIntegerInRange(input.byteLength, 1, PUBLIC_AUDIT_CAPTURE_FRAME_PAYLOAD_MAX_BYTES_V2) ||
          !isOneOf(["captured_evidence", "sanitized_bundle", "retry_copy"] as const, input.purpose)) invalid();
      break;
    case "budget_grant":
      if (!isPositiveSafeInteger(input.requestSequence) || !isOneOf(["granted", "rejected"] as const, input.decision) ||
          !(input.causeCode === null || input.causeCode === "capture_budget_exceeded") ||
          (input.decision === "granted") !== (input.causeCode === null)) invalid();
      break;
    case "consent_prompt":
      if (!isUuid(input.promptId) ||
          !isOneOf(["reject_all", "reject_optional", "accept_all", "withdraw"] as const, input.requiredIntent) ||
          !isPositiveSafeInteger(input.width) || !isPositiveSafeInteger(input.height) ||
          !isSafeIntegerInRange(input.controlCount, 0, Number.MAX_SAFE_INTEGER) ||
          typeof input.imageAvailable !== "boolean") invalid();
      break;
    case "consent_image":
      if (!isUuid(input.promptId) || input.mediaType !== "image/png") invalid();
      break;
    case "consent_decision":
      if (!isUuid(input.promptId) ||
          !isOneOf(["confirmed", "not_found", "ambiguous"] as const, input.bannerStatus) ||
          !isOneOf(["reject_all", "reject_optional", "accept_all", "withdraw", "none"] as const, input.intent) ||
          !isOneOf(["confirmed", "uncertain"] as const, input.certainty) ||
          !(input.controlRef === null || isNonEmptyString(input.controlRef))) invalid();
      break;
    case "consent_action_result":
      if (!isUuid(input.promptId) || !isOneOf(["reject_all", "reject_optional", "accept_all", "withdraw"] as const, input.requiredIntent) ||
          !isOneOf(["applied", "not_applied", "uncertain"] as const, input.outcome) ||
          !(input.causeCode === null || isOneOf(PUBLIC_AUDIT_CAPTURE_CONSENT_ACTION_CAUSES_V2, input.causeCode)) ||
          ((input.outcome === "applied") !== (input.causeCode === null))) invalid();
      break;
    case "checkpoint_fact":
      if (!isOneOf([...SOURCES] as const, input.source) || !isPositiveSafeInteger(input.factSequence)) invalid();
      break;
    case "checkpoint_complete":
      if (!isOneOf(["complete", "incomplete"] as const, input.status) ||
          !(input.causeCode === null || isOneOf([...CAUSE_CODES] as const, input.causeCode)) ||
          (input.status === "complete") !== (input.causeCode === null) || !isCounts(input.counts) ||
          !isSourceCoverage(input.sourceCoverage)) invalid();
      if (input.status === "complete" && [...SOURCES].some((source) =>
        (input.sourceCoverage as Record<string, { status: "complete" | "incomplete" }>)[source]!.status !== "complete")) invalid();
      break;
    case "abort":
    case "error":
      if (!isOneOf([
        "capture_protocol_failed", "capture_budget_exceeded", "capture_timeout", "capture_observation_incomplete",
        "capture_cleanup_failed",
      ] as const, input.causeCode)) invalid();
      break;
  }
  return structuredClone(input);
}

function metadataKeys(kind: PublicAuditCaptureFrameKindV2): readonly string[] {
  switch (kind) {
    case "start": return ["requestedHostname", "targetUrl", "deadlineAt", "proxyUrl", "profileVersion", "branch"];
    case "ready":
    case "close":
    case "closed": return [];
    case "capture_checkpoint": return ["checkpointIndex"];
    case "budget_reserve": return ["byteLength", "purpose"];
    case "budget_grant": return ["requestSequence", "decision", "causeCode"];
    case "consent_prompt": return ["promptId", "requiredIntent", "width", "height", "controlCount", "imageAvailable"];
    case "consent_image": return ["promptId", "mediaType"];
    case "consent_decision": return ["promptId", "bannerStatus", "intent", "certainty", "controlRef"];
    case "consent_action_result": return ["promptId", "requiredIntent", "outcome", "causeCode"];
    case "checkpoint_fact": return ["source", "factSequence"];
    case "checkpoint_complete": return ["status", "causeCode", "counts", "sourceCoverage"];
    case "abort":
    case "error": return ["causeCode"];
  }
}

function validatePayloadLength(kind: PublicAuditCaptureFrameKindV2, payloadBytes: number): void {
  if (PAYLOAD_KINDS.has(kind) ? payloadBytes < 1 : payloadBytes !== 0) invalid();
}

function validatePayload(header: PublicAuditCaptureFrameHeaderV2, payload: Uint8Array): void {
  if (payload.byteLength !== header.payloadBytes) invalid();
  if (header.kind === "consent_image") {
    if (payload.byteLength < PNG_SIGNATURE.byteLength ||
        PNG_SIGNATURE.some((byte, index) => payload[index] !== byte)) invalid();
    return;
  }
  if (header.kind === "consent_prompt" || header.kind === "checkpoint_fact") {
    const value = parseJsonObject(payload);
    if (!isPlainRecord(value)) invalid();
  }
}

function parseHeaderJson(bytes: Uint8Array): unknown {
  let text: string;
  try { text = JSON_DECODER.decode(bytes); } catch { return invalid(); }
  const value = parseJson(text);
  if (!isPlainRecord(value)) invalid();
  return value;
}

function parseJsonObject(bytes: Uint8Array): unknown {
  try {
    const text = JSON_DECODER.decode(bytes);
    return parseJson(text);
  } catch {
    return invalid();
  }
}

function parseJson(text: string): unknown {
  try {
    assertNoDuplicateJsonKeys(text);
    return JSON.parse(text) as unknown;
  } catch {
    return invalid();
  }
}

function assertNoDuplicateJsonKeys(text: string): void {
  let offset = 0;
  const skipWhitespace = (): void => {
    while (offset < text.length && /\s/u.test(text[offset]!)) offset += 1;
  };
  const readString = (): string => {
    const start = offset;
    if (text[offset] !== '"') invalid();
    offset += 1;
    while (offset < text.length) {
      const char = text[offset++]!;
      if (char === '"') return JSON.parse(text.slice(start, offset)) as string;
      if (char === "\\") offset += 1;
      else if (char.charCodeAt(0) < 0x20) invalid();
    }
    return invalid();
  };
  const readValue = (depth: number): void => {
    if (depth > 16) invalid();
    skipWhitespace();
    if (text[offset] === "{") {
      offset += 1;
      skipWhitespace();
      const seen = new Set<string>();
      if (text[offset] === "}") { offset += 1; return; }
      while (offset < text.length) {
        skipWhitespace();
        const key = readString();
        if (seen.has(key)) invalid();
        seen.add(key);
        skipWhitespace();
        if (text[offset++] !== ":") invalid();
        readValue(depth + 1);
        skipWhitespace();
        const delimiter = text[offset++];
        if (delimiter === "}") return;
        if (delimiter !== ",") invalid();
      }
      return invalid();
    }
    if (text[offset] === "[") {
      offset += 1;
      skipWhitespace();
      if (text[offset] === "]") { offset += 1; return; }
      while (offset < text.length) {
        readValue(depth + 1);
        skipWhitespace();
        const delimiter = text[offset++];
        if (delimiter === "]") return;
        if (delimiter !== ",") invalid();
      }
      return invalid();
    }
    if (text[offset] === '"') { readString(); return; }
    const start = offset;
    while (offset < text.length && !/[\s,}\]]/u.test(text[offset]!)) offset += 1;
    if (offset === start) invalid();
  };
  readValue(0);
  skipWhitespace();
  if (offset !== text.length) invalid();
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

function viewRemainder(chunk: Uint8Array, offset: number): Uint8Array {
  return chunk.subarray(offset);
}

function isCounts(value: unknown): boolean {
  if (!isPlainRecord(value) || !hasExactKeys(value, [...SOURCES])) return false;
  return Object.values(value).every((count) => isSafeIntegerInRange(count, 0, Number.MAX_SAFE_INTEGER));
}

function isSourceCoverage(value: unknown): value is Record<string, { status: "complete" | "incomplete"; causeCode: string | null }> {
  if (!isPlainRecord(value) || !hasExactKeys(value, [...SOURCES])) return false;
  return [...SOURCES].every((source) => {
    const coverage = value[source];
    if (!isPlainRecord(coverage) || !hasExactKeys(coverage, ["status", "causeCode"]) ||
        !isOneOf(["complete", "incomplete"] as const, coverage.status)) return false;
    if (coverage.status === "complete") return coverage.causeCode === null;
    return typeof coverage.causeCode === "string" && CAUSE_CODES.has(coverage.causeCode);
  });
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Reflect.ownKeys(value);
  return keys.length === expected.length && keys.every((key) => typeof key === "string" && expected.includes(key)) &&
    expected.every((key) => Object.hasOwn(value, key));
}

function isOneOf<const Values extends readonly string[]>(values: Values, value: unknown): value is Values[number] {
  return typeof value === "string" && values.includes(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1;
}

function isSafeIntegerInRange(value: unknown, minimum: number, maximum: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= minimum && (value as number) <= maximum;
}

function sameAttribution(left: PublicAuditCaptureFrameAttributionV2, right: PublicAuditCaptureFrameAttributionV2): boolean {
  return left.branch === right.branch && left.phase === right.phase && left.checkpoint === right.checkpoint;
}

function invalid(): never {
  throw new Error("public_audit_capture_frame_v2_invalid");
}
