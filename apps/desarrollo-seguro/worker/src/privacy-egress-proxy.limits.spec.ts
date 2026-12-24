import { createServer, connect as netConnect, Socket, type AddressInfo, type Server } from "node:net";
import { request as httpRequest } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createPrivacyEgressProxy } from "./privacy-egress-proxy.js";
import type { PrivacyDnsLookup } from "./privacy-egress-policy.js";

type Proxy = ReturnType<typeof createPrivacyEgressProxy>;

const proxies: Proxy[] = [];
const servers: Server[] = [];
const sockets: Socket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.destroy();
  await Promise.all(proxies.splice(0).map((proxy) => proxy.close()));
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

describe("privacy egress proxy: límites de configuración, cabeceras, presupuesto y tiempo", () => {
  describe("configuración inválida", () => {
    it.each([
      ["maxReceivedBytes 0", { maxReceivedBytes: 0 }],
      ["maxReceivedBytes fraccionario", { maxReceivedBytes: 1.5 }],
      ["maxReceivedBytes NaN", { maxReceivedBytes: Number.NaN }],
      ["maxActiveTunnels 0", { maxReceivedBytes: 64, maxActiveTunnels: 0 }],
      ["maxActiveTunnels por encima de 128", { maxReceivedBytes: 64, maxActiveTunnels: 129 }],
      ["maxTotalConnections menor que maxActiveTunnels", { maxReceivedBytes: 64, maxActiveTunnels: 32, maxTotalConnections: 31 }],
      ["maxTotalConnections por encima de 300", { maxReceivedBytes: 64, maxTotalConnections: 301 }],
    ])("se rechaza al construir el proxy con %s", (_name, options) => {
      expect(() => createPrivacyEgressProxy(options)).toThrow("privacy_proxy_configuration_invalid");
    });
  });

  describe("cabeceras y formato de autoridad en peticiones HTTP y CONNECT", () => {
    it.each([
      ["Authorization", { Authorization: "Basic c2VjcmV0" }],
      ["Transfer-Encoding", { "Transfer-Encoding": "chunked" }],
    ])("GET con %s se rechaza con 403 sin consultar DNS", async (_name, extraHeaders) => {
      const dns = dnsStub();
      const proxy = createPrivacyEgressProxy({ host: "127.0.0.1", maxReceivedBytes: 64, lookup: dns.lookup });
      proxies.push(proxy);
      const address = await proxy.listen();

      const statusCode = await requestHttp(address, "GET", "http://limits.example.net/", "limits.example.net", extraHeaders);

      expect(statusCode).toBe(403);
      expect(dns.calls).toEqual([]);
    });

    it("GET con cuerpo (Content-Length distinto de 0) se rechaza con 403 sin consultar DNS", async () => {
      const dns = dnsStub();
      const proxy = createPrivacyEgressProxy({ host: "127.0.0.1", maxReceivedBytes: 64, lookup: dns.lookup });
      proxies.push(proxy);
      const address = await proxy.listen();

      const statusCode = await requestHttp(address, "GET", "http://limits.example.net/", "limits.example.net", { "Content-Length": "5" }, "hello");

      expect(statusCode).toBe(403);
      expect(dns.calls).toEqual([]);
    });

    it("CONNECT con autoridad de más de 512 bytes se rechaza con 403 sin consultar DNS", async () => {
      const dns = dnsStub();
      const proxy = createPrivacyEgressProxy({ host: "127.0.0.1", maxReceivedBytes: 64, lookup: dns.lookup });
      proxies.push(proxy);
      const address = await proxy.listen();

      const outcome = await openTunnelRaw(address, `${"a".repeat(520)}.example.net:443`);

      expect(outcome).toBe(403);
      expect(dns.calls).toEqual([]);
    });
  });

  describe("presupuesto agregado de bytes recibidos", () => {
    it("tras agotar el presupuesto el proxy deja de aceptar conexiones nuevas (fail-closed)", async () => {
      const target = createServer((socket) => socket.on("data", () => socket.write("response-too-large")));
      servers.push(target);
      const targetAddress = await listen(target);
      const dns = dnsStub();
      const proxy = createPrivacyEgressProxy({
        host: "127.0.0.1",
        maxReceivedBytes: 4,
        lookup: dns.lookup,
        connectPinned: () => connectLocal(targetAddress.port),
      });
      proxies.push(proxy);
      const address = await proxy.listen();

      await exchangeOnTunnel(address, "first.example.net:443", "start");
      expect(proxy.stats()).toMatchObject({ budgetExceeded: true, receivedBytes: 4 });

      // El proxy cierra su servidor al agotar el presupuesto: una conexión nueva no llega a abrir upstream.
      await expect(openTunnelRaw(address, "later.example.net:443")).rejects.toMatchObject({ code: "ECONNREFUSED" });
      expect(dns.calls).toEqual(["first.example.net"]);
      expect(proxy.stats().receivedBytes).toBe(4);
    });
  });

  describe("tiempo: conexión upstream y ociosidad del túnel", () => {
    it("un upstream que nunca completa la conexión produce 502 tras el tiempo límite", async () => {
      const dns = dnsStub();
      const proxy = createPrivacyEgressProxy({
        host: "127.0.0.1",
        maxReceivedBytes: 64,
        lookup: dns.lookup,
        connectPinned: () => new Socket(),
      });
      proxies.push(proxy);
      const address = await proxy.listen();

      const started = Date.now();
      const outcome = await openTunnelRaw(address, "stalled.example.net:443");

      expect(outcome).toBe(502);
      expect(Date.now() - started).toBeGreaterThanOrEqual(4_500);
      expect(Date.now() - started).toBeLessThan(10_000);
    }, 15_000);

    it("un túnel establecido sin tráfico se cierra por inactividad", async () => {
      const target = createServer(() => undefined);
      servers.push(target);
      const targetAddress = await listen(target);
      const dns = dnsStub();
      const proxy = createPrivacyEgressProxy({
        host: "127.0.0.1",
        maxReceivedBytes: 64,
        lookup: dns.lookup,
        connectPinned: () => connectLocal(targetAddress.port),
      });
      proxies.push(proxy);
      const address = await proxy.listen();

      const tunnel = await openTunnel(address, "idle.example.net:443");
      expect(tunnel.statusCode).toBe(200);
      const closed = new Promise<void>((resolve) => tunnel.socket.once("close", () => resolve()));
      const started = Date.now();
      await closed;

      expect(Date.now() - started).toBeGreaterThanOrEqual(4_500);
    }, 15_000);
  });
});

function dnsStub(): { lookup: PrivacyDnsLookup; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    lookup: async (hostname) => {
      calls.push(hostname);
      return [{ address: "8.8.8.8", family: 4 }];
    },
  };
}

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
  sockets.push(socket);
  return socket;
}

function requestHttp(
  address: AddressInfo,
  method: string,
  target: string,
  host: string,
  extraHeaders: Record<string, string> = {},
  body?: string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      host: "127.0.0.1",
      port: address.port,
      method,
      path: target,
      headers: { Host: host, ...extraHeaders },
    }, (response) => {
      response.resume();
      response.on("end", () => resolve(response.statusCode ?? 0));
    });
    request.setTimeout(10_000, () => request.destroy(new Error("proxy_test_timeout")));
    request.once("error", reject);
    request.end(body);
  });
}

/** Sends a CONNECT and resolves with the HTTP status line code the proxy answered with. */
function openTunnelRaw(address: AddressInfo, authority: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const socket = netConnect({ host: "127.0.0.1", port: address.port });
    sockets.push(socket);
    let received = "";
    socket.setTimeout(10_000, () => socket.destroy(new Error("proxy_test_timeout")));
    socket.on("data", (chunk: Buffer) => {
      received += chunk.toString("latin1");
      if (received.includes("\r\n")) {
        resolve(Number(/^HTTP\/1\.1 (\d{3})/u.exec(received)?.[1] ?? 0));
        socket.destroy();
      }
    });
    socket.once("error", reject);
    socket.once("close", () => reject(new Error("proxy_closed_without_status")));
    socket.on("connect", () => socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`));
  });
}

function openTunnel(address: AddressInfo, authority: string): Promise<{ statusCode: number; socket: Socket }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ host: "127.0.0.1", port: address.port, method: "CONNECT", path: authority });
    request.once("error", reject);
    request.once("connect", (response, socket) => {
      sockets.push(socket);
      resolve({ statusCode: response.statusCode ?? 0, socket });
    });
    request.end();
  });
}

/** Opens a tunnel, writes a payload and resolves once the proxy has closed it or echoed the response. */
function exchangeOnTunnel(address: AddressInfo, authority: string, payload: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ host: "127.0.0.1", port: address.port, method: "CONNECT", path: authority });
    request.once("error", reject);
    request.once("connect", (response, socket) => {
      sockets.push(socket);
      if ((response.statusCode ?? 0) !== 200) {
        reject(new Error(`unexpected_status_${response.statusCode}`));
        return;
      }
      socket.once("close", () => resolve());
      socket.once("error", () => resolve());
      // Sin resume() el socket no consume el FIN del proxy y 'close' nunca llega.
      socket.resume();
      socket.write(payload);
    });
    request.end();
  });
}
