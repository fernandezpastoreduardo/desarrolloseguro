import { createConnection } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_REQUEST_BYTES_V1,
  PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_RESPONSE_BYTES_V1,
  type PublicAuditCaptureProxyDnsControlRequestV1,
  type PublicAuditCaptureProxyDnsFactsResponseV1,
} from "./public-audit-capture-proxy-dns-control-protocol-v1.js";
import {
  PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_PORT_V1,
  startPublicAuditCaptureProxyDnsControlServerV1,
  type PublicAuditCaptureProxyDnsControlServerV1,
} from "./public-audit-capture-proxy-dns-control-server-v1.js";

const analysisId = "11111111-1111-4111-8111-111111111111";
const runId = "22222222-2222-4222-8222-222222222222";
const requestId = "33333333-3333-4333-8333-333333333333";
const facts: PublicAuditCaptureProxyDnsFactsResponseV1 = {
  protocolVersion: 1,
  kind: "dns_facts",
  analysisId,
  runId,
  requestId,
  branch: "accept_withdraw",
  status: "complete",
  causeCode: null,
  attemptsConsumed: 0,
  observations: [],
};

describe("public audit capture proxy DNS control server v1", () => {
  let server: PublicAuditCaptureProxyDnsControlServerV1 | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it("binds loopback and serializes the legal context sequence before its one facts read", async () => {
    const calls: string[] = [];
    server = await startPublicAuditCaptureProxyDnsControlServerV1({
      port: 0,
      setContext: async (request) => { calls.push(`context:${request.contextSequence}`); },
      readFacts: async () => { calls.push("facts"); return facts; },
    });
    expect(server.address.address).toBe("127.0.0.1");
    expect(PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_PORT_V1).toBeGreaterThan(0);

    const contexts = [
      ["before_consent", "initial"],
      ["accepted", "after_action"],
      ["accepted", "after_reload"],
      ["after_withdrawal", "after_action"],
      ["after_withdrawal", "after_reload"],
    ] as const;
    for (const [index, [phase, checkpoint]] of contexts.entries()) {
      const request = setContext(index + 1, phase, checkpoint);
      const response = await exchange(server.address.port, request);
      expect(response).toMatchObject({
        kind: "context_set", branch: "accept_withdraw", phase, checkpoint,
        contextSequence: index + 1, status: "accepted",
      });
    }

    expect(await exchange(server.address.port, { protocolVersion: 1, kind: "read_dns_facts", analysisId, runId, requestId }))
      .toEqual(facts);
    await expectClosed(server.address.port, { protocolVersion: 1, kind: "read_dns_facts", analysisId, runId, requestId });
    expect(calls).toEqual(["context:1", "context:2", "context:3", "context:4", "context:5", "facts"]);
  });

  it("serializes concurrent duplicate facts reads and calls the reader once", async () => {
    let releaseRead!: (value: typeof facts) => void;
    const readFacts = vi.fn(() => new Promise<typeof facts>((resolve) => { releaseRead = resolve; }));
    server = await startPublicAuditCaptureProxyDnsControlServerV1({
      port: 0,
      setContext: async () => undefined,
      readFacts,
    });
    await exchange(server.address.port, setContext(1, "before_consent", "initial"));
    const read = { protocolVersion: 1, kind: "read_dns_facts", analysisId, runId, requestId } as const;
    const first = exchange(server.address.port, read);
    const second = exchangeClosedAfterRequest(server.address.port, read);
    await vi.waitFor(() => expect(readFacts).toHaveBeenCalledOnce());
    releaseRead(facts);
    expect(await first).toEqual(facts);
    await expect(second).resolves.toBeNull();
    expect(readFacts).toHaveBeenCalledOnce();
  });

  it.each([
    ["oversized request", `${"x".repeat(PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_REQUEST_BYTES_V1)}\n`],
    ["malformed JSON", "{bad json}\n"],
    ["multiple lines", `${JSON.stringify(setContext(1, "before_consent", "initial"))}\n{}\n`],
    ["extra bytes after line", `${JSON.stringify(setContext(1, "before_consent", "initial"))}\nextra`],
    ["missing LF", JSON.stringify(setContext(1, "before_consent", "initial"))],
  ])("closes without response for %s", async (_label, payload) => {
    server = await startPublicAuditCaptureProxyDnsControlServerV1({
      port: 0,
      setContext: vi.fn(),
      readFacts: vi.fn(async () => facts),
    });
    const response = await rawExchange(server.address.port, payload);
    expect(response).toBeNull();
  });

  it("rejects an oversized facts response without writing it", async () => {
    server = await startPublicAuditCaptureProxyDnsControlServerV1({
      port: 0,
      setContext: async () => undefined,
      readFacts: async () => ({ ...facts, extra: "x".repeat(PUBLIC_AUDIT_CAPTURE_PROXY_DNS_CONTROL_MAX_RESPONSE_BYTES_V1) }),
    });
    await exchange(server.address.port, setContext(1, "before_consent", "initial"));
    expect(await rawExchange(server.address.port, JSON.stringify({
      protocolVersion: 1, kind: "read_dns_facts", analysisId, runId, requestId,
    }) + "\n")).toBeNull();
  });

  it("does not log or write protocol material to stdout", async () => {
    const write = vi.spyOn(process.stdout, "write");
    server = await startPublicAuditCaptureProxyDnsControlServerV1({
      port: 0,
      setContext: async () => undefined,
      readFacts: async () => facts,
    });
    await exchange(server.address.port, setContext(1, "before_consent", "initial"));
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });
});

function setContext(contextSequence: number, phase: string, checkpoint: string): PublicAuditCaptureProxyDnsControlRequestV1 {
  return {
    protocolVersion: 1,
    kind: "set_context",
    analysisId,
    runId,
    requestId,
    branch: "accept_withdraw",
    phase,
    checkpoint,
    contextSequence,
  } as PublicAuditCaptureProxyDnsControlRequestV1;
}

async function exchange(port: number, request: unknown): Promise<unknown> {
  const raw = await rawExchange(port, `${JSON.stringify(request)}\n`);
  if (raw === null) throw new Error("dns_control_server_closed_without_response");
  return JSON.parse(raw.trimEnd()) as unknown;
}

async function expectClosed(port: number, request: unknown): Promise<void> {
  await expect(rawExchange(port, `${JSON.stringify(request)}\n`)).resolves.toBeNull();
}

async function exchangeClosedAfterRequest(port: number, request: unknown): Promise<string | null> {
  return rawExchange(port, `${JSON.stringify(request)}\n`);
}

function rawExchange(port: number, payload: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    let response = "";
    let connected = false;
    socket.once("connect", () => {
      connected = true;
      socket.end(payload);
    });
    socket.on("data", (chunk) => { response += chunk.toString("utf8"); });
    socket.once("end", () => resolve(response || null));
    socket.once("error", (error) => connected ? resolve(response || null) : reject(error));
  });
}
