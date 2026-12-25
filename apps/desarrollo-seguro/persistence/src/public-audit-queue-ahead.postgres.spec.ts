import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;

function runtimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  return url.toString();
}

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-admission.md (cola, migración 102).
describePostgres.sequential("public audit V2 queue ahead PostgreSQL (migración 102)", () => {
  let admin: Pool;
  const hostnames: string[] = [];

  beforeAll(() => { admin = new Pool({ connectionString: runtimeUrl(), max: 1 }); });
  afterAll(async () => {
    await admin.query("DELETE FROM public.ds_public_audit_jobs WHERE hostname = ANY($1)", [hostnames]);
    await admin.query("DELETE FROM public.ds_domains WHERE hostname = ANY($1)", [hostnames]);
    await admin.end();
  });

  async function seed(state: "queued" | "running" | "failed", minutesAgo: number, optedOut = false): Promise<{ hostname: string; id: string }> {
    const hostname = `queue-ahead-${randomUUID().replaceAll("-", "")}.example.org`;
    hostnames.push(hostname);
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version, opted_out_at)
       VALUES ($1, 'on_demand', 'domain-v5', CASE WHEN $2 THEN now() ELSE NULL END)`,
      [hostname, optedOut],
    );
    const id = randomUUID();
    const running = state === "running";
    const failed = state === "failed";
    await admin.query(
      `INSERT INTO public.ds_public_audit_jobs(id, hostname, target_url, state, queued_at, started_at, finished_at, public_error_code,
         lease_until, lease_token, progress_json)
       VALUES ($1, $2, $3, $4, now() - make_interval(mins => $5), CASE WHEN $6 THEN now() ELSE NULL END,
         CASE WHEN $7 THEN now() ELSE NULL END, CASE WHEN $7 THEN 'capture_failed' ELSE NULL END,
         CASE WHEN $6 THEN now() + interval '5 minutes' ELSE NULL END, CASE WHEN $6 THEN gen_random_uuid() ELSE NULL END,
         CASE WHEN $6 THEN '{"stage":"capture","code":"started"}'::jsonb ELSE NULL END)`,
      [id, hostname, `https://${hostname}/`, state, minutesAgo, running, failed],
    );
    return { hostname, id };
  }

  async function ahead(job: { hostname: string; id: string }): Promise<number | null> {
    const result = await admin.query<{ n: number | null }>("SELECT public.ds_public_audit_queue_ahead($1, $2::uuid) AS n", [job.hostname, job.id]);
    return result.rows[0]!.n;
  }

  it("counts earlier queued jobs and running jobs, in claim order", async () => {
    // Antes de sembrar: lo que ya hay en la base (otras suites) por delante de cualquier trabajo nuevo y antiguo.
    const first = await seed("queued", 20);
    const base = (await ahead(first))!;
    const second = await seed("queued", 10);
    expect(await ahead(second)).toBe(base + 1);
    const running = await seed("running", 30);
    expect(running.id).toBeTruthy();
    expect(await ahead(first)).toBe(base + 1);
    expect(await ahead(second)).toBe(base + 2);
    const third = await seed("queued", 1);
    expect(await ahead(third)).toBe(base + 3);
  });

  it("returns NULL for a job that is not queued, unknown, of another domain or opted out", async () => {
    const failed = await seed("failed", 5);
    expect(await ahead(failed)).toBeNull();
    const queued = await seed("queued", 5);
    expect(await ahead({ hostname: "other.example.org", id: queued.id })).toBeNull();
    expect(await ahead({ hostname: queued.hostname, id: randomUUID() })).toBeNull();
    const optedOut = await seed("queued", 5, true);
    expect(await ahead(optedOut)).toBeNull();
  });

  it("is executable by ds_api only, not by PUBLIC, and reveals no domain (a single integer)", async () => {
    const privileges = await admin.query<{ api: boolean; worker: boolean; public_: boolean }>(
      `SELECT has_function_privilege('ds_api', 'public.ds_public_audit_queue_ahead(text, uuid)', 'EXECUTE') AS api,
              has_function_privilege('ds_worker', 'public.ds_public_audit_queue_ahead(text, uuid)', 'EXECUTE') AS worker,
              has_function_privilege('public', 'public.ds_public_audit_queue_ahead(text, uuid)', 'EXECUTE') AS public_`,
    );
    expect(privileges.rows[0]).toEqual({ api: true, worker: false, public_: false });
    const type = await admin.query<{ t: string }>("SELECT pg_get_function_result('public.ds_public_audit_queue_ahead(text, uuid)'::regprocedure) AS t");
    expect(type.rows[0]!.t).toBe("integer");
  });
});
