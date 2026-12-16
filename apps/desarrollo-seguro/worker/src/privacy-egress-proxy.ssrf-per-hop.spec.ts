import { createServer, connect as netConnect, type AddressInfo, type Server, type Socket } from "node:net";
import { request as httpRequest } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createPrivacyEgressProxy, type PrivacyEgressProxyOptions } from "./privacy-egress-proxy.js";
import type { PrivacyDnsLookup } from "./privacy-egress-policy.js";

type Proxy = ReturnType<typeof createPrivacyEgressProxy>;
type Answer = { address: string; family: number };
type TunnelOutcome = { kind: "established" } | { kind: "rejected"; statusCode: number } | { kind: "no_response" };

const proxies: Proxy[] = [];
const servers: Server[] = [];
const sockets: Socket[] = [];

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.destroy();
  await Promise.all(proxies.splice(0).map((proxy) => proxy.close()));
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

describe("privacy egress proxy: SSRF por salto", () => {
  describe("redirecciones y CONNECT a destinos privados o loopback", () => {
    it.each(["127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.0.10"])(
      "CONNECT a un nombre que resuelve a %s se rechaza sin abrir upstream",
      async (privateAddress) => {
        const dns = dnsStub([[{ address: privateAddress, family: 4 }]]);
        const harness = await startHarness({ lookup: dns.lookup });

        const outcome = await requestTunnel(harness.address, "redirect-target.example.net:443");

        expect(outcome).toEqual({ kind: "rejected", statusCode: 502 });
        expect(dns.calls).toEqual(["redirect-target.example.net"]);
        expect(harness.pinned).toEqual([]);
      },
    );

    it.each(["127.0.0.1", "10.0.0.5", "169.254.169.254"])(
      "segundo salto HTTP a un nombre que resuelve a %s se rechaza (la redirección es una petición nueva)",
      async (privateAddress) => {
        const dns = dnsStub([[{ address: privateAddress, family: 4 }]]);
        const harness = await startHarness({ lookup: dns.lookup });

        const statusCode = await requestHttp(harness.address, "GET", "http://redirect-hop.example.net/admin", "redirect-hop.example.net");

        expect(statusCode).toBe(502);
        expect(dns.calls).toEqual(["redirect-hop.example.net"]);
      },
    );

    it.each([
      ["CONNECT", "127.0.0.1:443"],
      ["CONNECT", "10.0.0.1:443"],
      ["CONNECT", "169.254.169.254:443"],
    ])("%s con IP literal privada (%s) se rechaza sin consultar DNS ni abrir upstream", async (_method, authority) => {
      const dns = dnsStub([[{ address: "8.8.8.8", family: 4 }]]);
      const harness = await startHarness({ lookup: dns.lookup });

      const outcome = await requestTunnel(harness.address, authority);

      expect(outcome).toEqual({ kind: "rejected", statusCode: 502 });
      expect(dns.calls).toEqual([]);
      expect(harness.pinned).toEqual([]);
    });

    it.each(["http://127.0.0.1/", "http://169.254.169.254/latest/meta-data/", "http://10.0.0.1:80/"])(
      "GET a IP literal privada (%s) se rechaza sin consultar DNS",
      async (target) => {
        const dns = dnsStub([[{ address: "8.8.8.8", family: 4 }]]);
        const harness = await startHarness({ lookup: dns.lookup });
        const host = new URL(target).hostname;

        const statusCode = await requestHttp(harness.address, "GET", target, host);

        expect(statusCode).toBe(502);
        expect(dns.calls).toEqual([]);
      },
    );
  });

  describe("respuestas DNS mixtas", () => {
    it("CONNECT con respuesta mixta pública y privada se rechaza sin abrir upstream", async () => {
      const dns = dnsStub([[{ address: "8.8.8.8", family: 4 }, { address: "10.0.0.1", family: 4 }]]);
      const harness = await startHarness({ lookup: dns.lookup });

      const outcome = await requestTunnel(harness.address, "mixed.example.net:443");

      expect(outcome).toEqual({ kind: "rejected", statusCode: 502 });
      expect(harness.pinned).toEqual([]);
    });

    it("GET con respuesta mixta pública y privada se rechaza", async () => {
      const dns = dnsStub([[{ address: "8.8.8.8", family: 4 }, { address: "127.0.0.1", family: 4 }]]);
      const harness = await startHarness({ lookup: dns.lookup });

      const statusCode = await requestHttp(harness.address, "GET", "http://mixed.example.net/", "mixed.example.net");

      expect(statusCode).toBe(502);
      expect(dns.calls).toEqual(["mixed.example.net"]);
    });
  });

  describe("rebinding: la IP se fija en la primera resolución", () => {
    it("un túnel usa la IP pública resuelta y nunca la privada de una segunda consulta", async () => {
      const dns = dnsStub([
        [{ address: "8.8.8.8", family: 4 }],
        [{ address: "10.0.0.1", family: 4 }],
      ]);
      const harness = await startHarness({ lookup: dns.lookup });

      const outcome = await requestTunnel(harness.address, "rebind.example.net:443");

      expect(outcome.kind).toBe("established");
      expect(dns.calls).toEqual(["rebind.example.net"]);
      expect(harness.pinned.map(({ address }) => address)).toEqual(["8.8.8.8"]);
    });

    it("un túnel posterior revalida el nombre y se rechaza si ahora resuelve a privada", async () => {
      const dns = dnsStub([
        [{ address: "8.8.8.8", family: 4 }],
        [{ address: "10.0.0.1", family: 4 }],
      ]);
      const harness = await startHarness({ lookup: dns.lookup });

      const first = await requestTunnel(harness.address, "rebind.example.net:443");
      const second = await requestTunnel(harness.address, "rebind.example.net:443");

      expect(first.kind).toBe("established");
      expect(second).toEqual({ kind: "rejected", statusCode: 502 });
      expect(dns.calls).toHaveLength(2);
      expect(harness.pinned.map(({ address }) => address)).toEqual(["8.8.8.8"]);
    });
  });

  describe("IPv6", () => {
    it.each([
      ["público", "2001:4860:4860::8888"],
      ["loopback", "::1"],
    ])("CONNECT a un nombre solo IPv6 (%s) se rechaza", async (_label, address) => {
      const dns = dnsStub([[{ address, family: 6 }]]);
      const harness = await startHarness({ lookup: dns.lookup });

      const outcome = await requestTunnel(harness.address, "ipv6-only.example.net:443");

      expect(outcome).toEqual({ kind: "rejected", statusCode: 502 });
      expect(harness.pinned).toEqual([]);
    });

    it("GET a un nombre solo IPv6 se rechaza", async () => {
      const dns = dnsStub([[{ address: "2001:4860:4860::8888", family: 6 }]]);
      const harness = await startHarness({ lookup: dns.lookup });

      const statusCode = await requestHttp(harness.address, "GET", "http://ipv6-only.example.net/", "ipv6-only.example.net");

      expect(statusCode).toBe(502);
    });

  });

  describe("puertos", () => {
    // Authorities que el proxy no acepta (puerto distinto de 443, sin puerto o IPv6 literal).
    const unsupportedTunnelAuthorities = [
      "example.net:8443", "example.net:80", "example.net:22", "example.net", "localhost:443", "[2001:4860:4860::8888]:443",
    ];

    it.each(unsupportedTunnelAuthorities)(
      "CONNECT a %s responde 403 sin abrir túnel ni consultar DNS",
      async (authority) => {
        const dns = dnsStub([[{ address: "8.8.8.8", family: 4 }]]);
        const harness = await startHarness({ lookup: dns.lookup });

        const outcome = await requestTunnel(harness.address, authority);

        expect(outcome).toEqual({ kind: "rejected", statusCode: 403 });
        expect(dns.calls).toEqual([]);
        expect(harness.pinned).toEqual([]);
      },
    );

    it.each(["http://example.net:8080/", "http://example.net:443/", "http://example.net:22/"])(
      "GET a %s (puerto distinto de 80) se rechaza sin consultar DNS",
      async (target) => {
        const dns = dnsStub([[{ address: "8.8.8.8", family: 4 }]]);
        const harness = await startHarness({ lookup: dns.lookup });

        const statusCode = await requestHttp(harness.address, "GET", target, "example.net");

        expect(statusCode).toBe(403);
        expect(dns.calls).toEqual([]);
      },
    );
  });

  describe("métodos", () => {
    it.each(["POST", "PUT", "DELETE", "PATCH", "OPTIONS", "TRACE"])(
      "%s en HTTP claro se rechaza con 405 antes de consultar DNS",
      async (method) => {
        const dns = dnsStub([[{ address: "8.8.8.8", family: 4 }]]);
        const harness = await startHarness({ lookup: dns.lookup });

        const statusCode = await requestHttp(harness.address, method, "http://methods.example.net/", "methods.example.net");

        expect(statusCode).toBe(405);
        expect(dns.calls).toEqual([]);
      },
    );

    it.each(["GET", "HEAD"])(
      "%s supera la puerta de método y solo se rechaza por la resolución DNS privada",
      async (method) => {
        const dns = dnsStub([[{ address: "10.0.0.1", family: 4 }]]);
        const harness = await startHarness({ lookup: dns.lookup });

        const statusCode = await requestHttp(harness.address, method, "http://methods.example.net/", "methods.example.net");

        expect(statusCode).toBe(502);
        expect(dns.calls).toEqual(["methods.example.net"]);
      },
    );
  });
});

function dnsStub(answers: Answer[][]) {
  const calls: string[] = [];
  const lookup: PrivacyDnsLookup = async (hostname) => {
    calls.push(hostname);
    return answers[Math.min(calls.length - 1, answers.length - 1)]!;
  };
  return { lookup, calls };
}

async function startHarness(options: Pick<PrivacyEgressProxyOptions, "lookup">) {
  const target = createServer((socket) => socket.on("data", (chunk) => socket.write(chunk)));
  servers.push(target);
  const targetAddress = await listen(target);
  const pinned: Array<{ address: string; port: number }> = [];
  const proxy = createPrivacyEgressProxy({
    host: "127.0.0.1",
    maxReceivedBytes: 64,
    lookup: options.lookup,
    connectPinned: (address, port) => {
      pinned.push({ address, port });
      return connectLocal(targetAddress.port);
    },
  });
  proxies.push(proxy);
  const address = await proxy.listen();
  return { address, pinned };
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

function requestTunnel(address: AddressInfo, authority: string): Promise<TunnelOutcome> {
  return new Promise((resolve) => {
    const socket = netConnect({ host: "127.0.0.1", port: address.port });
    sockets.push(socket);
    let buffer = "";
    const finish = (outcome: TunnelOutcome) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(outcome);
    };
    const timer = setTimeout(() => finish({ kind: "no_response" }), 1_500);
    socket.on("connect", () => socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`));
    socket.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("latin1");
      const match = /^HTTP\/1\.1 (\d{3})/u.exec(buffer);
      if (!match) return;
      const statusCode = Number(match[1]);
      finish(statusCode === 200 ? { kind: "established" } : { kind: "rejected", statusCode });
    });
    socket.on("error", () => finish({ kind: "no_response" }));
    socket.on("close", () => finish({ kind: "no_response" }));
  });
}

function requestHttp(address: AddressInfo, method: string, target: string, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      host: "127.0.0.1",
      port: address.port,
      method,
      path: target,
      headers: { Host: host },
    }, (response) => {
      response.resume();
      response.on("end", () => resolve(response.statusCode ?? 0));
    });
    request.setTimeout(3_000, () => request.destroy(new Error("proxy_test_timeout")));
    request.once("error", reject);
    request.end();
  });
}
