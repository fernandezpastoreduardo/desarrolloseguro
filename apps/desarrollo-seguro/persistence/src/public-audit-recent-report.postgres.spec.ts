import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const MIGRATION_101 = new URL("../migrations/101_public_audit_recent_report_gate.sql", import.meta.url);
// Reaplicar la 101 sustituye la función por su versión antigua: la 103 (que la redefine con todas las reglas) se repone siempre.
const MIGRATION_103 = new URL("../migrations/103_public_audit_admission_hardening.sql", import.meta.url);

function runtimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  return url.toString();
}

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-admission.md (FLW2-T6).
// Como mucho un análisis por dominio cada 10 minutos: si hay un informe publicado de hace menos de 10 min,
// ds_enqueue_public_audit devuelve ese trabajo (complete/incomplete) en vez de encolar otro.
describePostgres.sequential("public audit V2 recent report gate PostgreSQL (migración 101)", () => {
  let admin: Pool;
  const hostnames: string[] = [];

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
  });

  afterAll(async () => {
    // Los informes son inmutables (trigger de 085): no se borran. Sus dominios y los trabajos con informe se quedan;
    // los nombres son únicos por ejecución y la base es efímera de prueba. Se limpian solo trabajos y dominios sin informe.
    if (hostnames.length > 0) {
      await admin.query(
        "DELETE FROM public.ds_public_audit_jobs WHERE hostname = ANY($1) AND report_id IS NULL",
        [hostnames],
      );
      await admin.query(
        `DELETE FROM public.ds_domains WHERE hostname = ANY($1)
           AND NOT EXISTS (SELECT 1 FROM public.ds_public_audit_reports r WHERE r.hostname = ds_domains.hostname)`,
        [hostnames],
      );
    }
    await admin.end();
  });

  function newHostname(): string {
    const hostname = `recent-report-${randomUUID().replaceAll("-", "")}.example.org`;
    hostnames.push(hostname);
    return hostname;
  }

  async function seedDomain(hostname: string): Promise<void> {
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'domain-v5') ON CONFLICT (hostname) DO NOTHING`,
      [hostname],
    );
  }

  // Informe publicado con el JSON mínimo que aceptan las restricciones de ds_public_audit_reports.
  async function seedReport(hostname: string, status: "complete" | "incomplete", minutesAgo: number): Promise<string> {
    const id = randomUUID();
    const completedAt = new Date(Date.now() - minutesAgo * 60_000).toISOString();
    await admin.query(
      `INSERT INTO public.ds_public_audit_reports(id, hostname, profile_version, status, completed_at, score_value, report_json)
       VALUES ($1, $2, 'public-audit-v1', $3, $4, NULL, $5::jsonb)`,
      [
        id,
        hostname,
        status,
        completedAt,
        JSON.stringify({
          policyVersion: "public-audit-published-report-v1",
          reportId: id,
          hostname,
          profileVersion: "public-audit-v1",
          status,
          completedAt,
          score: { value: null },
        }),
      ],
    );
    return id;
  }

  async function seedJob(hostname: string, state: "complete" | "incomplete" | "failed" | "queued", options: {
    minutesAgo?: number;
    reportId?: string | null;
  } = {}): Promise<string> {
    const finished = state === "complete" || state === "incomplete" || state === "failed";
    const inserted = await admin.query<{ id: string }>(
      `INSERT INTO public.ds_public_audit_jobs(hostname, target_url, state, finished_at, report_id, public_error_code)
       VALUES ($1, $2, $3,
         CASE WHEN $4::boolean THEN now() - ($5::integer * interval '1 minute') ELSE NULL END,
         $6::uuid,
         CASE WHEN $3 = 'failed' THEN 'capture_failed' ELSE NULL END)
       RETURNING id`,
      [hostname, `https://${hostname}/`, state, finished, options.minutesAgo ?? 0, options.reportId ?? null],
    );
    return inserted.rows[0].id;
  }

  async function enqueue(hostname: string): Promise<{ outcome: string; job_id: string | null }> {
    const result = await admin.query<{ outcome: string; job_id: string | null }>(
      "SELECT outcome, job_id FROM public.ds_enqueue_public_audit($1, $2)",
      [hostname, `https://${hostname}/`],
    );
    return result.rows[0];
  }

  async function jobCount(hostname: string): Promise<number> {
    const result = await admin.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.ds_public_audit_jobs WHERE hostname = $1",
      [hostname],
    );
    return Number(result.rows[0].count);
  }

  it("devuelve el informe reciente (complete) sin encolar otro análisis", async () => {
    const hostname = newHostname();
    await seedDomain(hostname);
    const report = await seedReport(hostname, "complete", 2);
    const job = await seedJob(hostname, "complete", { minutesAgo: 2, reportId: report });

    const result = await enqueue(hostname);

    expect(result).toEqual({ outcome: "complete", job_id: job });
    expect(await jobCount(hostname)).toBe(1);
  });

  it("un informe incomplete reciente no bloquea el reintento", async () => {
    const hostname = newHostname();
    await seedDomain(hostname);
    const report = await seedReport(hostname, "incomplete", 9);
    const job = await seedJob(hostname, "incomplete", { minutesAgo: 9, reportId: report });

    const result = await enqueue(hostname);

    expect(result.outcome).toBe("queued");
    expect(result.job_id).not.toBe(job);
  });

  it("encola de nuevo cuando el informe tiene 10 minutos o más", async () => {
    const hostname = newHostname();
    await seedDomain(hostname);
    const report = await seedReport(hostname, "complete", 11);
    await seedJob(hostname, "complete", { minutesAgo: 11, reportId: report });

    const result = await enqueue(hostname);

    expect(result.outcome).toBe("queued");
    expect(await jobCount(hostname)).toBe(2);
  });

  it("un fallo reciente sin informe no bloquea el reintento", async () => {
    const hostname = newHostname();
    await seedDomain(hostname);
    await seedJob(hostname, "failed", { minutesAgo: 1 });

    const result = await enqueue(hostname);

    expect(result.outcome).toBe("queued");
  });

  it("un trabajo activo tiene prioridad sobre el informe reciente", async () => {
    const hostname = newHostname();
    await seedDomain(hostname);
    const report = await seedReport(hostname, "complete", 3);
    await seedJob(hostname, "complete", { minutesAgo: 3, reportId: report });
    const active = await seedJob(hostname, "queued");

    expect(await enqueue(hostname)).toEqual({ outcome: "queued", job_id: active });
  });

  it("aplicar la migración 101 dos veces mantiene la función", async () => {
    const sql = readFileSync(MIGRATION_101, "utf8");
    try {
      await admin.query(sql);
      await admin.query(sql);
      const hostname = newHostname();
      await seedDomain(hostname);
      expect((await enqueue(hostname)).outcome).toBe("queued");
    } finally {
      await admin.query(readFileSync(MIGRATION_103, "utf8"));
    }
  });
});
