import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const MIGRATION_104 = new URL("../migrations/104_public_audit_failure_stage.sql", import.meta.url);

function runtimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  return url.toString();
}

type JobRow = { id: string; state: string; failure_stage: string | null };

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-progress-steps.md (sección 3, FLW2-T4).
// La fase del fallo se fija en la transición a `failed` a partir del último progreso válido; no depende de quien cierre el trabajo.
describePostgres.sequential("public audit V2 failure stage PostgreSQL (migración 104)", () => {
  let admin: Pool;
  const hostnames: string[] = [];

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
  });

  afterAll(async () => {
    if (hostnames.length > 0) {
      await admin.query("DELETE FROM public.ds_public_audit_jobs WHERE hostname = ANY($1)", [hostnames]);
      await admin.query("DELETE FROM public.ds_domains WHERE hostname = ANY($1)", [hostnames]);
    }
    await admin.end();
  });

  async function seedJob(options: {
    state: "queued" | "failed";
    progress: unknown;
    errorCode?: string | null;
  }): Promise<string> {
    const hostname = `failure-stage-${randomUUID().replaceAll("-", "")}.example.org`;
    hostnames.push(hostname);
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'public-audit-v1') ON CONFLICT (hostname) DO NOTHING`,
      [hostname],
    );
    const failed = options.state === "failed";
    const inserted = await admin.query<{ id: string }>(
      `INSERT INTO public.ds_public_audit_jobs(hostname, target_url, state, finished_at, public_error_code, progress_json)
       VALUES ($1, $2, $3, CASE WHEN $3 = 'failed' THEN now() ELSE NULL END, $4, $5::jsonb) RETURNING id`,
      [
        hostname,
        `https://${hostname}/`,
        options.state,
        failed ? (options.errorCode ?? "capture_failed") : null,
        options.progress === null ? null : JSON.stringify(options.progress),
      ],
    );
    return inserted.rows[0]!.id;
  }

  async function readJob(id: string): Promise<JobRow> {
    const result = await admin.query<JobRow>(
      "SELECT id, state, failure_stage FROM public.ds_public_audit_jobs WHERE id = $1",
      [id],
    );
    return result.rows[0]!;
  }

  it("stamps the stage of the last valid progress when the job becomes failed", async () => {
    const id = await seedJob({ state: "failed", progress: { stage: "consent", code: "started" } });
    expect((await readJob(id)).failure_stage).toBe("consent");
  });

  it("leaves the stage null when the job never published a valid progress", async () => {
    expect((await readJob(await seedJob({ state: "failed", progress: null }))).failure_stage).toBeNull();
    expect((await readJob(await seedJob({ state: "failed", progress: { stage: "consent" } }))).failure_stage).toBeNull();
    expect((await readJob(await seedJob({ state: "failed", progress: { stage: "consent_stage", code: "decided" } }))).failure_stage).toBeNull();
  });

  it("never stamps a stage on a job that is not failed", async () => {
    const queued = await seedJob({ state: "queued", progress: { stage: "capture", code: "started" } });
    expect((await readJob(queued)).failure_stage).toBeNull();
  });

  it("rejects a stage outside the closed list and a stage on a non-failed job", async () => {
    const id = await seedJob({ state: "failed", progress: null });
    await expect(admin.query("UPDATE public.ds_public_audit_jobs SET failure_stage = 'analysis' WHERE id = $1", [id]))
      .rejects.toThrow();
    const queued = await seedJob({ state: "queued", progress: null });
    await expect(admin.query("UPDATE public.ds_public_audit_jobs SET failure_stage = 'capture' WHERE id = $1", [queued]))
      .rejects.toThrow();
  });

  it("reads the stage only for failed jobs through ds_read_public_audit_failure_stage", async () => {
    const id = await seedJob({ state: "failed", progress: { stage: "capture", code: "partial" } });
    const hostname = (await admin.query<{ hostname: string }>("SELECT hostname FROM public.ds_public_audit_jobs WHERE id = $1", [id])).rows[0]!.hostname;
    const read = await admin.query<{ failure_stage: string | null }>(
      "SELECT public.ds_read_public_audit_failure_stage($1, $2::uuid) AS failure_stage", [hostname, id],
    );
    expect(read.rows[0]?.failure_stage).toBe("capture");
  });

  it("applies migration 104 twice and backfills failed jobs with a valid last progress", async () => {
    const id = await seedJob({ state: "failed", progress: { stage: "assembly", code: "completed" } });
    await admin.query("UPDATE public.ds_public_audit_jobs SET failure_stage = NULL WHERE id = $1", [id]);
    const sql = readFileSync(MIGRATION_104, "utf8");
    await admin.query(sql);
    await admin.query(sql);
    expect((await readJob(id)).failure_stage).toBe("assembly");
  });
});
