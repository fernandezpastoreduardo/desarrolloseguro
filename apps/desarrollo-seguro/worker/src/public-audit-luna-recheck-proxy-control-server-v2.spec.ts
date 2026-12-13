import { createConnection } from "node:net";
import { Readable, Writable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { runPublicAuditLunaRecheckProxyControlCliV2 } from "./public-audit-luna-recheck-proxy-control-cli-v2.js";
import { startPublicAuditLunaRecheckProxyControlServerV2 } from "./public-audit-luna-recheck-proxy-control-server-v2.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174220",
  runId: "123e4567-e89b-42d3-a456-426614174221",
  requestId: "123e4567-e89b-42d3-a456-426614174222",
};
const request = {
  protocolVersion: 2, kind: "recheck", ...identity,
  controlId: "DS-HDR-01", hostname: "example.org", phase: "rejected",
};

async function exchange(port: number, input: unknown): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    const chunks: Buffer[] = [];
    socket.once("connect", () => socket.write(encodeFrame(input)));
    socket.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    const finish = (): void => {
      const bytes = Buffer.concat(chunks);
      if (bytes.length < 4) return resolve("");
      const length = bytes.readUInt32BE(0);
      if (bytes.length !== length + 4) return reject(new Error("proxy_frame_invalid"));
      resolve(bytes.subarray(4).toString("utf8"));
    };
    socket.once("end", finish);
    socket.once("close", finish);
    socket.once("error", () => finish());
  });
}

function encodeFrame(input: unknown): Buffer {
  if (Buffer.isBuffer(input)) return input;
  const payload = Buffer.from(JSON.stringify(input), "utf8");
  const frame = Buffer.allocUnsafe(payload.byteLength + 4);
  frame.writeUInt32BE(payload.byteLength, 0);
  payload.copy(frame, 4);
  return frame;
}

describe("public audit Luna recheck proxy control server V2", () => {
  it("binds loopback and returns only a request-correlated, parsed result", async () => {
    const execute = vi.fn(async (received: { controlId: string; hostname: string; phase: string }) => ({
      protocolVersion: 2, kind: "recheck_result", ...identity,
      controlId: received.controlId, hostname: received.hostname, phase: received.phase,
      status: "rechecked", evidence: { finalScheme: "https", hsts: true },
      requestsCount: 1, bytesCount: 64, causeCode: null,
    }));
    const server = await startPublicAuditLunaRecheckProxyControlServerV2({ identity, execute, port: 0 });
    try {
      expect(server.address.address).toBe("127.0.0.1");
      const line = await exchange(server.address.port, request);
      expect(JSON.parse(line)).toMatchObject({ kind: "recheck_result", ...identity, controlId: "DS-HDR-01",
        hostname: "example.org", phase: "rejected", status: "rechecked", evidence: { hsts: true } });
      expect(execute).toHaveBeenCalledOnce();
    } finally { await server.close(); }
  });

  it("rejects wrong identity, extra network arguments and malformed input before execution", async () => {
    const execute = vi.fn();
    const server = await startPublicAuditLunaRecheckProxyControlServerV2({ identity, execute, port: 0 });
    try {
      for (const invalid of [
        { ...request, runId: identity.analysisId },
        { ...request, url: "https://evil.example/" },
        Buffer.concat([encodeFrame(request), Buffer.from([0])]),
      ]) {
        await expect(exchange(server.address.port, invalid)).resolves.toBe("");
      }
      expect(execute).not.toHaveBeenCalled();
    } finally { await server.close(); }
  });

  it("reduces probe exceptions to a safe unavailable response", async () => {
    const execute = vi.fn(async () => { throw new Error("secret stack/cookie value"); });
    const server = await startPublicAuditLunaRecheckProxyControlServerV2({ identity, execute, port: 0 });
    try {
      const line = await exchange(server.address.port, request);
      expect(JSON.parse(line)).toMatchObject({ status: "unavailable", evidence: {}, requestsCount: 0,
        bytesCount: 0, causeCode: "broker_failed" });
      expect(line).not.toContain("secret stack");
    } finally { await server.close(); }
  });

  it("completes the fixed CLI to loopback server round trip", async () => {
    const server = await startPublicAuditLunaRecheckProxyControlServerV2({
      identity,
      execute: async (received) => ({
        protocolVersion: 2, kind: "recheck_result", ...identity,
        controlId: received.controlId, hostname: received.hostname, phase: received.phase,
        status: "rechecked", evidence: { finalScheme: "https", csp: true },
        requestsCount: 1, bytesCount: 80, causeCode: null,
      }),
      port: 0,
    });
    let stdout = "";
    const output = new Writable({ write(chunk, _encoding, callback) { stdout += String(chunk); callback(); } });
    try {
      await runPublicAuditLunaRecheckProxyControlCliV2(
        Readable.from([`${JSON.stringify(request)}\n`]), output, { port: server.address.port });
      expect(JSON.parse(stdout)).toMatchObject({ kind: "recheck_result", status: "rechecked",
        controlId: "DS-HDR-01", hostname: "example.org", evidence: { csp: true } });
    } finally { await server.close(); }
  });

  it("aborts a running probe when the control client disconnects", async () => {
    let observedSignal: AbortSignal | undefined;
    const server = await startPublicAuditLunaRecheckProxyControlServerV2({
      identity,
      execute: async (_received, signal) => {
        observedSignal = signal;
        await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
        throw new Error("cancelled");
      },
      port: 0,
    });
    const socket = createConnection({ host: "127.0.0.1", port: server.address.port });
    socket.once("connect", () => socket.write(encodeFrame(request)));
    await new Promise<void>((resolve) => {
      const timer = setInterval(() => {
        if (observedSignal) {
          clearInterval(timer);
          socket.destroy();
          resolve();
        }
      }, 5);
    });
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    expect(observedSignal?.aborted).toBe(true);
    await server.close();
  });
});
