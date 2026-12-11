import { createServer, connect as netConnect, type AddressInfo, type Server, type Socket } from "node:net";
import { request as httpRequest } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPrivacyEgressProxy } from "./privacy-egress-proxy.js";

const proxies: Array<ReturnType<typeof createPrivacyEgressProxy>> = [];
const servers: Server[] = [];
const clients: Socket[] = [];

afterEach(async () => {
  await Promise.all(proxies.splice(0).map((proxy) => proxy.close()));
  await Promise.all(clients.splice(0).map((socket) => new Promise<void>((resolve) => {
    socket.destroy();
    resolve();
  })));
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

describe("privacy egress proxy", () => {
  it("counts concurrent CONNECT tunnels once and releases a slot when one closes", async () => {
    const target = createServer((socket) => socket.on("data", (chunk) => socket.write(chunk)));
    servers.push(target);
    const targetAddress = await listen(target);
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1",
      maxReceivedBytes: 64,
      lookup: async () => [{ address: "8.8.8.8", family: 4 }],
      connectPinned: () => connectLocal(targetAddress.port),
    });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    const tunnels = await Promise.all(Array.from({ length: 32 }, (_, index) =>
      openTunnel(proxyAddress, `parallel-${index}.example.net:443`)));
    expect(tunnels.every(({ statusCode }) => statusCode === 200)).toBe(true);

    const overLimit = await openTunnel(proxyAddress, "over-limit.example.net:443");
    expect(overLimit.statusCode).toBe(509);
    overLimit.socket.destroy();

    const firstTunnel = tunnels[0]!;
    const firstClosed = new Promise<void>((resolve) => firstTunnel.socket.once("close", resolve));
    firstTunnel.socket.end();
    await firstClosed;
    const replacement = await openTunnel(proxyAddress, "replacement.example.net:443");
    expect(replacement.statusCode).toBe(200);
  });

  it("pins CONNECT traffic and counts response bytes without recording payloads", async () => {
    const target = createServer((socket) => socket.on("data", (chunk) => socket.write(chunk)));
    servers.push(target);
    const targetAddress = await listen(target);
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1",
      maxReceivedBytes: 64,
      lookup: async () => [{ address: "8.8.8.8", family: 4 }],
      connectPinned: () => connectLocal(targetAddress.port),
    });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    const response = await connectThroughProxy(proxyAddress, "public.example.net:443", "hello");

    expect(response.statusCode).toBe(200);
    expect(response.payload).toBe("hello");
    expect(proxy.stats()).toMatchObject({ openedConnections: 1, receivedBytes: 5, budgetExceeded: false });
  });

  it("stops tunnels as soon as the aggregate received-byte budget is exceeded", async () => {
    const target = createServer((socket) => socket.on("data", () => socket.write("response-too-large")));
    servers.push(target);
    const targetAddress = await listen(target);
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1",
      maxReceivedBytes: 4,
      lookup: async () => [{ address: "8.8.8.8", family: 4 }],
      connectPinned: () => connectLocal(targetAddress.port),
    });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    await connectThroughProxy(proxyAddress, "public.example.net:443", "start");

    expect(proxy.stats().receivedBytes).toBe(4);
    expect(proxy.stats().budgetExceeded).toBe(true);
  });

  it("rejects private DNS answers before opening an upstream connection", async () => {
    let connected = false;
    const target = createServer(() => { connected = true; });
    servers.push(target);
    const targetAddress = await listen(target);
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1",
      maxReceivedBytes: 64,
      lookup: async () => [{ address: "169.254.169.254", family: 4 }],
      connectPinned: () => connectLocal(targetAddress.port),
    });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    const response = await connectThroughProxy(proxyAddress, "metadata.example.net:443", "unused");

    expect(response.statusCode).toBe(502);
    expect(connected).toBe(false);
  });

  it("uses one DNS lookup for CONNECT and reports only the sanitized public-capture observation", async () => {
    const target = createServer((socket) => socket.on("data", (chunk) => socket.write(chunk)));
    servers.push(target);
    const targetAddress = await listen(target);
    const attempt = {
      localSequence: 1, contextSequence: 1, branch: "reject" as const,
      phase: "before_consent" as const, checkpoint: "initial" as const, hostname: "public.example.net",
    };
    const completeResolution = vi.fn();
    const beginResolution = vi.fn(() => attempt);
    const lookup = vi.fn(async () => [
      { address: "8.8.8.8", family: 4 },
      { address: "2001:4860:4860::8888", family: 6 },
    ]);
    const connectPinned = vi.fn(() => connectLocal(targetAddress.port));
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1",
      maxReceivedBytes: 64,
      lookup,
      connectPinned,
      dnsObserver: { beginResolution, completeResolution },
    });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    const response = await connectThroughProxy(proxyAddress, "public.example.net:443", "hello");

    expect(response.statusCode).toBe(200);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(beginResolution).toHaveBeenCalledOnce();
    expect(beginResolution).toHaveBeenCalledWith("public.example.net");
    expect(completeResolution).toHaveBeenCalledOnce();
    expect(completeResolution).toHaveBeenCalledWith(attempt, {
      hostname: "public.example.net",
      status: "resolved",
      aRecordCount: 1,
      aaaaRecordCount: 1,
      addressClass: "unknown",
      authorization: "authorized",
    });
    expect(JSON.stringify(completeResolution.mock.calls)).not.toContain("8.8.8.8");
    expect(JSON.stringify(completeResolution.mock.calls)).not.toContain("2001:4860:4860::8888");
    expect(connectPinned).toHaveBeenCalledWith("8.8.8.8", 443);
  });

  it("reports a blocked HTTP DNS result without changing the existing deny decision", async () => {
    const attempt = {
      localSequence: 1, contextSequence: 1, branch: "reject" as const,
      phase: "before_consent" as const, checkpoint: "initial" as const, hostname: "private.example.net",
    };
    const completeResolution = vi.fn();
    const beginResolution = vi.fn(() => attempt);
    const lookup = vi.fn(async () => [{ address: "10.20.30.40", family: 4 }]);
    const connectPinned = vi.fn(() => { throw new Error("must_not_connect"); });
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1",
      maxReceivedBytes: 64,
      lookup,
      connectPinned,
      dnsObserver: { beginResolution, completeResolution },
    });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    const statusCode = await new Promise<number>((resolve, reject) => {
      const request = httpRequest({
        host: "127.0.0.1",
        port: proxyAddress.port,
        method: "GET",
        path: "http://private.example.net/robots.txt",
        headers: { Host: "private.example.net" },
      }, (response) => {
        response.resume();
        response.on("end", () => resolve(response.statusCode ?? 0));
      });
      request.once("error", reject);
      request.end();
    });

    expect(statusCode).toBe(502);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(beginResolution).toHaveBeenCalledWith("private.example.net");
    expect(completeResolution).toHaveBeenCalledWith(attempt, {
      hostname: "private.example.net",
      status: "resolved",
      aRecordCount: 1,
      aaaaRecordCount: 0,
      addressClass: "contains_non_public",
      authorization: "blocked",
    });
    expect(connectPinned).not.toHaveBeenCalled();
  });

  it("reports DNS lookup failures with a sanitized observation and still rejects CONNECT", async () => {
    const attempt = {
      localSequence: 1, contextSequence: 1, branch: "reject" as const,
      phase: "before_consent" as const, checkpoint: "initial" as const, hostname: "failure.example.net",
    };
    const completeResolution = vi.fn();
    const beginResolution = vi.fn(() => attempt);
    const lookup = vi.fn(async () => { throw new Error("secret resolver detail"); });
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1",
      maxReceivedBytes: 64,
      lookup,
      dnsObserver: { beginResolution, completeResolution },
    });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    const response = await connectThroughProxy(proxyAddress, "failure.example.net:443", "unused");

    expect(response.statusCode).toBe(502);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(completeResolution).toHaveBeenCalledWith(attempt, {
      hostname: "failure.example.net",
      status: "resolution_failed",
      aRecordCount: null,
      aaaaRecordCount: null,
      addressClass: "unknown",
      authorization: "unknown",
    });
    expect(JSON.stringify(completeResolution.mock.calls)).not.toContain("secret resolver detail");
  });

  it("keeps the existing pinned connection when DNS metadata exceeds the observation answer cap", async () => {
    const target = createServer((socket) => socket.on("data", (chunk) => socket.write(chunk)));
    servers.push(target);
    const targetAddress = await listen(target);
    const attempt = {
      localSequence: 1, contextSequence: 1, branch: "reject" as const,
      phase: "before_consent" as const, checkpoint: "initial" as const, hostname: "many.example.net",
    };
    const completeResolution = vi.fn(() => false);
    const beginResolution = vi.fn(() => attempt);
    const lookup = vi.fn(async () => Array.from({ length: 33 }, (_, index) => ({
      address: `8.8.8.${index + 1}`,
      family: 4,
    })));
    const connectPinned = vi.fn(() => connectLocal(targetAddress.port));
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1",
      maxReceivedBytes: 64,
      lookup,
      connectPinned,
      dnsObserver: { beginResolution, completeResolution },
    });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    const response = await connectThroughProxy(proxyAddress, "many.example.net:443", "hello");

    expect(response.statusCode).toBe(200);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(completeResolution).toHaveBeenCalledWith(attempt, {
      hostname: "many.example.net",
      status: "incomplete",
      causeCode: "dns_observation_limit_exceeded",
    });
    expect(connectPinned).toHaveBeenCalledWith("8.8.8.1", 443);
  });

  it("fails closed before DNS when the public-capture observer has no valid context or quota", async () => {
    const completeResolution = vi.fn();
    const beginResolution = vi.fn(() => null);
    const lookup = vi.fn(async () => [{ address: "8.8.8.8", family: 4 }]);
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1",
      maxReceivedBytes: 64,
      lookup,
      dnsObserver: { beginResolution, completeResolution },
    });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    const response = await connectThroughProxy(proxyAddress, "uncaptured.example.net:443", "unused");

    expect(response.statusCode).toBe(502);
    expect(beginResolution).toHaveBeenCalledWith("uncaptured.example.net");
    expect(lookup).not.toHaveBeenCalled();
    expect(completeResolution).not.toHaveBeenCalled();
  });

  it("preserves legacy lookup behavior and never calls an observer when the opt-in is absent", async () => {
    const target = createServer((socket) => socket.on("data", (chunk) => socket.write(chunk)));
    servers.push(target);
    const targetAddress = await listen(target);
    const lookup = vi.fn(async () => [{ address: "8.8.8.8", family: 4 }]);
    const connectPinned = vi.fn(() => connectLocal(targetAddress.port));
    const proxy = createPrivacyEgressProxy({ host: "127.0.0.1", maxReceivedBytes: 64, lookup, connectPinned });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    const response = await connectThroughProxy(proxyAddress, "legacy.example.net:443", "hello");

    expect(response.statusCode).toBe(200);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(connectPinned).toHaveBeenCalledWith("8.8.8.8", 443);
  });

  it("blocks non-read methods on clear HTTP proxy requests", async () => {
    const proxy = createPrivacyEgressProxy({ host: "127.0.0.1", maxReceivedBytes: 64 });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    const statusCode = await new Promise<number>((resolve, reject) => {
      const request = httpRequest({
        host: "127.0.0.1",
        port: proxyAddress.port,
        method: "POST",
        path: "http://public.example.net/consent",
        headers: { Host: "public.example.net" },
      }, (response) => {
        response.resume();
        response.on("end", () => resolve(response.statusCode ?? 0));
      });
      request.once("error", reject);
      request.end();
    });

    expect(statusCode).toBe(405);
  });
});

function listen(server: Server): Promise<AddressInfo> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(server.address() as AddressInfo);
    });
  });
}

function connectLocal(port: number): Socket {
  const socket = netConnect({ host: "127.0.0.1", port });
  clients.push(socket);
  return socket;
}

function connectThroughProxy(
  address: AddressInfo,
  authority: string,
  payload: string,
): Promise<{ statusCode: number; payload: string }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      host: "127.0.0.1",
      port: address.port,
      method: "CONNECT",
      path: authority,
    });
    request.once("error", reject);
    request.once("connect", (response, socket, head) => {
      clients.push(socket);
      let received = head.toString();
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error("proxy_test_timeout"));
      }, 2_000);
      socket.on("data", (chunk: Buffer) => {
        received += chunk.toString();
        if (received.includes(payload)) {
          clearTimeout(timer);
          resolve({ statusCode: response.statusCode ?? 0, payload: received.slice(received.indexOf(payload)) });
          socket.end();
        }
      });
      socket.on("close", () => {
        clearTimeout(timer);
        if (!received.includes(payload)) resolve({ statusCode: response.statusCode ?? 0, payload: received });
      });
      socket.write(payload);
    });
    request.end();
  });
}

function openTunnel(
  address: AddressInfo,
  authority: string,
): Promise<{ statusCode: number; socket: Socket }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      host: "127.0.0.1",
      port: address.port,
      method: "CONNECT",
      path: authority,
    });
    request.once("error", reject);
    request.once("connect", (response, socket) => {
      clients.push(socket);
      resolve({ statusCode: response.statusCode ?? 0, socket });
    });
    request.end();
  });
}
