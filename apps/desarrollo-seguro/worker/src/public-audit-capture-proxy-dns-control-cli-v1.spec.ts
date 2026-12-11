import { once } from "node:events";
import { createServer, type Socket } from "node:net";
import { Readable, Writable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { runPublicAuditCaptureProxyDnsControlCliV1 } from "./public-audit-capture-proxy-dns-control-cli-v1.js";

const CONTROL_PORT = 43_177;
const REQUEST = Buffer.from('{"protocolVersion":1,"kind":"read_dns_facts"}\n');
const RESPONSE = Buffer.from('{"protocolVersion":1,"kind":"dns_facts"}\n');
const INVALID_REQUEST = "public_audit_capture_proxy_dns_control_cli_request_invalid";
const INVALID_RESPONSE = "public_audit_capture_proxy_dns_control_cli_response_invalid";

const servers: ReturnType<typeof createServer>[] = [];
const sockets = new Set<Socket>();

afterEach(async () => {
  await Promise.all(servers.splice(0).map(async (server) => {
    if (server.listening) {
      const closed = once(server, "close");
      server.close();
      for (const socket of sockets) socket.destroy();
      await closed;
    }
  }));
});

describe("public audit capture proxy DNS control CLI v1", () => {
  it("transports exactly one bounded JSON line over the fixed loopback socket", async () => {
    let received = Buffer.alloc(0);
    const server = await listen((socket) => {
      socket.on("data", (chunk) => { received = Buffer.concat([received, Buffer.from(chunk)]); });
      socket.once("end", () => socket.end(RESPONSE));
    });
    const output = captureOutput();

    await runPublicAuditCaptureProxyDnsControlCliV1(Readable.from([REQUEST]), output.stream);

    expect(server.address()).toMatchObject({ address: "127.0.0.1", port: CONTROL_PORT });
    expect(received).toEqual(REQUEST);
    expect(output.bytes()).toEqual(RESPONSE);
  });

  it.each([
    ["invalid JSON", Buffer.from("{\n")],
    ["multiple lines", Buffer.from('{"a":1}\n{"b":2}\n')],
    ["trailing bytes", Buffer.from('{"a":1}\nextra')],
    ["invalid UTF-8", Buffer.from([0xff, 0x0a])],
  ])("rejects %s request before opening a socket", async (_label, request) => {
    await expect(runPublicAuditCaptureProxyDnsControlCliV1(Readable.from([request]), captureOutput().stream))
      .rejects.toThrow(INVALID_REQUEST);
  });

  it("rejects a request over 4 KiB before opening a socket", async () => {
    const request = Buffer.concat([Buffer.from('{"payload":"'), Buffer.alloc(4_096, 0x61), Buffer.from('"}\n')]);
    await expect(runPublicAuditCaptureProxyDnsControlCliV1(Readable.from([request]), captureOutput().stream))
      .rejects.toThrow(INVALID_REQUEST);
  });

  it.each([
    ["invalid JSON", Buffer.from("{\n")],
    ["multiple lines", Buffer.from('{"a":1}\n{"b":2}\n')],
    ["trailing bytes", Buffer.from('{"a":1}\nextra')],
    ["invalid UTF-8", Buffer.from([0xff, 0x0a])],
  ])("rejects %s response without writing to stdout", async (_label, response) => {
    await listen((socket) => { socket.end(response); });
    const output = captureOutput();
    await expect(runPublicAuditCaptureProxyDnsControlCliV1(Readable.from([REQUEST]), output.stream))
      .rejects.toThrow(INVALID_RESPONSE);
    expect(output.bytes()).toEqual(Buffer.alloc(0));
  });

  it("rejects a response over 1 MiB without writing a partial response", async () => {
    const response = Buffer.concat([Buffer.from('{"payload":"'), Buffer.alloc(1_048_576, 0x61), Buffer.from('"}\n')]);
    await listen((socket) => { socket.end(response); });
    const output = captureOutput();
    await expect(runPublicAuditCaptureProxyDnsControlCliV1(Readable.from([REQUEST]), output.stream))
      .rejects.toThrow(INVALID_RESPONSE);
    expect(output.bytes()).toEqual(Buffer.alloc(0));
  });
});

async function listen(handler: (socket: Socket) => void | Promise<void>) {
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    void handler(socket);
  });
  servers.push(server);
  server.listen(CONTROL_PORT, "127.0.0.1");
  await once(server, "listening");
  return server;
}

function captureOutput() {
  const chunks: Buffer[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  });
  return { stream, bytes: () => Buffer.concat(chunks) };
}
