import { connect as netConnect, type Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createPrivacyEgressProxy } from "./privacy-egress-proxy.js";

// Clase de fallo: una conexión que el navegador no llegó a cerrar retenía `close()`; `docker stop` mataba el proxy
// antes de que volcara sus estadísticas y el análisis quedaba `proxy_stats_unavailable`.
const clients: Socket[] = [];
afterEach(() => { for (const client of clients.splice(0)) client.destroy(); });

const PENDING: Array<[string, string]> = [
  ["a plain request still waiting for its answer", "GET http://slow.example.net/ HTTP/1.1\r\nHost: slow.example.net\r\n\r\n"],
  ["a half sent request", "GET http://example.net/ HTTP/1.1\r\nHost: exa"],
  ["a half sent CONNECT", "CONNECT example.net:443 HTTP/1.1\r\n"],
  ["a rejected CONNECT left half open", "CONNECT example.net:80 HTTP/1.1\r\nHost: example.net:80\r\n\r\n"],
  ["a rejected upgrade left half open",
    "GET http://example.net/ HTTP/1.1\r\nHost: example.net\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n"],
];

describe("privacy egress proxy: close with connections the browser left open", () => {
  it.each(PENDING)("closes at once with %s", async (_name, bytes) => {
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1", maxReceivedBytes: 1024, lookup: () => new Promise<never>(() => undefined),
    });
    const { port } = await proxy.listen();
    const client = netConnect({ host: "127.0.0.1", port, allowHalfOpen: true });
    clients.push(client);
    client.on("error", () => undefined);
    await new Promise<void>((resolve) => client.once("connect", () => resolve()));
    client.write(bytes);
    client.resume();
    await new Promise((resolve) => setTimeout(resolve, 100));

    const outcome = await Promise.race([
      proxy.close().then(() => "closed"),
      new Promise<string>((resolve) => setTimeout(resolve, 1_000, "still_open")),
    ]);
    expect(outcome).toBe("closed");
    expect(proxy.stats().activeConnections).toBe(0);
  });
});
