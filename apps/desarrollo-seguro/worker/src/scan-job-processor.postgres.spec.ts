import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PostgresScanStore } from "@desarrolloseguro/persistence";
import { ScanJobProcessor, type ScanExecutor } from "./scan-job-processor.js";

const TEST_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const TEST_POSTGRES_ISOLATED = process.env.DS_TEST_POSTGRES_ISOLATED;
// La admisión real rechaza este host (scan_hostname_not_canonical): la fila se deja directamente
// en la base, como si hubiera llegado sin validar, para que el worker lo trate como terminal.
const INVALID_HOSTNAME = "127.0.0.1";
const VALID_HOSTNAME = "sample.example.net";
const PROFILE = "controls-v1";
const REPLACEMENT_LEASE_TOKEN = "d3d3d3d3-d3d3-4d3d-8d3d-d3d3d3d3d3d3";

const describeIsolatedPostgres = hasSafeTestTarget() ? describe : describe.skip;

describeIsolatedPostgres.sequential("ScanJobProcessor over PostgreSQL", () => {
  let pool: Pool;
  let store: PostgresScanStore;

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) return;
    pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
    store = new PostgresScanStore(pool);
    if (!(await store.healthCheck())) throw new Error("isolated_postgres_unavailable");
  });

  beforeEach(async () => {
    await pool.query(
      `TRUNCATE ds_scan_metrics, ds_check_results, ds_scan_runs,
       ds_scan_jobs, ds_domains CASCADE`,
    );
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("closes a claimed job with an invalid hostname as a terminal failure in the stored row", async () => {
    await pool.query(
      `INSERT INTO ds_domains(hostname, enrollment, profile_version) VALUES($1, 'on_demand', $2)
       ON CONFLICT(hostname) DO NOTHING`,
      [INVALID_HOSTNAME, PROFILE],
    );
    await store.ensureDomain(VALID_HOSTNAME, "on_demand", PROFILE);
    const jobId = await enqueue(VALID_HOSTNAME);
    await pool.query("UPDATE ds_scan_jobs SET hostname = $2 WHERE id = $1", [jobId, INVALID_HOSTNAME]);
    const execute = vi.fn();
    const processor = new ScanJobProcessor(store, { execute: execute as ScanExecutor["execute"] });

    await expect(processor.processNext()).resolves.toBe("failed");

    expect(execute).not.toHaveBeenCalled();
    const row = await readJob(jobId);
    expect(row).toMatchObject({
      state: "failed",
      attempts: 1,
      public_error_code: "executor_failed",
      failure_diagnostic: { stage: "executor", code: "executor_application_failed" },
    });
    expect(row.finished_at).not.toBeNull();
    expect(await countRuns(jobId)).toBe(0);
    // Ya no queda nada reclamable: el trabajo no se queda colgado.
    await expect(processor.processNext()).resolves.toBe("idle");
  });

  it("leaves a job whose lease was replaced mid-run without a stored result or failure", async () => {
    await store.ensureDomain(VALID_HOSTNAME, "on_demand", PROFILE);
    const jobId = await enqueue(VALID_HOSTNAME);
    const executor: ScanExecutor = {
      execute: async (job, _signal, onProgress) => {
        // Otro worker reclama el lease mientras este ejecuta.
        await pool.query("UPDATE ds_scan_jobs SET lease_token = $2 WHERE id = $1", [job.id, REPLACEMENT_LEASE_TOKEN]);
        await onProgress?.({ aspect: "ethics", state: "running" });
        return unreachableResult();
      },
    };
    const processor = new ScanJobProcessor(store, executor);

    await expect(processor.processNext()).resolves.toBe("lease_lost");

    const row = await readJob(jobId);
    expect(row).toMatchObject({
      state: "running",
      lease_token: REPLACEMENT_LEASE_TOKEN,
      public_error_code: null,
      failure_diagnostic: null,
      finished_at: null,
    });
    expect(await countRuns(jobId)).toBe(0);
  });

  async function enqueue(hostname: string): Promise<string> {
    const queued = await store.ensureFreshScan({
      hostname,
      profileVersion: PROFILE,
      trigger: "requested",
    });
    if (queued.kind !== "queued") throw new Error("expected_queued_scan_job");
    return queued.jobId;
  }

  async function readJob(jobId: string): Promise<JobRow> {
    const result = await pool.query<JobRow>(
      `SELECT state, attempts, lease_token, finished_at, public_error_code, failure_diagnostic
       FROM ds_scan_jobs WHERE id = $1`,
      [jobId],
    );
    const row = result.rows[0];
    if (!row) throw new Error("scan_job_row_missing");
    return row;
  }

  async function countRuns(jobId: string): Promise<number> {
    const result = await pool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM ds_scan_runs WHERE job_id = $1",
      [jobId],
    );
    return Number(result.rows[0]?.count ?? "0");
  }
});

type JobRow = {
  state: string;
  attempts: number;
  lease_token: string | null;
  finished_at: Date | null;
  public_error_code: string | null;
  failure_diagnostic: Record<string, unknown> | null;
};

function unreachableResult(): never {
  throw new Error("executor_result_reached_after_lease_loss");
}

function hasSafeTestTarget(): boolean {
  if (TEST_POSTGRES_ISOLATED !== "1" || !TEST_DATABASE_URL) return false;
  try {
    const url = new URL(TEST_DATABASE_URL);
    const databaseName = decodeURIComponent(url.pathname.slice(1));
    return (
      (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
      ["localhost", "127.0.0.1", "::1"].includes(url.hostname) &&
      databaseName.startsWith("development_security_test_") &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}
