import { createConnection } from "node:net";
import type { Readable, Writable } from "node:stream";
import {
  PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CONTROL_HOST_V2,
  PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CONTROL_PORT_V2,
} from "./public-audit-luna-recheck-proxy-control-server-v2.js";
import {
  PUBLIC_AUDIT_LUNA_RECHECK_PROXY_REQUEST_LIMIT_V2,
  PUBLIC_AUDIT_LUNA_RECHECK_PROXY_RESPONSE_LIMIT_V2,
  parsePublicAuditLunaRecheckProxyRequestV2,
  parsePublicAuditLunaRecheckProxyResponseV2,
} from "./public-audit-luna-recheck-proxy-protocol-v2.js";

export const PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CLI_ERRORS_V2 = [
  "public_audit_luna_recheck_proxy_cli_request_invalid",
  "public_audit_luna_recheck_proxy_cli_connect_failed",
  "public_audit_luna_recheck_proxy_cli_response_invalid",
  "public_audit_luna_recheck_proxy_cli_stdout_failed",
] as const;
type CliErrorV2 = (typeof PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CLI_ERRORS_V2)[number];

/** Bridges one strict JSON CLI line to the V2 loopback length-prefixed protocol. */
export async function runPublicAuditLunaRecheckProxyControlCliV2(
  input: Readable,
  output: Writable,
  options: { port?: number } = {},
): Promise<void> {
  const request = parsePublicAuditLunaRecheckProxyRequestV2(await readOneJsonLine(input));
  const port = options.port ?? PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CONTROL_PORT_V2;
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) fail("public_audit_luna_recheck_proxy_cli_request_invalid");
  const response = await exchangeControlFrame(request, port);
  let line: string;
  try { line = `${JSON.stringify(parsePublicAuditLunaRecheckProxyResponseV2(response, request))}\n`; }
  catch { fail("public_audit_luna_recheck_proxy_cli_response_invalid"); }
  if (Buffer.byteLength(line, "utf8") > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_RESPONSE_LIMIT_V2) {
    fail("public_audit_luna_recheck_proxy_cli_response_invalid");
  }
  await writeOutput(output, line);
}

async function readOneJsonLine(input: Readable): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of input) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
      total += bytes.byteLength;
      if (total > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_REQUEST_LIMIT_V2) fail("public_audit_luna_recheck_proxy_cli_request_invalid");
      chunks.push(Buffer.from(bytes));
    }
    const bytes = Buffer.concat(chunks, total);
    if (bytes.length < 2 || bytes[bytes.length - 1] !== 0x0a || bytes.subarray(0, -1).includes(0x0a) || bytes.includes(0x0d)) {
      fail("public_audit_luna_recheck_proxy_cli_request_invalid");
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, -1))) as unknown;
  } catch {
    fail("public_audit_luna_recheck_proxy_cli_request_invalid");
  }
}

function exchangeControlFrame(request: unknown, port: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let socket;
    try { socket = createConnection({ host: PUBLIC_AUDIT_LUNA_RECHECK_PROXY_CONTROL_HOST_V2, port }); }
    catch { reject(new Error("public_audit_luna_recheck_proxy_cli_connect_failed")); return; }
    const requestPayload = Buffer.from(JSON.stringify(request), "utf8");
    if (requestPayload.byteLength < 2 || requestPayload.byteLength > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_REQUEST_LIMIT_V2) {
      socket.destroy();
      reject(new Error("public_audit_luna_recheck_proxy_cli_request_invalid"));
      return;
    }
    const requestFrame = Buffer.allocUnsafe(requestPayload.byteLength + 4);
    requestFrame.writeUInt32BE(requestPayload.byteLength, 0);
    requestPayload.copy(requestFrame, 4);

    const chunks: Buffer[] = [];
    let total = 0;
    let expectedBytes: number | null = null;
    let settled = false;
    const timeout = setTimeout(() => fail("public_audit_luna_recheck_proxy_cli_connect_failed"), 25_000);
    const fail = (code: CliErrorV2): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      socket.destroy();
      reject(new Error(code));
    };
    const onData = (chunk: Buffer): void => {
      total += chunk.byteLength;
      if (total > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_RESPONSE_LIMIT_V2 + 4) {
        fail("public_audit_luna_recheck_proxy_cli_response_invalid");
        return;
      }
      chunks.push(Buffer.from(chunk));
      const bytes = Buffer.concat(chunks, total);
      if (expectedBytes === null && bytes.length >= 4) {
        expectedBytes = bytes.readUInt32BE(0);
        if (expectedBytes < 2 || expectedBytes > PUBLIC_AUDIT_LUNA_RECHECK_PROXY_RESPONSE_LIMIT_V2) {
          fail("public_audit_luna_recheck_proxy_cli_response_invalid");
          return;
        }
      }
      if (expectedBytes === null || bytes.length < expectedBytes + 4) return;
      if (bytes.length !== expectedBytes + 4) {
        fail("public_audit_luna_recheck_proxy_cli_response_invalid");
        return;
      }
      let result: unknown;
      try { result = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(4))) as unknown; }
      catch { fail("public_audit_luna_recheck_proxy_cli_response_invalid"); return; }
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      socket.end();
      resolve(result);
    };
    socket.once("connect", () => socket.write(requestFrame));
    socket.on("data", onData);
    socket.once("end", () => { if (!settled) fail("public_audit_luna_recheck_proxy_cli_response_invalid"); });
    socket.once("error", () => fail("public_audit_luna_recheck_proxy_cli_connect_failed"));
    socket.once("close", () => { if (!settled) fail("public_audit_luna_recheck_proxy_cli_response_invalid"); });
  });
}

function writeOutput(stream: Writable, line: string): Promise<void> {
  return new Promise((resolve, reject) => stream.write(line, (error?: Error | null) =>
    error ? reject(new Error("public_audit_luna_recheck_proxy_cli_stdout_failed")) : resolve()));
}

function fail(code: CliErrorV2): never { throw new Error(code); }
