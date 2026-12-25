import "reflect-metadata";
import { Module, type INestApplication } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { NestFactory } from "@nestjs/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Controller } from "@nestjs/common";
import { PublicScanController } from "./public-scan.controller.js";
import { PublicScanService } from "./public-scan.service.js";

const API_PREFIX = "api/desarrollo-seguro/v1";
const TARGET_URL = "https://example.com/legal/privacy?lang=es";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174000";
const SECRET_DETAIL = "connect ECONNREFUSED 10.0.0.5:5432 password=s3cret-test-value";

type ScanStoreStub = {
  readPublicDomainSnapshot: ReturnType<typeof vi.fn>;
  readPublicReport: ReturnType<typeof vi.fn>;
  readPublicReportHistory: ReturnType<typeof vi.fn>;
  resolveCanonicalHostname: ReturnType<typeof vi.fn>;
  requestOnDemandScan: ReturnType<typeof vi.fn>;
};

let store: ScanStoreStub;

function createStoreStub(): ScanStoreStub {
  return {
    readPublicDomainSnapshot: vi.fn().mockResolvedValue(null),
    readPublicReport: vi.fn().mockResolvedValue(null),
    readPublicReportHistory: vi.fn().mockResolvedValue([]),
    resolveCanonicalHostname: vi.fn().mockResolvedValue(null),
    requestOnDemandScan: vi.fn().mockResolvedValue({ kind: "queued", jobId: REPORT_ID }),
  };
}

@Controller()
class PublicScanErrorContractController extends PublicScanController {
  constructor() {
    super(new PublicScanService({ scanStore: store } as never));
  }
}

// The rate-limit guard is overridden with an empty GUARDS_METADATA, as in the sibling HTTP harness.
// Consequence: this suite does NOT detect regressions in that guard; its behaviour is not covered here.
Reflect.defineMetadata(GUARDS_METADATA, [], PublicScanErrorContractController);

/** The real controller and real service; only the storage port is replaced. The rate-limit guard is overridden (see above). */
@Module({
  controllers: [PublicScanErrorContractController],
  providers: [
  ],
})
class PublicScanErrorContractTestModule {}

describe("public scan error contract over HTTP (real controller and service)", () => {
  let app: INestApplication;

  afterEach(async () => {
    if (app) await app.close();
    vi.clearAllMocks();
  });

  async function start(): Promise<string> {
    store = createStoreStub();
    app = await NestFactory.create(PublicScanErrorContractTestModule, { logger: false });
    app.setGlobalPrefix(API_PREFIX);
    await app.listen(0, "127.0.0.1");
    return app.getUrl();
  }

  async function postAnalysis(baseUrl: string, raw: string): Promise<Response> {
    return fetch(`${baseUrl}/${API_PREFIX}/domains/example.com/analysis-requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: raw,
    });
  }

  it("answers an unauthorized analysis body with the catalogued public code only", async () => {
    const baseUrl = await start();
    const response = await postAnalysis(baseUrl, JSON.stringify({ authorized: false, targetUrl: TARGET_URL }));

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json() as { message: string };
    expect(body.message).toBe("analysis_authorization_required");
    expect(store.requestOnDemandScan).not.toHaveBeenCalled();
  });

  it("keeps the target checks when the confirmation field is not sent", async () => {
    const baseUrl = await start();
    for (const targetUrl of ["https://other.example.net/legal", "https://127.0.0.1/", "http://example.com/"]) {
      expect((await postAnalysis(baseUrl, JSON.stringify({ targetUrl }))).status).toBe(400);
    }
    expect(store.requestOnDemandScan).not.toHaveBeenCalled();
  });

  it("answers a target URL for another hostname with the catalogued mismatch code", async () => {
    const baseUrl = await start();
    const response = await postAnalysis(
      baseUrl,
      JSON.stringify({ authorized: true, targetUrl: "https://other.example.net/legal" }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      message: "scan_target_hostname_mismatch",
    });
    expect(store.requestOnDemandScan).not.toHaveBeenCalled();
  });

  it("does not echo a malformed JSON body or parser internals", async () => {
    const baseUrl = await start();
    const response = await postAnalysis(baseUrl, '{"authorized": true, "targetUrl": ');
    const text = await response.text();

    expect(response.status).toBe(400);
    // The response must neither echo the received body fields nor carry stack frames or file paths.
    expect(text).not.toContain('"targetUrl"');
    expect(text).not.toContain("authorized\": true");
    expect(text).not.toMatch(/\s at |\/src\/|node_modules|\.ts:\d+/u);
    expect(store.requestOnDemandScan).not.toHaveBeenCalled();
  });

  it("maps a storage failure on status reads to a generic 503 without leaking its detail", async () => {
    const baseUrl = await start();
    store.readPublicDomainSnapshot.mockRejectedValueOnce(new Error(SECRET_DETAIL));
    const response = await fetch(`${baseUrl}/${API_PREFIX}/domains/example.com/status`);
    const text = await response.text();

    expect(response.status).toBe(503);
    expect(text).toContain("development_security_unavailable");
    expect(text).not.toContain("10.0.0.5");
    expect(text).not.toContain("s3cret-test-value");
    expect(text).not.toContain("ECONNREFUSED");
  });

  it("maps a storage failure on analysis admission to a generic 503 without leaking its detail", async () => {
    const baseUrl = await start();
    store.requestOnDemandScan.mockRejectedValueOnce(new Error(SECRET_DETAIL));
    const response = await postAnalysis(
      baseUrl,
      JSON.stringify({ authorized: true, targetUrl: TARGET_URL }),
    );
    const text = await response.text();

    expect(response.status).toBe(503);
    expect(text).toContain("development_security_unavailable");
    expect(text).not.toContain("10.0.0.5");
    expect(text).not.toContain("s3cret-test-value");
  });

  it("maps a storage failure on report reads to a generic 503 without leaking its detail", async () => {
    const baseUrl = await start();
    store.readPublicReport.mockRejectedValueOnce(new Error(SECRET_DETAIL));
    const response = await fetch(`${baseUrl}/${API_PREFIX}/reports/${REPORT_ID}`);
    const text = await response.text();

    expect(response.status).toBe(503);
    expect(text).not.toContain("10.0.0.5");
    expect(text).not.toContain("s3cret-test-value");
  });

  it("returns the same not-found code for a malformed and for an unknown report identifier", async () => {
    const baseUrl = await start();
    const malformed = await fetch(`${baseUrl}/${API_PREFIX}/reports/not-a-uuid`);
    const unknown = await fetch(`${baseUrl}/${API_PREFIX}/reports/${REPORT_ID}`);

    expect(malformed.status).toBe(404);
    expect(unknown.status).toBe(404);
    await expect(malformed.json()).resolves.toMatchObject({
      message: "development_security_report_not_found",
    });
    await expect(unknown.json()).resolves.toMatchObject({
      message: "development_security_report_not_found",
    });
  });

  it("rejects an invalid hostname path parameter with the public code before touching storage", async () => {
    const baseUrl = await start();
    const response = await fetch(`${baseUrl}/${API_PREFIX}/domains/bad%20host/status`);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ message: "invalid_hostname" });
    expect(store.readPublicDomainSnapshot).not.toHaveBeenCalled();
  });
});
