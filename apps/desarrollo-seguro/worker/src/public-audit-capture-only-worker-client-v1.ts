import { lstat, stat } from "node:fs/promises";
import { createConnection, type Socket } from "node:net";
import { dirname } from "node:path";
import {
  RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS,
  RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
} from "./runtime-coordinator-timeouts.js";
import {
  parsePublicAuditCaptureOnlyReadyV1,
  parsePublicAuditCaptureOnlyRequestV1,
  parsePublicAuditCaptureOnlyResultV1,
  type PublicAuditCaptureOnlyReadyV1,
  type PublicAuditCaptureOnlyResultV1,
} from "./public-audit-capture-only-protocol-v1.js";
import {
  encodePublicAuditCaptureOnlyJsonLineV1,
  PUBLIC_AUDIT_CAPTURE_ONLY_READY_MAX_BYTES_V1,
  PUBLIC_AUDIT_CAPTURE_ONLY_REQUEST_MAX_BYTES_V1,
  PUBLIC_AUDIT_CAPTURE_ONLY_RESULT_MAX_BYTES_V1,
} from "./public-audit-capture-only-wire-v1.js";

const CLEANUP_GRACE_MS = RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS - RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS;

export type PublicAuditCaptureOnlyWorkerClientOptionsV1 = {
  socketPath: string;
  expectedSocketUid: number;
  expectedSocketGid: number;
  request: unknown;
  signal: AbortSignal;
  onReady(ready: PublicAuditCaptureOnlyReadyV1, signal: AbortSignal): Promise<void>;
  now?: () => number;
};

/** Sends one capture-only request and runs the existing capture bridge after correlated readiness. */
export async function executePublicAuditCaptureOnlyWorkerClientV1(
  options: PublicAuditCaptureOnlyWorkerClientOptionsV1,
): Promise<PublicAuditCaptureOnlyResultV1> {
  validateOptions(options);
  const now = options.now ?? Date.now;
  const request = parsePublicAuditCaptureOnlyRequestV1(options.request, { now });
  if (options.signal.aborted) throw new Error("public_audit_capture_only_cancelled");
  await assertTrustedEndpoint(options);
  if (options.signal.aborted) throw new Error("public_audit_capture_only_cancelled");
  let requestLine: Buffer;
  try {
    requestLine = encodePublicAuditCaptureOnlyJsonLineV1(request, PUBLIC_AUDIT_CAPTURE_ONLY_REQUEST_MAX_BYTES_V1);
  } catch {
    throw new Error("public_audit_capture_only_request_too_large");
  }

  const socket = createConnection(options.socketPath);
  const reader = new SocketLineReader(socket);
  const remainingMs = request.deadlineAt - now();
  const callbackController = new AbortController();
  let deadlineExpired = false;
  const deadlineTimer = setTimeout(() => {
    deadlineExpired = true;
    callbackController.abort();
  }, Math.max(remainingMs, 1));
  const disconnectTimer = setTimeout(() => socket.destroy(), Math.max(remainingMs, 1) + CLEANUP_GRACE_MS);
  const abort = () => {
    callbackController.abort();
    socket.destroy();
  };
  options.signal.addEventListener("abort", abort, { once: true });
  if (options.signal.aborted) abort();
  try {
    await waitForConnect(socket);
    if (options.signal.aborted) throw new Error("public_audit_capture_only_cancelled");
    socket.write(requestLine);
    const readyLine = await reader.readLine(PUBLIC_AUDIT_CAPTURE_ONLY_READY_MAX_BYTES_V1);
    const ready = parsePublicAuditCaptureOnlyReadyV1(parseJson(readyLine), request, { now });
    try {
      await runReadyCallback(options.onReady(ready, callbackController.signal), callbackController.signal, CLEANUP_GRACE_MS);
    } catch (error) {
      if (callbackController.signal.aborted) throw error;
      throw new Error("public_audit_capture_only_capture_callback_failed", { cause: error });
    }
    if (callbackController.signal.aborted) throw new Error("public_audit_capture_only_cancelled");
    const resultLine = await reader.readLine(PUBLIC_AUDIT_CAPTURE_ONLY_RESULT_MAX_BYTES_V1);
    const result = parsePublicAuditCaptureOnlyResultV1(parseJson(resultLine), request, { now });
    await reader.expectEnd();
    return result;
  } catch (error) {
    if (options.signal.aborted) throw new Error("public_audit_capture_only_cancelled", { cause: error });
    if (deadlineExpired || now() >= request.deadlineAt) throw new Error("public_audit_capture_only_timeout", { cause: error });
    if (error instanceof Error && [
      "public_audit_capture_only_result_invalid",
      "public_audit_capture_only_ready_invalid",
      "public_audit_capture_only_request_invalid",
      "public_audit_capture_only_capture_callback_failed",
    ].includes(error.message)) throw new Error(error.message, { cause: error });
    throw new Error("public_audit_capture_only_transport_failed", { cause: error });
  } finally {
    clearTimeout(deadlineTimer);
    clearTimeout(disconnectTimer);
    options.signal.removeEventListener("abort", abort);
    socket.destroy();
  }
}

async function assertTrustedEndpoint(options: PublicAuditCaptureOnlyWorkerClientOptionsV1): Promise<void> {
  let socket;
  let directory;
  try {
    [socket, directory] = await Promise.all([
      lstat(options.socketPath),
      stat(dirname(options.socketPath)),
    ]);
  } catch {
    throw new Error("public_audit_capture_only_socket_unavailable");
  }
  if (!socket.isSocket() || socket.uid !== options.expectedSocketUid || socket.gid !== options.expectedSocketGid ||
      (socket.mode & 0o777) !== 0o660 || !directory.isDirectory() ||
      directory.uid !== options.expectedSocketUid || directory.gid !== options.expectedSocketGid ||
      (directory.mode & 0o027) !== 0) {
    throw new Error("public_audit_capture_only_socket_untrusted");
  }
}

function validateOptions(options: PublicAuditCaptureOnlyWorkerClientOptionsV1): void {
  if (!options || typeof options.socketPath !== "string" || options.socketPath.length === 0 ||
      !Number.isSafeInteger(options.expectedSocketUid) || options.expectedSocketUid < 0 ||
      !Number.isSafeInteger(options.expectedSocketGid) || options.expectedSocketGid < 0 ||
      !(options.signal instanceof AbortSignal) || typeof options.onReady !== "function" ||
      options.now !== undefined && typeof options.now !== "function") {
    throw new Error("public_audit_capture_only_client_configuration_invalid");
  }
}

function waitForConnect(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    const onConnect = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); reject(new Error("public_audit_capture_only_socket_unavailable")); };
    const cleanup = () => {
      socket.removeListener("connect", onConnect);
      socket.removeListener("error", onError);
    };
    socket.once("connect", onConnect);
    socket.once("error", onError);
  });
}

async function runReadyCallback(
  callback: Promise<void>,
  signal: AbortSignal,
  graceMs: number,
): Promise<void> {
  const callbackSettled = Promise.resolve(callback).then(
    () => ({ kind: "complete" as const }),
    (error: unknown) => ({ kind: "error" as const, error }),
  );
  let onAbort: (() => void) | undefined;
  const aborted = new Promise<"aborted">((resolve) => {
    if (signal.aborted) {
      resolve("aborted");
      return;
    }
    onAbort = () => resolve("aborted");
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    const first = await Promise.race([callbackSettled, aborted]);
    if (first === "aborted") {
      await waitForCallbackSettle(callbackSettled, graceMs);
      throw new Error("public_audit_capture_only_cancelled");
    }
    if (first.kind === "error") throw first.error;
  } finally {
    if (onAbort) signal.removeEventListener("abort", onAbort);
  }
}

async function waitForCallbackSettle(
  callback: Promise<{ kind: "complete" } | { kind: "error"; error: unknown }>,
  graceMs: number,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), graceMs);
  });
  try {
    const result = await Promise.race([callback, timeout]);
    if (result === "timeout") throw new Error("public_audit_capture_only_callback_cleanup_timeout");
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function parseJson(bytes: Buffer): unknown {
  try {
    const text = bytes.toString("utf8");
    if (!Buffer.from(text, "utf8").equals(bytes)) throw new Error("invalid_utf8");
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error("public_audit_capture_only_response_invalid");
  }
}

class SocketLineReader {
  private readonly iterator: AsyncIterator<Buffer>;
  private pending = Buffer.alloc(0);
  private ended = false;

  constructor(socket: Socket) {
    this.iterator = socket[Symbol.asyncIterator]();
  }

  async readLine(maxBytes: number): Promise<Buffer> {
    while (true) {
      const newline = this.pending.indexOf(0x0a);
      if (newline >= 0) {
        if (newline < 1 || newline > maxBytes || this.pending[newline - 1] === 0x0d) {
          throw new Error("public_audit_capture_only_frame_invalid");
        }
        const line = this.pending.subarray(0, newline);
        this.pending = this.pending.subarray(newline + 1);
        return line;
      }
      if (this.pending.byteLength > maxBytes) throw new Error("public_audit_capture_only_frame_too_large");
      if (this.ended) throw new Error("public_audit_capture_only_result_missing");
      let next: IteratorResult<Buffer>;
      try { next = await this.iterator.next(); } catch {
        throw new Error("public_audit_capture_only_transport_failed");
      }
      if (next.done) {
        this.ended = true;
        continue;
      }
      this.pending = Buffer.concat([this.pending, Buffer.from(next.value)]);
    }
  }

  async expectEnd(): Promise<void> {
    if (this.pending.byteLength > 0) throw new Error("public_audit_capture_only_extra_frame");
    while (!this.ended) {
      let next: IteratorResult<Buffer>;
      try { next = await this.iterator.next(); } catch {
        throw new Error("public_audit_capture_only_transport_failed");
      }
      if (next.done) {
        this.ended = true;
        return;
      }
      if (next.value.byteLength > 0) throw new Error("public_audit_capture_only_extra_frame");
    }
  }
}
