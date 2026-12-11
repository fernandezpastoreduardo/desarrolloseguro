import { createConnection } from "node:net";
import type { Readable, Writable } from "node:stream";

export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_HOST_V1 = "127.0.0.1" as const;
export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_PORT_V1 = 43_177;
export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_MAX_REQUEST_BYTES_V1 = 4 * 1024;
export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_MAX_RESPONSE_BYTES_V1 = 1024 * 1024;

export const PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_ERRORS_V1 = [
  "public_audit_capture_proxy_dns_control_cli_request_invalid",
  "public_audit_capture_proxy_dns_control_cli_connect_failed",
  "public_audit_capture_proxy_dns_control_cli_response_invalid",
  "public_audit_capture_proxy_dns_control_cli_stdout_failed",
] as const;

type CliErrorV1 = (typeof PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_ERRORS_V1)[number];

/** Transports one strict JSON line to the fixed proxy-local control socket. */
export async function runPublicAuditCaptureProxyDnsControlCliV1(
  input: Readable,
  output: Writable,
): Promise<void> {
  const request = await readOneJsonLine(
    input,
    PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_MAX_REQUEST_BYTES_V1,
    "public_audit_capture_proxy_dns_control_cli_request_invalid",
  );
  const response = await exchangeControlFrame(request);
  await writeOutput(output, response);
}

async function readOneJsonLine(stream: Readable, maxBytes: number, error: CliErrorV1): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of stream) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
      total += bytes.length;
      if (total > maxBytes) throw new Error(error);
      chunks.push(bytes);
    }
  } catch {
    throw new Error(error);
  }

  const frame = Buffer.concat(chunks, total);
  validateJsonLine(frame, maxBytes, error);
  return frame;
}

function validateJsonLine(frame: Buffer, maxBytes: number, error: CliErrorV1): void {
  if (frame.length < 2 || frame.length > maxBytes || frame[frame.length - 1] !== 0x0a ||
      frame.subarray(0, -1).includes(0x0a) || frame.includes(0x0d)) {
    throw new Error(error);
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(frame.subarray(0, -1));
    JSON.parse(text) as unknown;
  } catch {
    throw new Error(error);
  }
}

function exchangeControlFrame(request: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    let socket;
    try {
      socket = createConnection({
        host: PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_HOST_V1,
        port: PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_PORT_V1,
      });
    } catch {
      reject(new Error("public_audit_capture_proxy_dns_control_cli_connect_failed"));
      return;
    }

    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    let receivedEnd = false;

    const fail = (error: CliErrorV1): void => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(new Error(error));
    };

    socket.once("connect", () => socket.end(request));
    socket.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_MAX_RESPONSE_BYTES_V1) {
        fail("public_audit_capture_proxy_dns_control_cli_response_invalid");
        return;
      }
      chunks.push(Buffer.from(chunk));
    });
    socket.once("end", () => {
      receivedEnd = true;
      const response = Buffer.concat(chunks, total);
      try {
        validateJsonLine(
          response,
          PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_CLI_MAX_RESPONSE_BYTES_V1,
          "public_audit_capture_proxy_dns_control_cli_response_invalid",
        );
        settled = true;
        resolve(response);
      } catch {
        fail("public_audit_capture_proxy_dns_control_cli_response_invalid");
      }
    });
    socket.once("error", () => fail("public_audit_capture_proxy_dns_control_cli_connect_failed"));
    socket.once("close", () => {
      if (!receivedEnd) fail("public_audit_capture_proxy_dns_control_cli_response_invalid");
    });
  });
}

function writeOutput(stream: Writable, response: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.write(response, (error?: Error | null) => {
      if (error) reject(new Error("public_audit_capture_proxy_dns_control_cli_stdout_failed"));
      else resolve();
    });
  });
}
