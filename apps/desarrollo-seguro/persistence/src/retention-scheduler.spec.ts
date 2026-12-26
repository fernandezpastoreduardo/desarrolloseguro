import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkServerIdentity } from "node:tls";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RETENTION_INTERVAL_MS,
  RETENTION_WINDOW_MS,
  PUBLIC_INACTIVITY_WINDOW_MS,
  resolveRetentionPoolConfig,
  runFailedJobCategoryPurge,
  runInactivePublicReportCleanup,
  runRetentionCycle,
  runRetentionScheduler,
  runRetentionSchedulerEntry,
} from "./retention-scheduler.js";

const DATABASE_URL =
  "postgresql://ds_retention:secret@development-security-database:5432/desarrollo_seguro";
const ONE_MINUTE_MS = 60_000;
let temporaryDirectory: string | undefined;

describe("report retention scheduler", () => {
  afterEach(() => {
    vi.useRealTimers();
    if (!temporaryDirectory) return;
    rmSync(temporaryDirectory, { recursive: true, force: true });
    temporaryDirectory = undefined;
  });

  it("purges only reports older than the enforced 90-day retention window", async () => {
    const now = new Date("2026-11-10T12:00:00.000Z");
    const query = vi.fn().mockResolvedValue({ rows: [{ deleted_rows: 4 }] });

    await expect(runRetentionCycle({ query }, () => now)).resolves.toBe(4);
    expect(query).toHaveBeenCalledWith(
      "SELECT public.ds_purge_expired_reports($1) AS deleted_rows",
      [new Date(now.getTime() - RETENTION_WINDOW_MS - ONE_MINUTE_MS)],
    );
  });

  it("purges inactive public reports using the separate 30-day policy", async () => {
    const now = new Date("2026-11-10T12:00:00.000Z");
    const query = vi.fn().mockResolvedValue({ rows: [{ deleted_rows: 3 }] });

    await expect(runInactivePublicReportCleanup({ query }, () => now)).resolves.toBe(3);
    expect(query).toHaveBeenCalledWith(
      "SELECT public.ds_purge_inactive_public_reports($1) AS deleted_rows",
      [new Date(now.getTime() - PUBLIC_INACTIVITY_WINDOW_MS - ONE_MINUTE_MS)],
    );
  });

  it("clears failure categories of jobs failed more than 90 days ago, not the rows", async () => {
    const now = new Date("2026-11-10T12:00:00.000Z");
    const query = vi.fn().mockResolvedValue({ rows: [{ cleared_rows: 2, due_rows: 0 }] });

    await expect(runFailedJobCategoryPurge({ query }, () => now)).resolves.toBe(2);
    expect(query).toHaveBeenCalledWith(
      "SELECT public.ds_purge_failed_job_categories($1) AS cleared_rows",
      [new Date(now.getTime() - RETENTION_WINDOW_MS - ONE_MINUTE_MS)],
    );
  });

  it("keeps a one-minute margin so the database boundary never rejects the cutoff", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ cleared_rows: 0, due_rows: 0 }] });

    await runFailedJobCategoryPurge({ query }, () => new Date("2026-11-10T12:00:00.000Z"));
    const [, parameters] = query.mock.calls[0] as [string, [Date]];
    expect(parameters[0].toISOString()).toBe("2026-08-12T11:59:00.000Z");
  });

  it("uses the application clock for the failure-category cutoff even when it runs ahead of the database", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ cleared_rows: 0, due_rows: 0 }] });
    const databaseNow = new Date("2026-11-10T12:00:00.000Z");
    const applicationNow = new Date(databaseNow.getTime() + 30_000);

    await runFailedJobCategoryPurge({ query }, () => applicationNow);
    const [, parameters] = query.mock.calls[0] as [string, [Date]];
    expect(parameters[0].getTime()).toBeLessThan(databaseNow.getTime() - RETENTION_WINDOW_MS);
  });

  it("rejects an invalid category-clearing count", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ cleared_rows: -1 }] });

    await expect(runFailedJobCategoryPurge({ query })).rejects.toThrow(
      "report_retention_result_invalid",
    );
  });

  it("rejects an invalid deletion count instead of masking database errors", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ deleted_rows: "many" }] });

    await expect(runRetentionCycle({ query })).rejects.toThrow(
      "report_retention_result_invalid",
    );
  });

  it("runs once at startup, then serially on the fixed daily interval", async () => {
    vi.useFakeTimers();
    const query = vi.fn().mockResolvedValue({ rows: [{ deleted_rows: 0, cleared_rows: 0, due_rows: 0 }] });
    const controller = new AbortController();
    const onSuccess = vi.fn();
    const scheduler = runRetentionScheduler({ query }, {
      signal: controller.signal,
      now: () => new Date("2026-11-10T12:00:00.000Z"),
      onError: vi.fn(),
      onSuccess,
    });

    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(query).toHaveBeenCalledTimes(8);
    expect(onSuccess).toHaveBeenCalledWith("retention_cycle_completed", 0);
    await vi.advanceTimersByTimeAsync(RETENTION_INTERVAL_MS);
    await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(16));

    controller.abort();
    await scheduler;
    expect(query).toHaveBeenCalledTimes(16);
  });

  it("keeps running after a safe failure report and exits promptly on abort", async () => {
    vi.useFakeTimers();
    const query = vi
      .fn()
      .mockRejectedValueOnce(new Error("sensitive database detail"))
      .mockResolvedValueOnce({ rows: [{ deleted_rows: 0, cleared_rows: 0, due_rows: 0 }] })
      .mockResolvedValue({ rows: [{ deleted_rows: 0, cleared_rows: 0, due_rows: 0 }] });
    const onError = vi.fn();
    const controller = new AbortController();
    const scheduler = runRetentionScheduler({ query }, {
      signal: controller.signal,
      onError,
    });

    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError).toHaveBeenCalledWith("retention_reports_purge_failed");
    await vi.advanceTimersByTimeAsync(RETENTION_INTERVAL_MS);
    await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(16));

    controller.abort();
    await scheduler;
  });

  it("purges the visual evidence older than 90 days, with the margin against the database clock", async () => {
    const { runVisualEvidencePurge } = await import("./retention-scheduler.js");
    const now = new Date("2026-12-25T12:00:00.000Z");
    const query = vi.fn().mockResolvedValue({ rows: [{ deleted_rows: 3 }] });
    await expect(runVisualEvidencePurge({ query }, () => now)).resolves.toBe(3);
    expect(query).toHaveBeenCalledWith(
      "SELECT public.ds_purge_public_audit_visual_evidence($1) AS deleted_rows",
      [new Date(now.getTime() - 90 * 86_400_000 - 60_000)],
    );
    await expect(runVisualEvidencePurge({ query: vi.fn().mockResolvedValue({ rows: [] }) })).rejects.toThrow();
  });

  it("reports each failing stage with its own safe category and still runs the others", async () => {
    vi.useFakeTimers();
    const query = vi
      .fn()
      .mockRejectedValueOnce(new Error("sensitive database detail"))
      .mockRejectedValueOnce(new Error("sensitive database detail"))
      .mockResolvedValue({ rows: [{ deleted_rows: 0, cleared_rows: 2, due_rows: 0 }] });
    const onError = vi.fn();
    const onSuccess = vi.fn();
    const controller = new AbortController();
    const scheduler = runRetentionScheduler({ query }, { signal: controller.signal, onError, onSuccess });

    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(2));
    expect(onError).toHaveBeenNthCalledWith(1, "retention_reports_purge_failed");
    expect(onError).toHaveBeenNthCalledWith(2, "retention_inactive_purge_failed");
    // Ocho etapas: informes, inactividad, categorías de fallo, evidencia visual, dominios sin uso, métricas técnicas,
    // registros de custodia vencidos y revisión de custodia.
    expect(query).toHaveBeenCalledTimes(8);
    expect(onSuccess).not.toHaveBeenCalled();

    controller.abort();
    await scheduler;
  });

  it("uses a dedicated file secret and CA-verified TLS in production", () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-retention-test-"));
    const urlPath = join(temporaryDirectory, "retention-url");
    const caPath = join(temporaryDirectory, "ca.crt");
    writeFileSync(urlPath, `${DATABASE_URL}\n`, { mode: 0o600 });
    generateCertificateAuthority(caPath);
    const ca = readFileSync(caPath, "utf8");

    expect(
      resolveRetentionPoolConfig({
        NODE_ENV: "production",
        DS_RETENTION_DATABASE_URL_FILE: urlPath,
        DS_RETENTION_DATABASE_TLS_CA_FILE: caPath,
      }),
    ).toEqual({
      connectionString: DATABASE_URL,
      max: 1,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 10_000,
      application_name: "desarrollo-seguro-retention",
      ssl: {
        ca,
        checkServerIdentity,
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
      },
    });
  });

  it("rejects a missing production CA and any URL outside its dedicated role/database", () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-retention-test-"));
    const urlPath = join(temporaryDirectory, "retention-url");
    writeFileSync(urlPath, `${DATABASE_URL}\n`, { mode: 0o600 });
    expect(() =>
      resolveRetentionPoolConfig({
        NODE_ENV: "production",
        DS_RETENTION_DATABASE_URL_FILE: urlPath,
      }),
    ).toThrow("retention_configuration_invalid");

    const unsafeUrlPath = join(temporaryDirectory, "unsafe-url");
    writeFileSync(
      unsafeUrlPath,
      `${DATABASE_URL.replace("ds_retention", "ds_worker")}\n`,
      { mode: 0o600 },
    );
    expect(() =>
      resolveRetentionPoolConfig({
        DS_RETENTION_DATABASE_URL_FILE: unsafeUrlPath,
      }),
    ).toThrow("retention_configuration_invalid");
  });

  it("reports a malformed percent-escape in the retention username with the configuration code", () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "retention-uri-"));
    const urlPath = join(temporaryDirectory, "malformed-url");
    writeFileSync(
      urlPath,
      "postgresql://ds_retention%E0%A4%A:secret@development-security-database:5432/desarrollo_seguro\n",
      { mode: 0o600 },
    );
    let captured: unknown;
    try {
      resolveRetentionPoolConfig({ DS_RETENTION_DATABASE_URL_FILE: urlPath });
    } catch (error) {
      captured = error;
    }
    expect(captured).not.toBeInstanceOf(URIError);
    expect((captured as Error).message).toBe("retention_configuration_invalid");
    expect(String((captured as Error).stack ?? "")).not.toContain("secret");
  });

  it("emits a safe catalogued failure instead of throwing when the configuration is invalid", async () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-retention-entry-test-"));
    const urlPath = join(temporaryDirectory, "retention-url");
    const secretUrl = "postgresql://ds_worker:s3cret-value@wrong-host:5432/other_db";
    writeFileSync(urlPath, `${secretUrl}\n`, { mode: 0o600 });
    const stdout = vi.fn();
    const stderr = vi.fn();
    const createPool = vi.fn();

    const exitCode = await runRetentionSchedulerEntry(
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
      category: "retention_scheduler_failed",
    });
    expect(line).not.toContain("s3cret-value");
    expect(line).not.toContain("wrong-host");
    expect(line).not.toContain(urlPath);
    expect(line).not.toContain("ds_worker");
  });

  it("creates the pool from a valid dedicated configuration and exits cleanly on abort", async () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "ds-retention-entry-test-"));
    const urlPath = join(temporaryDirectory, "retention-url");
    writeFileSync(urlPath, `${DATABASE_URL}\n`, { mode: 0o600 });
    const stdout = vi.fn();
    const stderr = vi.fn();
    const pool = { query: vi.fn(), end: vi.fn().mockResolvedValue(undefined) };
    const createPool = vi.fn().mockReturnValue(pool);
    const controller = new AbortController();
    controller.abort();

    const exitCode = await runRetentionSchedulerEntry(
      { DS_RETENTION_DATABASE_URL_FILE: urlPath },
      { signal: controller.signal, stdout, stderr, createPool },
    );

    expect(exitCode).toBe(0);
    expect(createPool).toHaveBeenCalledTimes(1);
    expect(stderr).not.toHaveBeenCalled();
    expect(pool.end).toHaveBeenCalledTimes(1);
  });
});

describe("retention scheduler failure categories", () => {
  it("names every failed stage instead of losing the cause", async () => {
    const directory = mkdtempSync(join(tmpdir(), "ds-retention-categories-test-"));
    const urlPath = join(directory, "retention-url");
    writeFileSync(urlPath, `${DATABASE_URL}\n`, { mode: 0o600 });
    const controller = new AbortController();
    const lines: string[] = [];
    const pool = {
      query: vi.fn().mockRejectedValue(new Error("database down")),
      end: vi.fn().mockResolvedValue(undefined),
    };
    try {
      const exitCode = await runRetentionSchedulerEntry({ DS_RETENTION_DATABASE_URL_FILE: urlPath }, {
        signal: controller.signal,
        stdout: vi.fn(),
        stderr: (line) => {
          lines.push((JSON.parse(line) as { category: string }).category);
          if (lines.length >= 8) controller.abort();
        },
        createPool: vi.fn().mockReturnValue(pool),
      });

      expect(lines).toEqual([
        "retention_reports_purge_failed",
        "retention_inactive_purge_failed",
        "retention_failure_category_purge_failed",
        "retention_visual_evidence_purge_failed",
        "retention_stale_domain_purge_failed",
        "retention_technical_metrics_purge_failed",
        "retention_custody_purge_failed",
        "retention_custody_review_check_failed",
      ]);
      expect(exitCode).toBe(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

function generateCertificateAuthority(certificatePath: string): void {
  execFileSync(
    "/usr/bin/openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=Development Security retention test CA",
      "-addext",
      "basicConstraints=critical,CA:TRUE",
      "-keyout",
      join(temporaryDirectory ?? tmpdir(), "retention-test-key.pem"),
      "-out",
      certificatePath,
    ],
    { stdio: "ignore" },
  );
}

describe("stale domain purge", () => {
  it("purges in batches of 500 until a short batch, with a one-minute margin over 30 days", async () => {
    const { runStaleDomainPurge, STALE_DOMAIN_BATCH, STALE_DOMAIN_WINDOW_MS } = await import("./retention-scheduler.js");
    const now = new Date("2026-11-10T12:00:00.000Z");
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{ deleted_rows: STALE_DOMAIN_BATCH }] })
      .mockResolvedValueOnce({ rows: [{ deleted_rows: 7 }] });
    await expect(runStaleDomainPurge({ query }, () => now)).resolves.toBe(STALE_DOMAIN_BATCH + 7);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query).toHaveBeenCalledWith(
      "SELECT public.ds_purge_stale_domains($1, $2) AS deleted_rows",
      [new Date(now.getTime() - STALE_DOMAIN_WINDOW_MS - 60_000), STALE_DOMAIN_BATCH],
    );
  });

  it("rejects an invalid count", async () => {
    const { runStaleDomainPurge } = await import("./retention-scheduler.js");
    await expect(runStaleDomainPurge({ query: vi.fn().mockResolvedValue({ rows: [{ deleted_rows: "x" }] }) })).rejects.toThrow();
  });
});

describe("technical metrics and custody stages", () => {
  const now = () => new Date("2026-12-26T12:00:00.000Z");

  it("purges technical metrics 30 days after the last activity, in every domain", async () => {
    const { runTechnicalMetricsPurge } = await import("./retention-scheduler.js");
    const query = vi.fn().mockResolvedValue({ rows: [{ deleted_rows: 3 }] });
    await expect(runTechnicalMetricsPurge({ query }, now)).resolves.toBe(3);
    expect(query).toHaveBeenCalledWith(
      "SELECT public.ds_purge_scan_technical_metrics($1) AS deleted_rows",
      [new Date("2026-11-26T11:59:00.000Z")],
    );
  });

  it("purges custody records five calendar years after they close", async () => {
    const { runExpiredCustodyPurge } = await import("./retention-scheduler.js");
    const query = vi.fn().mockResolvedValue({ rows: [{ deleted_rows: 0 }] });
    await runExpiredCustodyPurge({ query }, now);
    expect(query).toHaveBeenCalledWith(
      "SELECT public.ds_purge_expired_custody_records($1) AS deleted_rows",
      [new Date("2021-12-26T11:59:00.000Z")],
    );
  });

  it("warns when a custody hold is due for review and stays quiet otherwise", async () => {
    const { runRetentionScheduler } = await import("./retention-scheduler.js");
    for (const [due, warnings] of [[2, ["retention_custody_review_due"]], [0, []]] as const) {
      const controller = new AbortController();
      const onError = vi.fn();
      const query = vi.fn(async (sql: string) => ({
        rows: [{ deleted_rows: 0, cleared_rows: 0, due_rows: sql.includes("holds_due_review") ? due : 0 }],
      }));
      await runRetentionScheduler({ query: query as never }, {
        signal: controller.signal, now, onError, onSuccess: () => controller.abort(),
      });
      expect(onError.mock.calls.map(([category]) => category)).toEqual(warnings);
    }
  });

  it("keeps running when a cycle affects more rows than a notification may report", async () => {
    const { runRetentionScheduler } = await import("./retention-scheduler.js");
    const controller = new AbortController();
    const onSuccess = vi.fn(() => controller.abort());
    const query = vi.fn().mockResolvedValue({ rows: [{ deleted_rows: 400, cleared_rows: 400, due_rows: 0 }] });
    await runRetentionScheduler({ query }, { signal: controller.signal, now, onSuccess });
    expect(onSuccess).toHaveBeenCalledWith("retention_cycle_completed", 1_000);
  });
});
