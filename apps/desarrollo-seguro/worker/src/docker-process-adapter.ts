import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import type { PublicAuditProgressEvent } from "@desarrolloseguro/core";
import { isBrowserProgressMessage } from "./browser-progress-message.js";
import { isPublicAuditV2BrowserProgressLine } from "./public-audit-v2-browser-progress-line.js";
import { parsePerformanceRuntimeDiagnostics, type PerformanceRuntimeDiagnostic } from "./performance-runtime-diagnostics.js";
import { dockerCommandArguments } from "./runtime-container-arguments.js";

export const MAX_DOCKER_COMMAND_OUTPUT_BYTES = 256 * 1024;
export const MAX_DOCKER_ERROR_OUTPUT_BYTES = 4 * 1024;

/** Resultado bruto de un proceso Docker al cerrar: código de salida y bytes recibidos por cada flujo. */
export type DockerProcessExit = { exitCode: number | null; stdoutBytes: number; stderrBytes: number };

export type DockerProcessAdapterOptions = {
  dockerBinary: string;
  dockerSocketPath: string;
  spawnProcess?: DockerSpawn;
  args: string[];
  input?: string;
  signal?: AbortSignal;
  maxOutputBytes?: number;
  allowNonZeroExit?: boolean;
  timeoutMs: number;
  acceptNonZeroStderr?: RegExp;
  onProgress?: (event: PublicAuditProgressEvent) => void;
  /** Recibe cada línea de progreso V2 completa, sin validar: el destino la valida y un fallo corta la ejecución. */
  onPublicAuditV2Progress?: (line: string) => void;
  onRuntimeDiagnostic?: (event: PerformanceRuntimeDiagnostic) => void;
  /** Recibe el resultado bruto al cerrar el proceso; un fallo del destino no cambia la ejecución. */
  onExit?: (exit: DockerProcessExit) => void;
  classifyFailure: (stderr: string) => string;
  onCommandFailure?: (command: string | undefined, stderr: string) => void;
};

type DockerSpawn = (command: string, args: string[], options: { stdio: ["pipe", "pipe", "pipe"] }) => ChildProcessWithoutNullStreams;

/** Executes one Docker CLI command; orchestration and cleanup remain with the coordinator. */
export async function runDockerProcess(options: DockerProcessAdapterOptions): Promise<string> {
  const {
    dockerBinary, dockerSocketPath, args, input, signal,
    maxOutputBytes = MAX_DOCKER_COMMAND_OUTPUT_BYTES,
    allowNonZeroExit = false, timeoutMs, acceptNonZeroStderr,
    onProgress, onPublicAuditV2Progress, onRuntimeDiagnostic, onExit, classifyFailure, onCommandFailure,
    spawnProcess = spawn,
  } = options;
  if (signal?.aborted) throw new Error("request_aborted");
  return new Promise((resolve, reject) => {
    const child = spawnProcess(dockerBinary, dockerCommandArguments(dockerSocketPath, args), {
      stdio: ["pipe", "pipe", "pipe"],
    });
    const chunks: Buffer[] = [];
    const errorChunks: Buffer[] = [];
    let receivedBytes = 0;
    let receivedErrorBytes = 0;
    let pendingStdout = "";
    /** Un carácter UTF-8 puede partirse entre fragmentos: el decodificador lo conserva hasta completarlo. */
    const stdoutDecoder = new StringDecoder("utf8");
    let settled = false;
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      finish(new Error("docker_command_timeout"));
    }, timeoutMs);
    const onAbort = () => {
      child.kill("SIGTERM");
      finish(new Error("request_aborted"));
    };
    const finish = (error?: Error, output = "") => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
      if (error) reject(error);
      else resolve(output);
    };
    child.stdout?.on("data", (chunk: Buffer) => {
      receivedBytes += chunk.byteLength;
      if (receivedBytes > maxOutputBytes) {
        child.kill("SIGTERM");
        finish(new Error("docker_command_output_too_large"));
        return;
      }
      if (!onProgress && !onPublicAuditV2Progress) {
        chunks.push(Buffer.from(chunk));
        return;
      }
      pendingStdout += stdoutDecoder.write(chunk);
      let newline = pendingStdout.indexOf("\n");
      while (newline >= 0) {
        const line = pendingStdout.slice(0, newline);
        pendingStdout = pendingStdout.slice(newline + 1);
        if (!routeProgressLine(line)) chunks.push(Buffer.from(`${line}\n`));
        newline = pendingStdout.indexOf("\n");
      }
    });
    /** Una línea de progreso V2 se entrega en curso y no forma parte de la salida; un fallo del destino corta la ejecución. */
    const routeProgressLine = (line: string): boolean => {
      if (onPublicAuditV2Progress && isPublicAuditV2BrowserProgressLine(line)) {
        try { onPublicAuditV2Progress(line); } catch (error) { child.kill("SIGTERM"); finish(error instanceof Error ? error : new Error("docker_command_output_invalid")); }
        return true;
      }
      if (!onProgress) return false;
      let payload: unknown;
      try { payload = JSON.parse(line) as unknown; } catch { return false; }
      if (!isBrowserProgressMessage(payload)) return false;
      onProgress(payload.progressEvent);
      return true;
    };
    child.stderr?.on("data", (chunk: Buffer) => {
      receivedErrorBytes += chunk.byteLength;
      if (receivedErrorBytes <= MAX_DOCKER_ERROR_OUTPUT_BYTES) errorChunks.push(Buffer.from(chunk));
    });
    child.once("error", () => finish(new Error("docker_runtime_unavailable")));
    // El proceso puede salir sin leer stdin (EPIPE): mismo fallo del adaptador, sin excepción no manejada.
    child.stdin?.on("error", () => finish(new Error("docker_runtime_unavailable")));
    child.once("close", (code) => {
      try { onExit?.({ exitCode: code, stdoutBytes: receivedBytes, stderrBytes: receivedErrorBytes }); } catch { /* Exit reporting must not change the run. */ }
      pendingStdout += stdoutDecoder.end();
      if (pendingStdout.length > 0) chunks.push(Buffer.from(pendingStdout));
      if (onRuntimeDiagnostic && errorChunks.length > 0) {
        const stderr = Buffer.concat(errorChunks).toString("utf8");
        for (const event of parsePerformanceRuntimeDiagnostics(stderr)) {
          try { onRuntimeDiagnostic(event); } catch { /* Diagnostics must not change runtime behavior. */ }
        }
      }
      if (code !== 0 && !allowNonZeroExit) {
        const errorOutput = Buffer.concat(errorChunks).toString("utf8").trim();
        if (acceptNonZeroStderr?.test(errorOutput)) {
          finish(undefined, Buffer.concat(chunks).toString("utf8"));
          return;
        }
        try { onCommandFailure?.(args[0], errorOutput); } catch { /* Failure logging must not change runtime behavior. */ }
        finish(new Error(classifyFailure(errorOutput)));
        return;
      }
      finish(undefined, Buffer.concat(chunks).toString("utf8"));
    });
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) {
      onAbort();
      return;
    }
    child.stdin?.end(input);
  });
}
