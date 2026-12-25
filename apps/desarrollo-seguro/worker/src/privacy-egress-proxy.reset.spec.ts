import { createServer, connect as netConnect, type AddressInfo, type Server, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createPrivacyEgressProxy } from "./privacy-egress-proxy.js";

// Clase de fallo: un ECONNRESET en cualquier socket del proxy no debe ser una excepción de proceso (tumbaría el worker).
const proxies: Array<ReturnType<typeof createPrivacyEgressProxy>> = [];
const servers: Server[] = [];
const uncaught: unknown[] = [];
const onUncaught = (error: unknown) => { uncaught.push(error); };

afterEach(async () => {
  process.off("uncaughtException", onUncaught);
  await Promise.all(proxies.splice(0).map((proxy) => proxy.close()));
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

function listen(server: Server): Promise<AddressInfo> {
  servers.push(server);
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address() as AddressInfo)));
}

function sleep(ms: number) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function connectLocal(port: number): Socket {
  return netConnect({ host: "127.0.0.1", port });
}

describe("privacy egress proxy: restablecimientos de conexión", () => {
  it("resolves a client reset during DNS resolution, an upstream reset after connect and a client reset after the tunnel without an uncaught exception", async () => {
    process.on("uncaughtException", onUncaught);
    const target = createServer((socket) => {
      socket.on("error", () => undefined);
      socket.on("data", () => socket.resetAndDestroy());
    });
    const targetAddress = await listen(target);
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1",
      maxReceivedBytes: 1024,
      lookup: async (hostname) => {
        if (hostname.startsWith("slow")) await sleep(150);
        return [{ address: "8.8.8.8", family: 4 }];
      },
      connectPinned: () => connectLocal(targetAddress.port),
    });
    proxies.push(proxy);
    const proxyAddress = await proxy.listen();

    const open = (authority: string) => new Promise<Socket>((resolve) => {
      const socket = netConnect({ host: "127.0.0.1", port: proxyAddress.port });
      socket.on("error", () => undefined);
      socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`);
      resolve(socket);
    });

    // 1) Reinicio del cliente mientras el proxy resuelve el DNS (sin oyente de error en el socket del cliente).
    (await open("slow-reset.example.net:443")).resetAndDestroy();
    // 2) Reinicio del destino tras la conexión: el cliente escribe y el destino responde con RST.
    const tunnel = await open("upstream-reset.example.net:443");
    await new Promise<void>((resolve) => tunnel.once("data", () => { tunnel.write("hola"); resolve(); }));
    // 3) Reinicio del cliente con el túnel abierto.
    const second = await open("client-reset.example.net:443");
    await new Promise<void>((resolve) => second.once("data", () => resolve()));
    second.resetAndDestroy();
    await sleep(400);

    expect(uncaught).toEqual([]);
    expect(proxy.stats().activeConnections).toBe(0);
  });
});
