import { type INestApplication, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DevelopmentSecurityApiModule } from "../development-security-api.module.js";
import { PublicReviewRequestAvailabilityController } from "./public-review-request-availability.controller.js";
import { PublicReviewRequestController } from "./public-review-request.controller.js";
import { PublicReviewRequestRateLimitGuard } from "./public-review-request-rate-limit.guard.js";
import { PublicReviewRequestRateLimiter } from "./public-review-request-rate-limiter.js";
import {
  PublicReviewRequestService,
  type PublicReviewRequestKick,
  type PublicReviewRequestStore,
  type StoredPublicReviewRequest,
} from "./public-review-request.service.js";

const REPORT_ID = "7f3c2a1e-9b4d-4c8e-8a2f-1d5e6b7c8d9a";
const PREFIX = "api/desarrollo-seguro/v1";
const PATH = `/${PREFIX}/public-audit-v2/review-requests`;

function validBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hostname: "sitio-revision.com",
    reportReference: REPORT_ID,
    reason: "Dato incorrecto en el informe publicado.",
    contactEmail: "persona@example.com",
    requestType: "factual_error",
    ...overrides,
  };
}

class RecordingStore implements PublicReviewRequestStore {
  readonly records: StoredPublicReviewRequest[] = [];
  async insert(record: StoredPublicReviewRequest): Promise<void> {
    this.records.push(record);
  }
}

class CountingKick implements PublicReviewRequestKick {
  count = 0;
  kick(): void {
    this.count += 1;
  }
}

@Module({
  controllers: [PublicReviewRequestController, PublicReviewRequestAvailabilityController],
  providers: [
    PublicReviewRequestRateLimiter,
    PublicReviewRequestRateLimitGuard,
    { provide: PublicReviewRequestService, useFactory: (store: RecordingStore, kick: CountingKick) => new PublicReviewRequestService(store, kick), inject: [RecordingStore, CountingKick] },
    RecordingStore,
    CountingKick,
  ],
})
class ReviewRequestTestModule {}

describe("POST public-audit-v2/review-requests", () => {
  let app: INestApplication;
  let baseUrl: string;
  let store: RecordingStore;
  let kick: CountingKick;

  beforeEach(async () => {
    app = await NestFactory.create(ReviewRequestTestModule, { logger: false });
    app.setGlobalPrefix(PREFIX);
    await app.listen(0, "127.0.0.1");
    const address = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${(address as { port: number }).port}`;
    store = app.get(RecordingStore);
    kick = app.get(CountingKick);
  });

  afterEach(async () => {
    await app.close();
  });

  const post = (body: unknown) =>
    fetch(`${baseUrl}${PATH}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  it("stores a valid request, answers 202 without caching and nudges the mail queue", async () => {
    const response = await post(validBody());

    expect(response.status).toBe(202);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const payload = (await response.json()) as { requestId: string; status: string };
    expect(payload.requestId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(payload.status).toBe("received");
    expect(store.records).toHaveLength(1);
    expect(store.records[0]).toMatchObject({
      requestId: payload.requestId,
      hostname: "sitio-revision.com",
      reportId: REPORT_ID,
      contactEmail: "persona@example.com",
      requestType: "factual_error",
    });
    expect(store.records[0]!.receivedAt).toBeInstanceOf(Date);
    expect(kick.count).toBe(1);
  });

  it("answers 400 with the closed validation code and stores nothing", async () => {
    const response = await post(validBody({ contactEmail: "persona@example.com\r\nBcc: x@example.com" }));

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ message: "review_request_email_invalid" });
    expect(store.records).toEqual([]);
    expect(kick.count).toBe(0);
  });

  it("refuses a GDPR request without identity verification", async () => {
    const response = await post(validBody({ requestType: "personal_data_erasure" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      message: "review_request_identity_verification_required",
    });
  });

  it("refuses unknown fields such as a recipient smuggled into the body", async () => {
    const response = await post(validBody({ recipient: "otro@example.com" }));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ message: "review_request_field_unknown" });
  });

  it("says it is available without spending the submission limit", async () => {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const response = await fetch(`${baseUrl}${PATH}/availability`);
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ enabled: true });
    }
    expect((await post(validBody())).status).toBe(202);
  });

  it("limits a client to five submissions per hour and reports Retry-After", async () => {
    for (let index = 0; index < 5; index += 1) {
      expect((await post(validBody())).status).toBe(202);
    }
    const limited = await post(validBody());

    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(store.records).toHaveLength(5);
  });
});

describe("DevelopmentSecurityApiModule registration", () => {
  it("does not register the route while the flag is absent or false", () => {
    for (const environment of [{}, { DS_PUBLIC_REVIEW_REQUEST_ENABLED: "false" }]) {
      const module = DevelopmentSecurityApiModule.register(environment as NodeJS.ProcessEnv);
      expect(module.controllers ?? []).not.toContain(PublicReviewRequestController);
      expect(module.controllers ?? []).not.toContain(PublicReviewRequestAvailabilityController);
    }
  });

  it("registers the route only when the flag is exactly true", () => {
    const module = DevelopmentSecurityApiModule.register({
      DS_PUBLIC_REVIEW_REQUEST_ENABLED: "true",
    } as NodeJS.ProcessEnv);
    expect(module.controllers).toContain(PublicReviewRequestController);
    expect(module.controllers).toContain(PublicReviewRequestAvailabilityController);
  });
});
