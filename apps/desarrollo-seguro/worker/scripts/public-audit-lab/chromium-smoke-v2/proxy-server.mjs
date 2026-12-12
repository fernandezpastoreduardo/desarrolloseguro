import http from "node:http";
import net from "node:net";
import { authorizeChromiumSmokeProxyRequest, createChromiumSmokeProxyPolicy } from "./proxy-policy.mjs";

export function createChromiumSmokeProxyServerPlan({ runId, fixtureAlias, fixturePort, browserNetworkAddress }) {
  if (typeof browserNetworkAddress !== "string" || !/^(?!0\.0\.0\.0$)(?!127\.)[0-9]{1,3}(?:\.[0-9]{1,3}){3}$/u.test(browserNetworkAddress)) throw new TypeError("proxy listener must bind to its browser-network address");
  const policy = createChromiumSmokeProxyPolicy({ runId, fixtureAlias, fixturePort });
  return {
    listenHost: browserNetworkAddress,
    listenPort: 3128,
    policy,
    resource: { user: "10001:10001", memoryLimitBytes: 134217728, cpuLimit: 0.5, pidsLimit: 64, readOnlyRootFs: true, noNewPrivileges: true, capabilities: [], tmpfs: [{ target: "/tmp", sizeBytes: 16777216, mode: 0o1777 }] },
    onDenied: "close_without_forwarding",
    logs: "disabled",
    forwardsClientHeaders: false,
  };
}

export async function createChromiumSmokeProxyServer(plan, { connect = (port, host) => net.connect(port, host) } = {}) {
  const { policy } = plan;
  const server = http.createServer((_request, response) => {
    response.writeHead(405, { "content-length": "0", connection: "close" });
    response.end();
  });
  server.on("connect", (request, client, head) => {
    const decision = authorizeChromiumSmokeProxyRequest(policy, { method: request.method, authority: request.url });
    if (!decision.allowed || head.length !== 0) {
      client.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    const upstream = connect(decision.destinationPort, decision.destinationAlias);
    upstream.once("connect", () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.once("error", () => client.destroy());
    client.once("error", () => upstream.destroy());
    client.once("close", () => upstream.destroy());
  });
  return server;
}
