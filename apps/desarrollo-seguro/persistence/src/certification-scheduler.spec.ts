import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CERTIFICATION_AUDIT_INTERVAL_MS,
  resolveCertificationPoolConfig,
  runCertificationAuditCycle,
  runCertificationScheduler,
  runCertificationSchedulerEntry,
} from "./certification-scheduler.js";

describe("certification audit scheduler", () => {
  afterEach(() => vi.useRealTimers());

  it("checks for due certifications every five minutes", () => {
    expect(CERTIFICATION_AUDIT_INTERVAL_MS).toBe(5 * 60 * 1_000);
  });

  it("enqueues due certification audits with the scheduler clock", async () => {
    const now = new Date("2026-11-18T16:00:00.000Z");
    const query = vi.fn().mockResolvedValue({
      rows: [{ ds_enqueue_due_certification_scans: 2 }],
    });

    await expect(runCertificationAuditCycle({ query }, () => now)).resolves.toBe(2);
    expect(query).toHaveBeenCalledWith(
      "SELECT public.ds_enqueue_due_certification_scans($1) AS ds_enqueue_due_certification_scans",
      [now],
    );
  });

  it("rejects invalid scheduler results", async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ ds_enqueue_due_certification_scans: "two" }],
    });

    await expect(runCertificationAuditCycle({ query })).rejects.toThrow(
      "certification_audit_result_invalid",
    );
  });

  it("continues after a safe failure and exits on abort", async () => {
    vi.useFakeTimers();
    const query = vi
      .fn()
      .mockRejectedValueOnce(new Error("database detail"))
      .mockResolvedValue({ rows: [{ ds_enqueue_due_certification_scans: 0 }] });
    const onError = vi.fn();
    const onSuccess = vi.fn();
    const controller = new AbortController();
    const scheduler = runCertificationScheduler({ query }, {
      signal: controller.signal,
      onError,
      onSuccess,
    });

    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith("certification_audit_cycle_failed"));
    await vi.advanceTimersByTimeAsync(CERTIFICATION_AUDIT_INTERVAL_MS);
    await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(2));
    expect(onSuccess).toHaveBeenCalledWith("certification_audit_cycle_completed", 0);
    controller.abort();
    await scheduler;
  });

  it("accepts only the dedicated retention role database", () => {
    const directory = mkdtempSync(join(tmpdir(), "ds-certification-test-"));
    const urlPath = join(directory, "retention-url");
    writeFileSync(
      urlPath,
      "postgresql://ds_retention:secret@development-security-database:5432/desarrollo_seguro\n",
      { mode: 0o600 },
    );
    expect(resolveCertificationPoolConfig({
      DS_RETENTION_DATABASE_URL_FILE: urlPath,
    })).toMatchObject({
      max: 1,
      application_name: "desarrollo-seguro-certification-scheduler",
    });
    rmSync(directory, { recursive: true, force: true });
    expect(() => resolveCertificationPoolConfig({
      DS_RETENTION_DATABASE_URL_FILE: join(directory, "missing"),
    })).toThrow("certification_scheduler_configuration_invalid");
  });

  it("emits a safe catalogued failure instead of throwing when the configuration is invalid", async () => {
    const directory = mkdtempSync(join(tmpdir(), "ds-certification-entry-test-"));
    const urlPath = join(directory, "retention-url");
    const secretUrl = "postgresql://ds_retention:s3cret-value@wrong-host:5432/other_db";
    writeFileSync(urlPath, `${secretUrl}\n`, { mode: 0o600 });
    const stdout = vi.fn();
    const stderr = vi.fn();
    const createPool = vi.fn();
    try {
      const exitCode = await runCertificationSchedulerEntry(
        { DS_RETENTION_DATABASE_URL_FILE: urlPath },
        { signal: new AbortController().signal, stdout, stderr, createPool },
      );

      expect(exitCode).toBe(1);
      expect(createPool).not.toHaveBeenCalled();
      expect(stdout).not.toHaveBeenCalled();
      expect(stderr).toHaveBeenCalledTimes(1);
      const line = stderr.mock.calls[0]?.[0] as string;
      expect(JSON.parse(line)).toMatchObject({
        event: "ds_scheduler_notification",
        category: "certification_scheduler_failed",
      });
      expect(line).not.toContain("s3cret-value");
      expect(line).not.toContain("wrong-host");
      expect(line).not.toContain(urlPath);
      expect(line).not.toContain("ds_retention");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
