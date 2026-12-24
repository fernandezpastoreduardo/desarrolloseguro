import "reflect-metadata";
import { Controller, Module, type INestApplication } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { NestFactory } from "@nestjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicScanController } from "./public-scan.controller.js";
import { PublicScanRateLimitGuard } from "./public-scan-rate-limit.js";
import { PublicScanRateLimiter } from "./public-scan-rate-limiter.js";
import { PublicScanService } from "./public-scan.service.js";
import { parseTrustedProxyCidrs } from "../trusted-proxy-cidrs.js";

/**
 * Recorrido Caddy -> nginx -> API con la configuración de producción.
 * `DS_TRUSTED_PROXY_CIDRS` = edge (nginx, 172.29.0.0/24) + ingress (Caddy, 172.28.0.0/24).
 *
 * El socket TCP de un test siempre llega desde loopback, así que el peer de cada
 * escenario se fija sobreescribiendo `req.socket.remoteAddress` antes de que Express
 * evalúe `req.ip`. Express lee esa propiedad en cada acceso, así que `req.ip` y el
 * limitador real se comportan como con un peer de red real.
 */
const PRODUCTION_TRUSTED_PROXY_CIDRS = "172.29.0.0/24,172.28.0.0/24";
const NGINX_PEER = "172.29.0.10";
const CADDY_HOP = "172.28.0.5";
const UNTRUSTED_PEER = "203.0.113.7";
const API_PREFIX = "api/desarrollo-seguro/v1";
const STATUS_PATH = "domains/example.com/status";
const ORIGIN_LIMIT = 60;
const RATE_LIMIT_STATUS = 429;
const CLIENT_IP_HEADER = "X-Forwarded-For";
const FROZEN_NOW = new Date("2026-11-03T00:00:00.000Z");
const STATUS_BODY = {
  hostname: "example.com",
  enrollment: "monitored",
  state: "not_scanned",
  activeJobId: null,
  failureCode: null,
  lastReport: null,
  checkedAt: "2026-11-03T00:00:00.000Z",
};
const service = {
  getDomainStatus: vi.fn().mockResolvedValue(STATUS_BODY),
};

@Controller()
class PublicScanChainTestController extends PublicScanController {
  constructor() {
    super(service as unknown as PublicScanService);
  }
}

Reflect.defineMetadata(GUARDS_METADATA, [], PublicScanChainTestController);

@Module({
  controllers: [PublicScanChainTestController],
})
class PublicScanChainTestModule {}

const apps: INestApplication[] = [];

type SocketRequest = {
  ip?: unknown;
  socket: { remoteAddress?: unknown };
};

type ChainApp = {
  app: INestApplication;
  observedIps: string[];
};

describe("public scan client IP through the production proxy chain", () => {
  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("resolves req.ip to the visitor when nginx forwards Caddy's hop", async () => {
    const chain = await createChainApplication(NGINX_PEER);
    const baseUrl = await chain.app.getUrl();

    const response = await fetchStatus(baseUrl, `198.51.100.10, ${CADDY_HOP}`);

    expect(response.status).toBe(200);
    expect(chain.observedIps).toEqual(["198.51.100.10"]);
  });

  it("gives each visitor its own rate-limit bucket behind the same proxies", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: FROZEN_NOW });
    const chain = await createChainApplication(NGINX_PEER);
    const baseUrl = await chain.app.getUrl();

    for (let request = 0; request < ORIGIN_LIMIT; request += 1) {
      const response = await fetchStatus(baseUrl, `198.51.100.10, ${CADDY_HOP}`);
      expect(response.status).toBe(200);
    }

    const limitedVisitor = await fetchStatus(baseUrl, `198.51.100.10, ${CADDY_HOP}`);
    expect(limitedVisitor.status).toBe(RATE_LIMIT_STATUS);
    expect(limitedVisitor.headers.get("retry-after")).toBe("60");

    const otherVisitor = await fetchStatus(baseUrl, `198.51.100.20, ${CADDY_HOP}`);
    expect(otherVisitor.status).toBe(200);
    expect(chain.observedIps).toEqual([
      ...Array(ORIGIN_LIMIT).fill("198.51.100.10"),
      "198.51.100.10",
      "198.51.100.20",
    ]);
  });

  it("ignores a client-supplied first hop because Caddy's entry is the one that counts", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: FROZEN_NOW });
    const chain = await createChainApplication(NGINX_PEER);
    const baseUrl = await chain.app.getUrl();

    for (let request = 0; request < ORIGIN_LIMIT; request += 1) {
      const response = await fetchStatus(
        baseUrl,
        `10.10.10.${request + 1}, 198.51.100.10, ${CADDY_HOP}`,
      );
      expect(response.status).toBe(200);
    }

    const spoofedAttempt = await fetchStatus(
      baseUrl,
      `10.99.99.99, 198.51.100.10, ${CADDY_HOP}`,
    );

    expect(spoofedAttempt.status).toBe(RATE_LIMIT_STATUS);
    expect(chain.observedIps.every((ip) => ip === "198.51.100.10")).toBe(true);
  });

  it("does not trust forwarded hops from a peer outside the configured proxy networks", async () => {
    const chain = await createChainApplication(UNTRUSTED_PEER);
    const baseUrl = await chain.app.getUrl();

    const response = await fetchStatus(baseUrl, `198.51.100.10, ${CADDY_HOP}`);

    expect(response.status).toBe(200);
    expect(chain.observedIps).toEqual([UNTRUSTED_PEER]);
  });
});

async function createChainApplication(peerAddress: string): Promise<ChainApp> {
  const observedIps: string[] = [];
  const limiter = new PublicScanRateLimiter();
  const app = await NestFactory.create(PublicScanChainTestModule, {
    logger: ["error"],
  });
  app.use((request: SocketRequest, _response: unknown, next: () => void) => {
    Object.defineProperty(request.socket, "remoteAddress", {
      value: peerAddress,
      configurable: true,
    });
    observedIps.push(String(request.ip));
    next();
  });
  app.useGlobalGuards(new PublicScanRateLimitGuard(limiter));
  app
    .getHttpAdapter()
    .getInstance()
    .set(
      "trust proxy",
      parseTrustedProxyCidrs(PRODUCTION_TRUSTED_PROXY_CIDRS),
    );
  app.setGlobalPrefix(API_PREFIX);
  await app.listen(0, "127.0.0.1");
  apps.push(app);
  return { app, observedIps };
}

function fetchStatus(baseUrl: string, forwardedFor: string): Promise<Response> {
  return fetch(`${baseUrl}/${API_PREFIX}/${STATUS_PATH}`, {
    headers: { [CLIENT_IP_HEADER]: forwardedFor },
  });
}
