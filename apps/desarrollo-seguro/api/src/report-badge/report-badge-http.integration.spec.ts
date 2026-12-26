import "reflect-metadata";
import { Module, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicScanRateLimiter } from "../public-scan/public-scan-rate-limiter.js";
import { ReportBadgeController } from "./report-badge.controller.js";
import { ReportBadgeService, type ReportBadgeStore } from "./report-badge.service.js";

const ISSUER_TOKEN = "a-secret-issuer-token-that-is-long-enough-32";
const REPORT_ID = "8d140e17-68d6-489a-b451-7e87408187ae";
const TOKEN = "A".repeat(43);
const ORIGIN_LIMIT = 60;

const store = {
  resolveCanonicalHostname: vi.fn().mockResolvedValue(null),
  issue: vi.fn().mockResolvedValue(true),
  verify: vi.fn().mockResolvedValue("verified"),
  revoke: vi.fn().mockResolvedValue(true),
  revokeByHostnames: vi.fn().mockResolvedValue(2),
};

@Module({
  controllers: [ReportBadgeController],
  providers: [
    PublicScanRateLimiter,
    {
      provide: ReportBadgeService,
      useFactory: () => new ReportBadgeService(store as unknown as ReportBadgeStore, { issuerToken: ISSUER_TOKEN }),
    },
  ],
})
class ReportBadgeTestModule {}

describe("report badge API over HTTP", () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.clearAllMocks();
  });

  const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    if (!app) {
      app = await NestFactory.create(ReportBadgeTestModule, { logger: ["error"] });
      await app.listen(0, "127.0.0.1");
    }
    return fetch(`${await app.getUrl()}/badges/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  };

  it.each(["grumphya.com", "www.grumphya.com"])(
    "lets the operator revoke every badge of %s and its alias without a token",
    async (hostname) => {
      const response = await post("domain-revocation", { hostname }, { Authorization: `Bearer ${ISSUER_TOKEN}` });

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      await expect(response.json()).resolves.toEqual({ revoked: 2 });
      expect(store.revokeByHostnames).toHaveBeenCalledExactlyOnceWith({
        hostnames: ["grumphya.com", "www.grumphya.com"],
        at: expect.any(Date),
      });
    },
  );

  it("revokes only the requested domain when it has no alias", async () => {
    await post("domain-revocation", { hostname: "desarrolloseguro.org" }, { Authorization: `Bearer ${ISSUER_TOKEN}` });

    expect(store.revokeByHostnames).toHaveBeenCalledExactlyOnceWith({
      hostnames: ["desarrolloseguro.org"],
      at: expect.any(Date),
    });
  });

  it("refuses domain revocation without the issuer credential or outside the allowlist", async () => {
    expect((await post("domain-revocation", { hostname: "grumphya.com" })).status).toBe(401);
    expect((await post("domain-revocation", { hostname: "grumphya.com" }, { Authorization: "Bearer wrong" })).status).toBe(401);
    expect((await post("domain-revocation", { hostname: "example.com" }, { Authorization: `Bearer ${ISSUER_TOKEN}` })).status).toBe(400);
    expect((await post("domain-revocation", {}, { Authorization: `Bearer ${ISSUER_TOKEN}` })).status).toBe(400);
    expect(store.revokeByHostnames).not.toHaveBeenCalled();
  });

  it.each([
    ["verify", { token: TOKEN, hostname: "grumphya.com", reportId: REPORT_ID }],
    ["revocation", { token: TOKEN, hostname: "grumphya.com", reportId: REPORT_ID }],
    ["domain-revocation", { hostname: "grumphya.com" }],
  ])("rate limits POST badges/%s per origin", async (path, body) => {
    for (let request = 0; request < ORIGIN_LIMIT; request += 1) {
      expect((await post(path, body, { Origin: "https://grumphya.com" })).status).not.toBe(429);
    }
    const limited = await post(path, body, { Origin: "https://grumphya.com" });

    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toEqual(expect.any(String));
  });
});
