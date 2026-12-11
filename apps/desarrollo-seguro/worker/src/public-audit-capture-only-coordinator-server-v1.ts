import { chmod, lstat } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import {
  parsePublicAuditCaptureOnlyRequestV1,
  parsePublicAuditCaptureOnlyResultV1,
  type PublicAuditCaptureOnlyRequestV1,
} from "./public-audit-capture-only-protocol-v1.js";
import {
  RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS,
  RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
} from "./runtime-coordinator-timeouts.js";
import { prepareRuntimeCoordinatorSocket } from "./runtime-coordinator-socket-policy.js";
import {
  encodePublicAuditCaptureOnlyJsonLineV1,
  PUBLIC_AUDIT_CAPTURE_ONLY_READY_MAX_BYTES_V1,
  PUBLIC_AUDIT_CAPTURE_ONLY_REQUEST_MAX_BYTES_V1,
  PUBLIC_AUDIT_CAPTURE_ONLY_RESULT_MAX_BYTES_V1,
} from "./public-audit-capture-only-wire-v1.js";

const MAX_ACTIVE_REQUESTS = 1;
const REQUEST_TIMEOUT_MS = 5_000;
const CLEANUP_GRACE_MS = RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS - RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS;
const SOCKET_MODE = 0o660;

export type PublicAuditCaptureOnlyCoordinatorSessionV1 = {
  waitForResult(signal: AbortSignal): Promise<unknown>;
  close(): Promise<void>;
};

export type PublicAuditCaptureOnlyCoordinatorDiagnosticV1 = {
  stage: "request" | "capture" | "cleanup" | "response";
  code: "request_invalid" | "request_timeout" | "capture_failed" | "capture_timeout"
    | "capture_cleanup_failed" | "result_invalid" | "result_too_large" | "socket_untrusted";
};

export type PublicAuditCaptureOnlyCoordinatorServerOptionsV1 = {
  socketPath: string;
  socketUid: number;
  socketGid: number;
  createSession(
    request: PublicAuditCaptureOnlyRequestV1,
    signal: AbortSignal,
  ): Promise<PublicAuditCaptureOnlyCoordinatorSessionV1>;
  now?: () => number;
  onDiagnostic?: (event: PublicAuditCaptureOnlyCoordinatorDiagnosticV1) => void;
};

/** Serves the isolated public capture protocol without a legacy runner or job processor. */
export async function listenPublicAuditCaptureOnlyCoordinatorV1(
  options: PublicAuditCaptureOnlyCoordinatorServerOptionsV1,
): Promise<{ close(): Promise<void> }> {
  validateOptions(options);
  const now = options.now ?? Date.now;
  await prepareRuntimeCoordinatorSocket(options.socketPath, options.socketUid, options.socketGid);
  const server = createServer({ allowHalfOpen: true });
  const sockets = new Set<Socket>();
  const controllers = new Set<AbortController>();
  const tasks = new Set<Promise<void>>();
  const activeRequestControls = new Set<{ finish(): void; diagnoseCleanupFailure(): void }>();
  let activeRequests = 0;
  let acceptingCapture = true;
  let shutdownStarted = false;
  let closePromise: Promise<void> | undefined;
  let shutdownDeadlineAt: number | undefined;

  server.on("connection", (socket) => {
    if (!acceptingCapture || activeRequests >= MAX_ACTIVE_REQUESTS) {
      socket.destroy();
      return;
    }
    activeRequests += 1;
    sockets.add(socket);
    const requestControl = {
      finish() {
        activeRequests -= 1;
        sockets.delete(socket);
        activeRequestControls.delete(requestControl);
      },
      diagnoseCleanupFailure() {
        acceptingCapture = false;
        diagnose(options, { stage: "cleanup", code: "capture_cleanup_failed" });
      },
    };
    activeRequestControls.add(requestControl);
    const task = handleRequest(socket, options, now, controllers, requestControl.finish, requestControl.diagnoseCleanupFailure);
    tasks.add(task);
    void task.finally(() => tasks.delete(task));
  });

  await listen(server, options.socketPath);
  try {
    await chmod(options.socketPath, SOCKET_MODE);
    const socket = await lstat(options.socketPath);
    if (!socket.isSocket() || socket.uid !== options.socketUid || socket.gid !== options.socketGid ||
        (socket.mode & 0o777) !== SOCKET_MODE) throw new Error("public_audit_capture_only_socket_untrusted");
  } catch {
    await closeServer(server);
    throw new Error("public_audit_capture_only_socket_setup_failed");
  }

  return {
    close() {
      closePromise ??= closeCoordinator();
      return closePromise;
    },
  };

  async function closeCoordinator(): Promise<void> {
      if (shutdownStarted) return;
      shutdownStarted = true;
      acceptingCapture = false;
      shutdownDeadlineAt = Date.now() + CLEANUP_GRACE_MS;
      for (const socket of sockets) socket.destroy();
      for (const controller of controllers) controller.abort();
      const shutdown = Promise.all([closeServer(server), Promise.allSettled([...tasks])]).then(() => true, () => false);
      if (!await waitForBoolean(shutdown, shutdownDeadlineAt ?? Date.now())) {
        for (const requestControl of [...activeRequestControls]) {
          requestControl.diagnoseCleanupFailure();
          requestControl.finish();
        }
      }
      await Promise.allSettled([...tasks]);
  }

  function handleRequest(
    socket: Socket,
    serverOptions: PublicAuditCaptureOnlyCoordinatorServerOptionsV1,
    readNow: () => number,
    activeControllers: Set<AbortController>,
    onClose: () => void,
    onCleanupFailure: () => void,
  ): Promise<void> {
    return new Promise<void>((resolveTask) => {
    const controller = new AbortController();
    activeControllers.add(controller);
    let executionTimer: ReturnType<typeof setTimeout> | undefined;
    let request: PublicAuditCaptureOnlyRequestV1 | undefined;
    let session: PublicAuditCaptureOnlyCoordinatorSessionV1 | undefined;
    let closePromise: Promise<void> | undefined;
    let cleanupPromise: Promise<boolean> | undefined;
    let cleanupDeadlineAt: number | undefined;
    let dispatched = false;
    let settled = false;
    let receivedBytes = 0;
    let requestBytes = Buffer.alloc(0);

    let cleanupFailureDiagnosed = false;
    const cleanupSession = (): Promise<boolean> => {
      if (!session) return Promise.resolve(true);
      closePromise ??= Promise.resolve().then(() => session!.close());
      cleanupDeadlineAt ??= Math.min(shutdownDeadlineAt ?? Number.POSITIVE_INFINITY, Date.now() + CLEANUP_GRACE_MS);
      cleanupPromise ??= waitForBoolean(closePromise.then(() => true, () => false), cleanupDeadlineAt);
      return cleanupPromise;
    };
    const diagnoseCleanupFailure = (): void => {
      if (cleanupFailureDiagnosed) return;
      cleanupFailureDiagnosed = true;
      onCleanupFailure();
    };
    const finish = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(requestTimer);
      if (executionTimer) clearTimeout(executionTimer);
      activeControllers.delete(controller);
      onClose();
      resolveTask();
    };
    const fail = async (stage: PublicAuditCaptureOnlyCoordinatorDiagnosticV1["stage"], code: PublicAuditCaptureOnlyCoordinatorDiagnosticV1["code"]): Promise<void> => {
      if (settled) return;
      diagnose(serverOptions, { stage, code });
      controller.abort();
      if (!await cleanupSession()) diagnoseCleanupFailure();
      socket.destroy();
      finish();
    };

    const requestTimer = setTimeout(() => { void fail("request", "request_timeout"); }, REQUEST_TIMEOUT_MS);
    socket.on("close", () => {
      if (!settled) {
        controller.abort();
        void cleanupSession().then((cleaned) => {
          if (!cleaned) diagnoseCleanupFailure();
          finish();
        });
      }
    });
    socket.on("data", (input) => {
      if (dispatched) {
        void fail("request", "request_invalid");
        return;
      }
      const chunk = Buffer.isBuffer(input) ? input : Buffer.from(input);
      receivedBytes += chunk.byteLength;
      if (receivedBytes > PUBLIC_AUDIT_CAPTURE_ONLY_REQUEST_MAX_BYTES_V1) {
        void fail("request", "request_invalid");
        return;
      }
      requestBytes = Buffer.concat([requestBytes, chunk]);
      const newline = requestBytes.indexOf(0x0a);
      if (newline >= 0 && newline !== requestBytes.byteLength - 1) {
        void fail("request", "request_invalid");
        return;
      }
      if (newline >= 0) {
        dispatched = true;
        clearTimeout(requestTimer);
        void dispatch(requestBytes.subarray(0, newline));
        return;
      }
      if (newline < 0 && requestBytes.byteLength >= PUBLIC_AUDIT_CAPTURE_ONLY_REQUEST_MAX_BYTES_V1) {
        void fail("request", "request_invalid");
      }
    });
    socket.on("end", () => {
      if (settled) return;
      if (dispatched) {
        void fail("capture", "capture_failed");
        return;
      }
      const newline = requestBytes.indexOf(0x0a);
      if (newline < 1 || newline !== requestBytes.byteLength - 1) {
        void fail("request", "request_invalid");
      }
    });
    socket.on("error", () => {
      if (!settled) {
        controller.abort();
        void cleanupSession().then((cleaned) => {
          if (!cleaned) diagnoseCleanupFailure();
          finish();
        });
      }
    });
    if (socket.destroyed) {
      controller.abort();
      finish();
    }

    async function dispatch(bytes: Buffer): Promise<void> {
      let raw: unknown;
      try {
        const text = bytes.toString("utf8");
        if (!Buffer.from(text, "utf8").equals(bytes)) throw new Error("invalid_utf8");
        raw = JSON.parse(text) as unknown;
        request = parsePublicAuditCaptureOnlyRequestV1(raw, {
          now: readNow,
          maximumDurationMs: RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
        });
      } catch {
        await fail("request", "request_invalid");
        return;
      }
      const remainingMs = request.deadlineAt - readNow();
      if (remainingMs <= 0) {
        await fail("request", "request_timeout");
        return;
      }
      executionTimer = setTimeout(() => {
        void fail("capture", "capture_timeout");
      }, remainingMs);
      try {
        const sessionPromise = Promise.resolve().then(() => serverOptions.createSession(request!, controller.signal));
        sessionPromise.then((lateSession) => {
          if (settled || controller.signal.aborted) {
            void waitForBoolean(Promise.resolve().then(() => lateSession.close()).then(() => true, () => false), Date.now() + CLEANUP_GRACE_MS)
              .then((cleaned) => { if (!cleaned) diagnoseCleanupFailure(); });
          }
        }, () => undefined);
        session = await waitForAbortable(sessionPromise, controller.signal);
        if (controller.signal.aborted || socket.destroyed) {
          if (!await cleanupSession()) diagnoseCleanupFailure();
          finish();
          return;
        }
        const ready = {
          protocolVersion: request.protocolVersion,
          kind: "ready" as const,
          analysisId: request.analysisId,
          runId: request.runId,
          requestId: request.requestId,
          requestedHostname: request.requestedHostname,
        };
        const readyLine = serializeLine(ready, PUBLIC_AUDIT_CAPTURE_ONLY_READY_MAX_BYTES_V1, "response", serverOptions);
        await write(socket, readyLine);
        const result = await waitForAbortable(session.waitForResult(controller.signal), controller.signal);
        if (controller.signal.aborted) throw new Error("capture_cancelled");
        if (!await cleanupSession()) {
          diagnoseCleanupFailure();
          throw new Error("capture_cleanup_failed");
        }
        if (controller.signal.aborted) throw new Error("capture_cancelled");
        const response = {
          protocolVersion: request.protocolVersion,
          kind: "result" as const,
          analysisId: request.analysisId,
          runId: request.runId,
          requestId: request.requestId,
          requestedHostname: request.requestedHostname,
          captureResult: result,
        };
        const parsed = parsePublicAuditCaptureOnlyResultV1(response, request, {
          now: readNow,
          maximumDurationMs: RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
        });
        const resultLine = serializeLine(parsed, PUBLIC_AUDIT_CAPTURE_ONLY_RESULT_MAX_BYTES_V1, "response", serverOptions);
        await write(socket, resultLine);
        socket.end();
        finish();
      } catch (error) {
        if (!settled) {
          const tooLarge = error instanceof Error && error.message === "public_audit_capture_only_result_too_large";
          await fail("response", tooLarge ? "result_too_large" : "capture_failed");
        }
      }
    }
    });
  }
}

function serializeLine(
  value: unknown,
  maxBytes: number,
  stage: PublicAuditCaptureOnlyCoordinatorDiagnosticV1["stage"],
  options: PublicAuditCaptureOnlyCoordinatorServerOptionsV1,
): Buffer {
  let line: Buffer;
  try {
    line = encodePublicAuditCaptureOnlyJsonLineV1(value, maxBytes);
  } catch {
    const code = maxBytes === PUBLIC_AUDIT_CAPTURE_ONLY_RESULT_MAX_BYTES_V1 ? "result_too_large" : "result_invalid";
    diagnose(options, { stage, code });
    throw new Error(maxBytes === PUBLIC_AUDIT_CAPTURE_ONLY_RESULT_MAX_BYTES_V1
      ? "public_audit_capture_only_result_too_large"
      : "public_audit_capture_only_response_too_large");
  }
  return line;
}

function write(socket: Socket, bytes: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.write(bytes, (error?: Error | null) => error ? reject(new Error("capture_socket_write_failed")) : resolve());
  });
}

function validateOptions(options: PublicAuditCaptureOnlyCoordinatorServerOptionsV1): void {
  if (!options || typeof options.socketPath !== "string" || options.socketPath.length === 0 ||
      !Number.isSafeInteger(options.socketUid) || options.socketUid < 0 ||
      !Number.isSafeInteger(options.socketGid) || options.socketGid < 0 ||
      typeof options.createSession !== "function" ||
      options.now !== undefined && typeof options.now !== "function" ||
      options.onDiagnostic !== undefined && typeof options.onDiagnostic !== "function") {
    throw new Error("public_audit_capture_only_coordinator_configuration_invalid");
  }
}

function diagnose(options: PublicAuditCaptureOnlyCoordinatorServerOptionsV1, event: PublicAuditCaptureOnlyCoordinatorDiagnosticV1): void {
  try { options.onDiagnostic?.(event); } catch { /* Diagnostics do not alter protocol state. */ }
}

function listen(server: Server, socketPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = () => { server.removeListener("listening", onListening); reject(new Error("public_audit_capture_only_socket_listen_failed")); };
    const onListening = () => { server.removeListener("error", onError); resolve(); };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(socketPath);
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

function waitForBoolean(operation: Promise<boolean>, deadlineAt: number): Promise<boolean> {
  const remainingMs = deadlineAt - Date.now();
  if (remainingMs <= 0) return Promise.resolve(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), remainingMs);
  });
  return Promise.race([operation, deadline]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function waitForAbortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    const onAbort = () => {
      cleanup();
      reject(new Error("public_audit_capture_only_cancelled"));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    operation.then((value) => {
      cleanup();
      resolve(value);
    }, (error: unknown) => {
      cleanup();
      reject(error);
    });
  });
}
