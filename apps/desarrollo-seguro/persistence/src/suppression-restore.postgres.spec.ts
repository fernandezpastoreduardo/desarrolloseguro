import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";
import { runDevelopmentSecurityMigrations } from "./run-migrations.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const SUPPRESSIONS_LIB = fileURLToPath(new URL("../../../../scripts/ops/lib-suppressions.sh", import.meta.url));

function runtimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  return url.toString();
}

/** El SQL que db-backup-restore.sh reaplica por cada entrada del registro. */
function suppressionSql(type: string, id: string, at = ""): string {
  return execFileSync("bash", ["-c", '. "$1"; ops_suppression_sql "$2" "$3" "$4"', "suppression", SUPPRESSIONS_LIB, type, id, at], {
    encoding: "utf8",
  });
}

// Spec: agentic-guidelines/desarrollo-seguro/ops-backup-cifrado.md (6, supresiones tras restaurar).
// Como en producción: aplica un superusuario que no es el dueño de las tablas, en una sola transacción.
describePostgres.sequential("suppressions reapplied after a restore PostgreSQL (migraciones 106-110)", () => {
  let admin: Pool;

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
  });

  afterAll(async () => {
    await admin.end();
  });

  /** Todo ocurre en una transacción que se deshace: no quedan filas inmutables en la base compartida. */
  async function rolledBack(work: (client: PoolClient) => Promise<void>): Promise<void> {
    const client = await admin.connect();
    try {
      await client.query("BEGIN");
      await work(client);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  }

  /** Sello emitido hace `daysAgo` días; su informe de emisión es una ejecución de dominio. */
  async function seedBadge(client: PoolClient, tokenHash: string, hostname: string, daysAgo: number): Promise<void> {
    const runId = randomUUID();
    await client.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'domain-v4') ON CONFLICT (hostname) DO NOTHING`,
      [hostname],
    );
    await client.query("SET LOCAL session_replication_role = replica");
    await client.query(
      `INSERT INTO public.ds_scan_runs(id, job_id, hostname, profile_version, scanner_version, vantage, trigger,
         started_at, completed_at, expires_at, verdict, scope_json)
       VALUES ($1, $1, $2, 'domain-v4', 'test', 'same_vps', 'requested', now(), now(), now() + interval '60 minutes', 'pass', '{}')`,
      [runId, hostname],
    );
    await client.query("SET LOCAL session_replication_role = origin");
    await client.query(
      `INSERT INTO public.ds_report_badges(token_hash, hostname, report_id, issued_at, expires_at)
       VALUES ($1, $2, $3, now() - make_interval(days => $4), now() - make_interval(days => $4) + interval '20 days')`,
      [tokenHash, hostname, runId, daysAgo],
    );
  }

  async function seedReport(client: PoolClient, completedDaysAgo: number): Promise<string> {
    const id = randomUUID();
    const hostname = `suppression-${id.replaceAll("-", "")}.example.org`;
    await client.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'public-audit-v1')`,
      [hostname],
    );
    await client.query(
      `INSERT INTO public.ds_public_audit_reports(id, hostname, status, completed_at, report_json, run_json, capture_facts_json)
       VALUES ($1::uuid, $2, 'complete', now() - make_interval(days => $3),
         jsonb_build_object(
           'runId', md5($1::uuid::text)::uuid::text, 'policyVersion', 'public-audit-published-report-v2',
           'summaryCode', 'audit_complete', 'coverage', jsonb_build_object('essentialObservationStatus', 'complete'),
           'findings', '[]'::jsonb, 'evidence', '[]'::jsonb, 'score', jsonb_build_object('state', 'scored', 'value', null),
           'reportId', $1::uuid::text, 'hostname', $2::text, 'profileVersion', 'public-audit-v1', 'status', 'complete',
           'completedAt', to_jsonb(now() - make_interval(days => $3))),
         jsonb_build_object('policyVersion', 'public-audit-run-v2', 'runId', md5($1::uuid::text)::uuid::text, 'hostname', $2::text),
         jsonb_build_object('contractVersion', 2, 'runId', md5($1::uuid::text)::uuid::text, 'requestedHostname', $2::text))`,
      [id, hostname, completedDaysAgo],
    );
    return id;
  }

  async function count(client: PoolClient, table: string, column: string, value: string): Promise<number> {
    const result = await client.query<{ count: number }>(
      `SELECT count(*)::integer AS count FROM ${table} WHERE ${column} = $1`,
      [value],
    );
    return result.rows[0]!.count;
  }

  async function publicSummaries(client: PoolClient, id: string): Promise<number> {
    const result = await client.query("SELECT 1 FROM public.ds_read_public_audit_report_summary($1::uuid)", [id]);
    return result.rows.length;
  }

  it("does not let a suppressed report come back as its stored summary", async () => {
    await rolledBack(async (client) => {
      const suppressed = await seedReport(client, 100);
      const kept = await seedReport(client, 100);
      await client.query("SELECT public.ds_purge_expired_reports(now() - interval '91 days')");
      expect(await publicSummaries(client, suppressed)).toBe(1);

      await client.query(suppressionSql("public_report_deleted", suppressed));
      await client.query(suppressionSql("public_report_deleted", suppressed));

      expect(await publicSummaries(client, suppressed)).toBe(0);
      expect(await count(client, "public.ds_public_audit_report_summaries", "report_id", suppressed)).toBe(0);
      expect(await publicSummaries(client, kept)).toBe(1);
      const role = await client.query<{ same: boolean }>("SELECT current_user = session_user AS same");
      expect(role.rows[0]!.same).toBe(true);
    });
  });

  it("revokes again the seals revoked after the copy, by seal and by domain, and leaves later seals valid", async () => {
    await rolledBack(async (client) => {
      const hostname = `suppression-seal-${randomUUID().replaceAll("-", "")}.example.org`;
      const single = createHash("sha256").update(randomUUID()).digest("hex");
      const before = createHash("sha256").update(randomUUID()).digest("hex");
      const after = createHash("sha256").update(randomUUID()).digest("hex");
      const other = createHash("sha256").update(randomUUID()).digest("hex");
      for (const [tokenHash, host, daysAgo] of [[single, `other-${hostname}`, 5], [before, hostname, 10], [after, hostname, 1], [other, `other-${hostname}`, 5]] as const) {
        await seedBadge(client, tokenHash, host, daysAgo);
      }
      const at = new Date(Date.now() - 3 * 86_400_000).toISOString().replace(/\.\d{3}Z$/u, "Z");
      const registry = suppressionSql("badge_revoked", single, at) + suppressionSql("domain_badges_revoked", hostname, at);

      await client.query(registry);
      await client.query(registry);

      const revoked = await client.query<{ token_hash: string }>(
        "SELECT token_hash FROM public.ds_report_badges WHERE token_hash = ANY($1) AND revoked_at IS NOT NULL",
        [[single, before, after, other]],
      );
      expect(revoked.rows.map((row) => row.token_hash).sort()).toEqual([single, before].sort());
    });
  });

  it("removes a report that still has its detail, also when the evidence registry names it", async () => {
    await rolledBack(async (client) => {
      const id = await seedReport(client, 100);
      await client.query(
        `INSERT INTO public.ds_public_audit_evidence_retention_events(run_id, evidence_ref, report_id, event_type)
         VALUES ($1, $2, $3, 'published')`,
        [randomUUID(), randomUUID(), id],
      );

      await client.query(suppressionSql("public_report_deleted", id));

      expect(await count(client, "public.ds_public_audit_reports", "id", id)).toBe(0);
      expect(await publicSummaries(client, id)).toBe(0);
    });
  });

  it("removes a suppressed scan run with its checks and metrics despite the immutability triggers", async () => {
    await rolledBack(async (client) => {
      const hostname = `suppression-scan-${randomUUID().replaceAll("-", "")}.example.org`;
      const jobId = randomUUID();
      const runId = randomUUID();
      // Filas sembradas sin los guardas de contenido; el borrado se hace con todos los disparadores activos.
      await client.query("SET LOCAL session_replication_role = replica");
      await client.query(
        "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'domain-v1')",
        [hostname],
      );
      await client.query(
        `INSERT INTO public.ds_scan_jobs(id, hostname, profile_version, trigger, state)
         VALUES ($1, $2, 'domain-v1', 'requested', 'completed')`,
        [jobId, hostname],
      );
      await client.query(
        `INSERT INTO public.ds_scan_runs(id, job_id, hostname, profile_version, scanner_version, vantage, trigger,
           started_at, completed_at, expires_at, verdict, scope_json)
         VALUES ($1, $2, $3, 'domain-v1', 'test', 'same_vps', 'requested', now(), now(), now() + interval '60 minutes',
           'pass', '{}')`,
        [runId, jobId, hostname],
      );
      await client.query(
        `INSERT INTO public.ds_check_results(run_id, control_id, status, required, severity, observed_at, target_path,
           method, summary, limitation)
         VALUES ($1, 'control', 'pass', true, 'low', now(), '/', 'GET', 'resumen', 'limite')`,
        [runId],
      );
      await client.query(
        "INSERT INTO public.ds_scan_metrics(run_id, requests_count, bytes_count, duration_ms, pages_count) VALUES ($1, 1, 1, 1, 1)",
        [runId],
      );
      await client.query("SET LOCAL session_replication_role = origin");

      await client.query(suppressionSql("scan_run_deleted", runId));
      await client.query(suppressionSql("scan_run_deleted", runId));

      expect(await count(client, "public.ds_scan_runs", "id", runId)).toBe(0);
      expect(await count(client, "public.ds_check_results", "run_id", runId)).toBe(0);
      expect(await count(client, "public.ds_scan_metrics", "run_id", runId)).toBe(0);
    });
  });

  it("applies a whole registry, every entry type, in one transaction over the real migrations", async () => {
    await rolledBack(async (client) => {
      const summarised = await seedReport(client, 100);
      const detailed = await seedReport(client, 10);
      const optedOut = await seedReport(client, 100);
      await client.query("SELECT public.ds_purge_expired_reports(now() - interval '91 days')");
      const hostname = (await client.query<{ hostname: string }>(
        "SELECT hostname FROM public.ds_public_audit_report_summaries WHERE report_id = $1",
        [optedOut],
      )).rows[0]!.hostname;
      const runId = randomUUID();
      const jobId = randomUUID();
      const scanHost = `suppression-all-${runId.replaceAll("-", "")}.example.org`;
      await client.query("SET LOCAL session_replication_role = replica");
      await client.query(
        "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'domain-v1')",
        [scanHost],
      );
      await client.query(
        `INSERT INTO public.ds_scan_runs(id, job_id, hostname, profile_version, scanner_version, vantage, trigger,
           started_at, completed_at, expires_at, verdict, scope_json)
         VALUES ($1, $2, $3, 'domain-v1', 'test', 'same_vps', 'requested', now(), now(), now() + interval '60 minutes',
           'pass', '{}')`,
        [runId, jobId, scanHost],
      );
      await client.query("SET LOCAL session_replication_role = origin");
      const evidence = randomUUID();
      await client.query(
        `INSERT INTO public.ds_public_audit_evidence_retention(run_id, evidence_ref, report_id, clase, published_at)
         VALUES ($1, $1, $2, 'candidato_publicado', now() - interval '10 days')`,
        [evidence, detailed],
      );
      const registry = [
        suppressionSql("evidence_withdrawn", `${evidence}:${evidence}`),
        suppressionSql("scan_run_deleted", runId),
        suppressionSql("public_report_deleted", summarised),
        suppressionSql("public_report_deleted", detailed),
        suppressionSql("domain_opted_out", hostname),
      ].join("\n");

      await client.query(registry);
      await client.query(registry);

      expect(await count(client, "public.ds_scan_runs", "id", runId)).toBe(0);
      expect(await count(client, "public.ds_public_audit_reports", "id", detailed)).toBe(0);
      expect(await count(client, "public.ds_public_audit_report_summaries", "report_id", summarised)).toBe(0);
      expect(await publicSummaries(client, optedOut)).toBe(0);
      const events = await client.query(
        "SELECT event_type FROM public.ds_public_audit_evidence_retention_events WHERE run_id = $1",
        [evidence],
      );
      expect(events.rows).toEqual([{ event_type: "withdrawn" }]);
    });
  });

  it("applies to a copy older than migration 107, which has no summaries table", async () => {
    await rolledBack(async (client) => {
      const id = await seedReport(client, 10);
      await client.query("DROP TABLE public.ds_public_audit_report_summaries CASCADE");

      await client.query(suppressionSql("public_report_deleted", id));

      expect(await count(client, "public.ds_public_audit_reports", "id", id)).toBe(0);
    });
  });
});

// Dictamen 53, punto 3: como máximo cinco años desde que el informe deja de estar expuesto.
describePostgres.sequential("internal summary retention PostgreSQL", () => {
  let admin: Pool;

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
  });

  afterAll(async () => {
    await admin.end();
  });

  it("counts five years from the end of exposure: 12 months, supersession at 90 days or opt-out", async () => {
    const client = await admin.connect();
    try {
      await client.query("BEGIN");
      const summary = async (hostname: string, age: string, optedOut: string | null = null): Promise<string> => {
        const id = randomUUID();
        await client.query(
          `INSERT INTO public.ds_domains(hostname, enrollment, profile_version, opted_out_at)
           VALUES ($1, 'on_demand', 'public-audit-v1', now() - $2::interval) ON CONFLICT (hostname) DO NOTHING`,
          [hostname, optedOut],
        );
        await client.query(
          `INSERT INTO public.ds_public_audit_report_summaries
             (report_id, hostname, profile_version, status, completed_at, summary_code, score_value, methodology,
              score_note, report_sha256)
           VALUES ($1, $2, 'public-audit-v1', 'complete', now() - $3::interval, 'audit_complete', NULL, 'current', NULL, $4)`,
          [id, hostname, age, "a".repeat(64)],
        );
        return id;
      };
      const suffix = `${randomUUID().replaceAll("-", "")}.example.org`;
      const exposedTwelveMonths = await summary(`a-${suffix}`, "5 years 100 days");
      const superseded = await summary(`b-${suffix}`, "5 years 100 days");
      const newer = await summary(`b-${suffix}`, "200 days");
      const optedOut = await summary(`c-${suffix}`, "5 years 100 days", "5 years 1 day");
      const expired = await summary(`d-${suffix}`, "6 years 1 day");

      await client.query("SELECT public.ds_purge_expired_reports(now() - interval '91 days')");

      const left = await client.query<{ id: string }>(
        `SELECT report_id AS id FROM public.ds_public_audit_report_summaries WHERE report_id = ANY($1::uuid[])`,
        [[exposedTwelveMonths, superseded, newer, optedOut, expired]],
      );
      expect(left.rows.map((row) => row.id).sort()).toEqual([exposedTwelveMonths, newer].sort());
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});

type SummaryNote = { score: number | null; methodology: string; note: string | null; rubric: string };
const V4 = "public-audit-rubric-v4";
const HTTP_FINDING = {
  findings: [{ findingCode: "https_redirect_missing", status: "accredited", severity: "grave" }],
  evidence: [{ type: "transport_http_homepage", statusCode: 200 }],
};
const INCOMPLETE = { coverage: { essentialObservationStatus: "incomplete" } };

describePostgres.sequential("report summary keeps the published score PostgreSQL", () => {
  let admin: Pool;

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
  });

  afterAll(async () => {
    await admin.end();
  });

  it.each<[string, Record<string, unknown>, SummaryNote]>([
    ["the single V4 score, provisional with an incomplete observation and no HTTP notice",
      { ...INCOMPLETE, ...HTTP_FINDING, rubricVersion: V4, score: { state: "scored", value: 61, provisional: true } },
      { score: 61, methodology: "current", note: "provisional", rubric: V4 }],
    ["a final single V4 score",
      { rubricVersion: V4, score: { state: "scored", value: 90, provisional: false } },
      { score: 90, methodology: "current", note: null, rubric: V4 }],
    ["a single V4 score without figure",
      { rubricVersion: V4, score: { state: "not_evaluable", value: null, provisional: false } },
      { score: null, methodology: "current", note: null, rubric: V4 }],
    ["a scoreV4 block over the older figures",
      { rubricVersion: "public-audit-rubric-v3", score: { state: "scored", value: 10 }, scoreV3: { score: 20 },
        scoreV4: { rubricVersion: V4, score: 55, provisional: true } },
      { score: 55, methodology: "current", note: "provisional", rubric: V4 }],
    ["a scoreV3 block",
      { rubricVersion: "public-audit-rubric-v2", score: { state: "scored", value: 10 }, scoreV3: { score: 70, provisional: false } },
      { score: 70, methodology: "current", note: null, rubric: "public-audit-rubric-v2" }],
    ["an older report under the HTTP notice",
      { ...INCOMPLETE, ...HTTP_FINDING, rubricVersion: "public-audit-rubric-v2", score: { state: "scored", value: 40 } },
      { score: null, methodology: "previous", note: "provisional_http", rubric: "public-audit-rubric-v2" }],
  ])("summarises %s", async (_case, report, expected) => {
    const client = await admin.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL session_replication_role = replica");
      const id = randomUUID();
      const hostname = `summary-${id.replaceAll("-", "")}.example.org`;
      await client.query(
        "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
        [hostname],
      );
      await client.query(
        `INSERT INTO public.ds_public_audit_reports(id, hostname, status, completed_at, report_json, run_json, capture_facts_json)
         VALUES ($1::uuid, $2, 'complete', now() - interval '100 days',
           jsonb_build_object(
             'runId', md5($1::uuid::text)::uuid::text, 'policyVersion', 'public-audit-published-report-v2',
             'summaryCode', 'audit_complete', 'reportId', $1::uuid::text, 'hostname', $2::text,
             'profileVersion', 'public-audit-v1', 'status', 'complete',
             'completedAt', to_jsonb(now() - interval '100 days')) || $3::jsonb,
           jsonb_build_object('policyVersion', 'public-audit-run-v2', 'runId', md5($1::uuid::text)::uuid::text, 'hostname', $2::text),
           jsonb_build_object('contractVersion', 2, 'runId', md5($1::uuid::text)::uuid::text, 'requestedHostname', $2::text))`,
        [id, hostname, JSON.stringify({ coverage: { essentialObservationStatus: "complete" }, ...report })],
      );
      await client.query("SET LOCAL session_replication_role = origin");
      await client.query("SELECT public.ds_purge_expired_reports(now() - interval '91 days')");

      const summary = await client.query(
        `SELECT score_value AS score, methodology, score_note AS note, to_jsonb(summaries)->>'rubric_version' AS rubric
         FROM public.ds_public_audit_report_summaries AS summaries WHERE report_id = $1`,
        [id],
      );
      expect(summary.rows).toEqual([expected]);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});

const OLD_DATABASE = "development_security_test_suppression_old";
const AFTER_105 = [
  "106_public_audit_report_retention",
  "107_public_audit_report_retention_hold",
  "108_public_audit_failure_stage",
  "109_public_audit_report_rectification",
  "110_public_audit_summary_coverage",
  "115_public_audit_inactivity_keeps_reports",
  "113_report_badge_without_expiry",
  "114_retention_custody_and_metrics",
];

// Una copia hecha antes de la 106: las claves ajenas de 086 y 095 hacia el informe no tienen ON DELETE.
describePostgres.sequential("suppressions on a copy older than migration 106", () => {
  let admin: Pool;
  let old: Pool;
  let migrator: Pool;

  beforeAll(async () => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
    await admin.query(`DROP DATABASE IF EXISTS ${OLD_DATABASE}`);
    await admin.query(`CREATE DATABASE ${OLD_DATABASE} OWNER ds_migrator`);
    const url = new URL(runtimeUrl());
    url.pathname = `/${OLD_DATABASE}`;
    old = new Pool({ connectionString: url.toString(), max: 1 });
    migrator = new Pool({ connectionString: url.toString(), max: 1, options: "-c role=ds_migrator" });
    await migrator.query(
      "CREATE TABLE ds_schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    await migrator.query("INSERT INTO ds_schema_migrations(version) SELECT unnest($1::text[])", [AFTER_105]);
    await runDevelopmentSecurityMigrations(migrator);
  }, 120_000);

  afterAll(async () => {
    await Promise.all([old?.end(), migrator?.end()]);
    await admin.query(`DROP DATABASE IF EXISTS ${OLD_DATABASE}`);
    await admin.end();
  });

  it("removes the report named by a job and by custody events, keeps the events and can still be upgraded", async () => {
    const id = randomUUID();
    const hostname = "suppression-old.example.org";
    const runId = randomUUID();
    await old.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
      [hostname],
    );
    await old.query(
      `INSERT INTO public.ds_public_audit_reports(id, hostname, status, completed_at, report_json, run_json, capture_facts_json)
       VALUES ($1::uuid, $2, 'complete', now() - interval '10 days',
         jsonb_build_object('runId', md5($1::uuid::text)::uuid::text, 'policyVersion', 'public-audit-published-report-v2',
           'reportId', $1::uuid::text, 'hostname', $2::text, 'profileVersion', 'public-audit-v1', 'status', 'complete',
           'completedAt', to_jsonb(now() - interval '10 days'), 'score', jsonb_build_object('value', null)),
         jsonb_build_object('policyVersion', 'public-audit-run-v2', 'runId', md5($1::uuid::text)::uuid::text, 'hostname', $2::text),
         jsonb_build_object('contractVersion', 2, 'runId', md5($1::uuid::text)::uuid::text, 'requestedHostname', $2::text))`,
      [id, hostname],
    );
    await old.query(
      `INSERT INTO public.ds_public_audit_jobs(hostname, target_url, state, finished_at, run_id, report_id)
       VALUES ($1, $2, 'complete', now(), $3, $4)`,
      [hostname, `https://${hostname}/privacy`, runId, id],
    );
    await old.query(
      `INSERT INTO public.ds_public_audit_evidence_retention(run_id, evidence_ref, report_id, clase, published_at)
       VALUES ($1, $1, $2, 'candidato_publicado', now() - interval '10 days')`,
      [runId, id],
    );
    await old.query(
      `INSERT INTO public.ds_public_audit_evidence_retention_events(run_id, evidence_ref, report_id, event_type)
       VALUES ($1, $1, $2, 'published')`,
      [runId, id],
    );

    await old.query(
      `BEGIN; ${suppressionSql("evidence_withdrawn", `${runId}:${runId}`)}
       ${suppressionSql("public_report_deleted", id)} COMMIT;`,
    );

    const state = async () => (await old.query(
      `SELECT (SELECT count(*)::integer FROM public.ds_public_audit_reports) AS reports,
         (SELECT count(*)::integer FROM public.ds_public_audit_jobs WHERE report_id IS NULL) AS unlinked_jobs,
         (SELECT string_agg(event_type, ',' ORDER BY id) FROM public.ds_public_audit_evidence_retention_events
           WHERE report_id = $1) AS events`,
      [id],
    )).rows[0];
    expect(await state()).toEqual({ reports: 0, unlinked_jobs: 1, events: "published,withdrawn" });

    await migrator.query("DELETE FROM ds_schema_migrations WHERE version = ANY($1)", [AFTER_105]);
    await runDevelopmentSecurityMigrations(migrator);
    expect(await state()).toEqual({ reports: 0, unlinked_jobs: 1, events: "published,withdrawn" });
  }, 120_000);
});
