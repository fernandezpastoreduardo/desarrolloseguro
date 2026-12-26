import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

const poolConstructed = vi.fn();
const poolOn = vi.fn();
vi.mock("pg", () => ({ Pool: vi.fn(function Pool() { poolConstructed(); return { end: vi.fn(), query: vi.fn(), on: poolOn }; }) }));
const createPublicAuditV2QueueConsumer = vi.fn((environment: unknown, dependencies: unknown) => { void environment; void dependencies; return null; });
vi.mock("./public-audit-v2-queue-consumer.js", () => ({
  createPublicAuditV2QueueConsumer: (environment: unknown, dependencies: unknown) => createPublicAuditV2QueueConsumer(environment, dependencies),
}));

import { createScanWorker } from "./worker-composition.js";

describe("createScanWorker V2 flag", () => {
  it("aborts startup on an invalid flag", () => {
    expect(() => createScanWorker({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "yes" }))
      .toThrow("public_audit_v2_worker_flag_invalid");
    expect(poolConstructed).not.toHaveBeenCalled();
  });
});

describe("createScanWorker V2 diagnostics", () => {
  const directory = mkdtempSync(join(tmpdir(), "worker-composition-"));
  const databaseUrlFile = join(directory, "worker-database-url");
  writeFileSync(databaseUrlFile, "postgres://ds_worker:synthetic@127.0.0.1:5432/desarrollo_seguro\n");
  afterAll(() => rmSync(directory, { recursive: true, force: true }));

  it("passes the closed diagnostic channel to the V2 queue consumer on the worker telemetry writer", () => {
    createPublicAuditV2QueueConsumer.mockClear();
    const writeTelemetry = vi.fn();

    createScanWorker({
      DS_WORKER_DATABASE_URL_FILE: databaseUrlFile,
      DS_RUNTIME_COORDINATOR_SOCKET: "/run/development-security-audit/coordinator.sock",
      DS_RUNTIME_COORDINATOR_UID: "1000",
      DS_RUNTIME_COORDINATOR_GID: "1000",
      DS_WORKER_IDLE_DELAY_MS: "1000",
      DS_WORKER_ERROR_DELAY_MS: "5000",
    }, writeTelemetry);

    expect(createPublicAuditV2QueueConsumer).toHaveBeenCalledOnce();
    expect(poolOn).toHaveBeenCalledWith("error", expect.any(Function));
    const dependencies = createPublicAuditV2QueueConsumer.mock.calls[0]![1] as {
      loopOptions?: { onDiagnostic?: (event: unknown) => void };
    };
    expect(typeof dependencies.loopOptions?.onDiagnostic).toBe("function");

    dependencies.loopOptions!.onDiagnostic!({
      jobId: "123e4567-e89b-42d3-a456-426614174030", stage: "processor",
      code: "public_browser_observation_incomplete", browserCodes: ["navigation_timeout"],
    });

    expect(writeTelemetry).toHaveBeenCalledOnce();
    expect(JSON.parse(writeTelemetry.mock.calls[0]![0] as string)).toEqual({
      type: "public_audit_v2_diagnostic", jobId: "123e4567-e89b-42d3-a456-426614174030", stage: "processor",
      code: "public_browser_observation_incomplete", browserCodes: ["navigation_timeout"],
    });
  });
});
