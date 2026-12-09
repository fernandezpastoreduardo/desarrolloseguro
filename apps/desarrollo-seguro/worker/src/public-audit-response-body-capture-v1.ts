import { normalizeHostname } from "@desarrolloseguro/core";

export const PUBLIC_AUDIT_RESPONSE_BODY_CAPTURE_VERSION = "public-audit-response-body-capture-v1" as const;
export const PUBLIC_AUDIT_RESPONSE_BODY_MAX_BYTES = 1024 * 1024;
export const PUBLIC_AUDIT_RESPONSE_BODY_RUN_MAX_BYTES = 16 * 1024 * 1024;
export const PUBLIC_AUDIT_RESPONSE_BODY_READ_CHUNK_BYTES = 64 * 1024;

const ALLOWED_MEDIA_TYPES = new Set([
  "text/html",
  "text/css",
  "text/plain",
  "application/json",
  "application/javascript",
  "text/javascript",
  "application/x-www-form-urlencoded",
]);
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u;
type CapturePhase = "before_consent" | "rejected" | "accepted" | "withdrawn";

export type PublicAuditResponsePausedEventV1 = {
  requestId: string;
  request: { url: string; method: string };
  resourceType: string;
  responseStatusCode: number;
  responseHeaders: Array<{ name: string; value: string }>;
  responseStatusText?: string;
};

export type PublicAuditResponseCaptureMetadataV1 = {
  hostname: string;
  method: string;
  resourceType: string;
  statusCode: number;
  contentType: string;
  phase: CapturePhase;
};

export type PublicAuditResponseBodyCaptureResultV1 =
  | { status: "continued" }
  | { status: "captured"; byteLength: number }
  | { status: "incomplete"; reasonCode: "capture_budget_exceeded" | "capture_cancelled" | "capture_timeout" | "capture_stream_invalid" | "capture_inspection_failed" }
  | { status: "failed"; reasonCode: "capture_protocol_failed" | "capture_replay_failed" | "capture_cleanup_failed" };

export type PublicAuditResponseBodyCaptureDependenciesV1 = {
  session: { send(method: string, params: Record<string, unknown>): Promise<unknown> };
  isRelevant(metadata: PublicAuditResponseCaptureMetadataV1): boolean;
  inspectChunk(metadata: PublicAuditResponseCaptureMetadataV1, bytes: Uint8Array): Promise<void>;
  maxRunBytes?: number;
  maxArtifactBytes?: number;
  operationTimeoutMs?: number;
};

type StreamChunk = { data: string; eof: boolean; base64Encoded?: boolean };

/** Reads selected response bodies without adding raw bytes to runtime outputs. */
export class PublicAuditResponseBodyCaptureV1 {
  private capturedByteCount = 0;
  private closed = false;
  private readonly maxRunBytes: number;
  private readonly maxArtifactBytes: number;
  private readonly operationTimeoutMs: number;
  private readonly activeCaptures = new Set<AbortController>();

  constructor(private readonly dependencies: PublicAuditResponseBodyCaptureDependenciesV1) {
    this.maxRunBytes = dependencies.maxRunBytes ?? PUBLIC_AUDIT_RESPONSE_BODY_RUN_MAX_BYTES;
    this.maxArtifactBytes = dependencies.maxArtifactBytes ?? PUBLIC_AUDIT_RESPONSE_BODY_MAX_BYTES;
    this.operationTimeoutMs = dependencies.operationTimeoutMs ?? 10_000;
    if (!Number.isSafeInteger(this.maxRunBytes) || this.maxRunBytes < 0 || this.maxRunBytes > PUBLIC_AUDIT_RESPONSE_BODY_RUN_MAX_BYTES ||
        !Number.isSafeInteger(this.maxArtifactBytes) || this.maxArtifactBytes < 0 || this.maxArtifactBytes > PUBLIC_AUDIT_RESPONSE_BODY_MAX_BYTES ||
        !Number.isSafeInteger(this.operationTimeoutMs) || this.operationTimeoutMs < 1 || this.operationTimeoutMs > 60_000 ||
        typeof dependencies.isRelevant !== "function" || typeof dependencies.inspectChunk !== "function") {
      throw new Error("public_audit_response_capture_configuration_invalid");
    }
  }

  async handle(
    event: PublicAuditResponsePausedEventV1,
    phase: CapturePhase,
    signal?: AbortSignal,
  ): Promise<PublicAuditResponseBodyCaptureResultV1> {
    const metadata = parseEvent(event);
    if (!metadata || !isPhase(phase)) throw new Error("public_audit_response_event_invalid");
    const phasedMetadata = { ...metadata, phase };
    if (this.closed || signal?.aborted) return this.failPausedRequest(event.requestId, "capture_cancelled");
    if (metadata.statusCode < 200 || metadata.statusCode >= 300 && metadata.statusCode < 400 ||
        event.request.method === "HEAD" || metadata.statusCode === 204 || metadata.statusCode === 205 ||
        metadata.statusCode === 304 || !ALLOWED_MEDIA_TYPES.has(metadata.contentType)) {
      return this.continuePausedResponse(event.requestId);
    }
    let relevant: boolean;
    try { relevant = this.dependencies.isRelevant(phasedMetadata); } catch {
      return this.failPausedRequest(event.requestId, "capture_inspection_failed");
    }
    if (!relevant) {
      return this.continuePausedResponse(event.requestId);
    }

    const captureController = new AbortController();
    this.activeCaptures.add(captureController);
    const abortCapture = () => captureController.abort();
    signal?.addEventListener("abort", abortCapture, { once: true });
    let streamHandle: string | undefined;
    const chunks: Buffer[] = [];
    let bodyByteLength = 0;
    let streamClosed = false;
    try {
      const streamResult = await this.send("Fetch.takeResponseBodyAsStream", { requestId: event.requestId }, captureController.signal);
      if (!isRecord(streamResult) || typeof streamResult.stream !== "string" || streamResult.stream.length === 0 || streamResult.stream.length > 256) {
        return this.failPausedRequest(event.requestId, "capture_protocol_failed");
      }
      streamHandle = streamResult.stream;
      while (true) {
        if (captureController.signal.aborted) return await this.failPausedRequest(event.requestId, "capture_cancelled");
        const rawChunk = await this.send("IO.read", {
          handle: streamHandle,
          size: PUBLIC_AUDIT_RESPONSE_BODY_READ_CHUNK_BYTES,
        }, captureController.signal);
        const chunkResult = parseStreamChunk(rawChunk);
        if (!chunkResult) return await this.failPausedRequest(event.requestId, "capture_stream_invalid");
        const chunkByteLength = getChunkByteLength(chunkResult);
        if (chunkByteLength === null || chunkByteLength > PUBLIC_AUDIT_RESPONSE_BODY_READ_CHUNK_BYTES ||
            bodyByteLength + chunkByteLength > this.maxArtifactBytes ||
            this.capturedByteCount + chunkByteLength > this.maxRunBytes) {
          return await this.failPausedRequest(event.requestId, "capture_budget_exceeded");
        }
        if (chunkByteLength > 0) {
          const bytes = decodeChunk(chunkResult);
          if (!bytes || bytes.byteLength !== chunkByteLength) return await this.failPausedRequest(event.requestId, "capture_stream_invalid");
          this.capturedByteCount += chunkByteLength;
          bodyByteLength += chunkByteLength;
          chunks.push(bytes);
          try {
            await withTimeout(this.dependencies.inspectChunk(phasedMetadata, bytes), this.operationTimeoutMs, captureController.signal);
          } catch (error) {
            if (captureController.signal.aborted) return await this.failPausedRequest(event.requestId, "capture_cancelled");
            if (isCaptureTimeoutError(error)) return await this.failPausedRequest(event.requestId, "capture_timeout");
            return await this.failPausedRequest(event.requestId, "capture_inspection_failed");
          }
          if (captureController.signal.aborted) return await this.failPausedRequest(event.requestId, "capture_cancelled");
        }
        if (chunkResult.eof) break;
      }

      await this.closeStream(streamHandle);
      streamClosed = true;
      const bodyBase64 = encodeBase64Chunks(chunks);
      const fulfilled = await this.fulfillResponse(event, bodyBase64, bodyByteLength);
      if (!fulfilled) return this.failPausedRequest(event.requestId, "capture_replay_failed");
      return { status: "captured", byteLength: bodyByteLength };
    } catch (error) {
      return this.failPausedRequest(event.requestId, captureController.signal.aborted ? "capture_cancelled" :
        isCaptureTimeoutError(error) ? "capture_timeout" : "capture_protocol_failed");
    } finally {
      signal?.removeEventListener("abort", abortCapture);
      this.activeCaptures.delete(captureController);
      for (const chunk of chunks) chunk.fill(0);
      if (streamHandle && !streamClosed) await this.closeStream(streamHandle).catch(() => undefined);
    }
  }

  close(): void {
    this.closed = true;
    for (const capture of this.activeCaptures) capture.abort();
  }

  getCapturedByteCount(): number {
    return this.capturedByteCount;
  }

  private async continuePausedResponse(requestId: string): Promise<PublicAuditResponseBodyCaptureResultV1> {
    try {
      await this.send("Fetch.continueResponse", { requestId });
      return { status: "continued" };
    } catch {
      return { status: "failed", reasonCode: "capture_protocol_failed" };
    }
  }

  private async failPausedRequest(
    requestId: string,
    reasonCode: "capture_budget_exceeded" | "capture_cancelled" | "capture_timeout" | "capture_stream_invalid" |
      "capture_inspection_failed" | "capture_protocol_failed" | "capture_replay_failed",
  ): Promise<PublicAuditResponseBodyCaptureResultV1> {
    try {
      await this.send("Fetch.failRequest", { requestId, errorReason: "Aborted" });
      return reasonCode === "capture_protocol_failed" || reasonCode === "capture_replay_failed"
        ? { status: "failed", reasonCode }
        : { status: "incomplete", reasonCode };
    } catch {
      return { status: "failed", reasonCode: "capture_cleanup_failed" };
    }
  }

  private async closeStream(handle: string): Promise<void> {
    await this.send("IO.close", { handle });
  }

  private async send(method: string, params: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    return withTimeout(this.dependencies.session.send(method, params), this.operationTimeoutMs, signal);
  }

  private async fulfillResponse(event: PublicAuditResponsePausedEventV1, bodyBase64: string, byteLength: number): Promise<boolean> {
    const responseHeaders = event.responseHeaders
      .filter(({ name }) => name.toLowerCase() !== "content-length" && name.toLowerCase() !== "transfer-encoding")
      .map(({ name, value }) => ({ name, value }));
    responseHeaders.push({ name: "content-length", value: String(byteLength) });
    try {
      await this.send("Fetch.fulfillRequest", {
        requestId: event.requestId,
        responseCode: event.responseStatusCode,
        ...(event.responseStatusText ? { responsePhrase: event.responseStatusText } : {}),
        responseHeaders,
        body: bodyBase64,
      });
      return true;
    } catch {
      return false;
    }
  }
}

function encodeBase64Chunks(chunks: readonly Buffer[]): string {
  const encoded: string[] = [];
  let carry = Buffer.alloc(0);
  for (const chunk of chunks) {
    let offset = 0;
    if (carry.length > 0) {
      const needed = 3 - carry.length;
      if (chunk.length < needed) {
        const nextCarry = Buffer.allocUnsafe(carry.length + chunk.length);
        carry.copy(nextCarry);
        chunk.copy(nextCarry, carry.length);
        carry.fill(0);
        carry = nextCarry;
        continue;
      }
      const triple = Buffer.allocUnsafe(3);
      carry.copy(triple);
      chunk.copy(triple, carry.length, 0, needed);
      encoded.push(triple.toString("base64"));
      triple.fill(0);
      carry.fill(0);
      carry = Buffer.alloc(0);
      offset = needed;
    }

    const completeLength = Math.floor((chunk.length - offset) / 3) * 3;
    if (completeLength > 0) encoded.push(chunk.subarray(offset, offset + completeLength).toString("base64"));
    offset += completeLength;
    if (offset < chunk.length) carry = Buffer.from(chunk.subarray(offset));
  }
  if (carry.length > 0) {
    encoded.push(carry.toString("base64"));
    carry.fill(0);
  }
  return encoded.join("");
}

class PublicAuditCaptureTimeoutError extends Error {}

async function withTimeout<T>(operation: Promise<T>, timeoutMs: number, signal?: AbortSignal): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let abortListener: (() => void) | undefined;
  const interrupted = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => reject(new PublicAuditCaptureTimeoutError()), timeoutMs);
    if (signal) {
      abortListener = () => reject(new Error("public_audit_capture_cancelled"));
      signal.addEventListener("abort", abortListener, { once: true });
      if (signal.aborted) abortListener();
    }
  });
  try {
    return await Promise.race([operation, interrupted]);
  } finally {
    if (timeout) clearTimeout(timeout);
    if (signal && abortListener) signal.removeEventListener("abort", abortListener);
  }
}

function isCaptureTimeoutError(error: unknown): boolean {
  return error instanceof PublicAuditCaptureTimeoutError;
}

function parseEvent(value: unknown): Omit<PublicAuditResponseCaptureMetadataV1, "phase"> | null {
  if (!isRecord(value) || typeof value.requestId !== "string" || value.requestId.length === 0 || value.requestId.length > 256 ||
      !isRecord(value.request) || typeof value.request.url !== "string" || typeof value.request.method !== "string" ||
      !/^[A-Z]{3,10}$/u.test(value.request.method) || typeof value.resourceType !== "string" ||
      typeof value.responseStatusCode !== "number" || !Number.isInteger(value.responseStatusCode) ||
      value.responseStatusCode < 100 || value.responseStatusCode > 599 || !Array.isArray(value.responseHeaders) || value.responseHeaders.length > 200) return null;
  let url: URL;
  try { url = new URL(value.request.url); } catch { return null; }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return null;
  let hostname: string;
  try { hostname = normalizeHostname(url.hostname); } catch { return null; }
  if (!hostname) return null;
  const responseHeaders = value.responseHeaders as unknown[];
  if (responseHeaders.some((header) => !isRecord(header) || typeof header.name !== "string" || header.name.length > 256 ||
      typeof header.value !== "string" || header.value.length > 8_192)) return null;
  const contentTypeValue = responseHeaders.find((header) => (header as { name: string }).name.toLowerCase() === "content-type");
  const contentType = typeof (contentTypeValue as { value?: unknown } | undefined)?.value === "string"
    ? ((contentTypeValue as { value: string }).value.split(";", 1)[0]?.trim().toLowerCase() ?? "")
    : "";
  return {
    hostname,
    method: value.request.method,
    resourceType: value.resourceType,
    statusCode: value.responseStatusCode,
    contentType,
  };
}

function parseStreamChunk(value: unknown): StreamChunk | null {
  if (!isRecord(value) || typeof value.data !== "string" || typeof value.eof !== "boolean" ||
      value.base64Encoded !== undefined && typeof value.base64Encoded !== "boolean") return null;
  return { data: value.data, eof: value.eof, ...(value.base64Encoded === true ? { base64Encoded: true } : {}) };
}

function getChunkByteLength(chunk: StreamChunk): number | null {
  if (chunk.base64Encoded) {
    if (!BASE64.test(chunk.data) || chunk.data.length % 4 !== 0) return null;
    const padding = chunk.data.endsWith("==") ? 2 : chunk.data.endsWith("=") ? 1 : 0;
    return chunk.data.length / 4 * 3 - padding;
  }
  return Buffer.byteLength(chunk.data, "utf8");
}

function decodeChunk(chunk: StreamChunk): Buffer | null {
  if (chunk.base64Encoded) {
    const decoded = Buffer.from(chunk.data, "base64");
    return decoded.toString("base64") === chunk.data ? decoded : null;
  }
  return Buffer.from(chunk.data, "utf8");
}

function isPhase(value: unknown): value is CapturePhase {
  return value === "before_consent" || value === "rejected" || value === "accepted" || value === "withdrawn";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
