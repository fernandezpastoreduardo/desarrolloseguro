import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { publicAuditPublishedReportFixture } from "./public-audit-published-report-fixture.js";
import { PostgresPublicAuditReportStore } from "./public-audit-report-store.js";
import { runDevelopmentSecurityMigrations } from "./run-migrations.js";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const OPT_IN = process.env[POSTGRES_TEST_OPT_IN];
const describePostgres = isSafePostgresTestTarget(DATABASE_URL, OPT_IN) ? describe : describe.skip;

describePostgres.sequential("public audit report persistence PostgreSQL", () => {
  let pool: Pool | undefined;
  let store: PostgresPublicAuditReportStore;
  const hostname = `audit-${randomUUID().replaceAll("-", "")}.example.org`;
  const historyHost = `history-${randomUUID().replaceAll("-", "")}.example.org`;
  const retentionHost = `retention-${randomUUID().replaceAll("-", "")}.example.org`;
  const certifiedHost = `certified-${randomUUID().replaceAll("-", "")}.example.org`;
  const monitoredHost = `monitored-${randomUUID().replaceAll("-", "")}.example.org`;
  const optedOutHost = `excluded-${randomUUID().replaceAll("-", "")}.example.org`;
  const nonexistentHost = `missing-${randomUUID().replaceAll("-", "")}.example.org`;
  const roundTripId = randomUUID();
  const monitoredReportId = randomUUID();
  const monitoredLegacyJobId = randomUUID();
  const optedOutReportId = randomUUID();
  const missingReportId = randomUUID();
  const historyIds = Array.from({ length: 13 }, () => randomUUID());
  const retentionIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const certifiedLegacyRunId = randomUUID();
  const certifiedLegacyJobId = randomUUID();
  const certifiedPublicReportId = randomUUID();

  beforeAll(async () => {
    if (!DATABASE_URL) return;
    pool = new Pool({ connectionString: DATABASE_URL, max: 1 });
    await runDevelopmentSecurityMigrations(pool);
    await pool.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
      [hostname],
    );
    await pool.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1'), ($2, 'on_demand', 'public-audit-v1')",
      [historyHost, retentionHost],
    );
    await pool.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
      [certifiedHost],
    );
    await pool.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'monitored', 'domain-v5'), ($2, 'on_demand', 'public-audit-v1')",
      [monitoredHost, optedOutHost],
    );
    await pool.query(
      "UPDATE public.ds_domains SET opted_out_at = now() WHERE hostname = $1",
      [optedOutHost],
    );
    store = new PostgresPublicAuditReportStore(pool);
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query("DELETE FROM public.ds_public_audit_reports WHERE hostname = ANY($1::text[])", [[hostname, historyHost, retentionHost, certifiedHost, monitoredHost, optedOutHost]]);
    await pool.query("DELETE FROM public.ds_beta_certifications WHERE hostname = $1", [certifiedHost]);
    await pool.query("DELETE FROM public.ds_scan_jobs WHERE id = $1", [monitoredLegacyJobId]);
    await pool.query("DELETE FROM public.ds_scan_runs WHERE id = $1", [certifiedLegacyRunId]);
    await pool.query("DELETE FROM public.ds_scan_jobs WHERE id = $1", [certifiedLegacyJobId]);
    await pool.query("DELETE FROM public.ds_domains WHERE hostname = ANY($1::text[])", [[hostname, historyHost, retentionHost, certifiedHost, monitoredHost, optedOutHost]]);
    await pool.end();
  });

  it("round-trips an immutable report and idempotently accepts only identical UUID content", async () => {
    if (!pool) return;
    const report = publicAuditPublishedReportFixture({ reportId: roundTripId, hostname });
    await expect(store.write(report)).resolves.toBe(roundTripId);
    await expect(store.write(report)).resolves.toBe(roundTripId);
    await expect(Promise.all([store.write(report), store.write(report)])).resolves.toEqual([roundTripId, roundTripId]);
    await expect(store.readById(roundTripId)).resolves.toMatchObject(report);
    await expect(store.write({ ...report, runId: randomUUID() })).rejects.toThrow("public_audit_report_id_conflict");
    await expect(pool.query("UPDATE public.ds_public_audit_reports SET status = 'failed' WHERE id = $1", [roundTripId])).rejects.toThrow();
  });

  it("rejects malformed indexed fields at the SQL boundary", async () => {
    if (!pool) return;
    const report = publicAuditPublishedReportFixture({ reportId: randomUUID(), hostname });
    await expect(pool.query(
      "SELECT public.ds_store_public_audit_report($1::jsonb)",
      [JSON.stringify({ ...report, profileVersion: null })],
    )).rejects.toThrow("public_audit_report_invalid");
    await expect(pool.query(
      "SELECT * FROM public.ds_read_public_audit_history($1, $2)",
      ["singlelabel", 12],
    )).rejects.toThrow("invalid_public_audit_hostname");
  });

  it("publishes for monitored domains without changing metadata or legacy jobs and rejects missing or excluded domains", async () => {
    if (!pool) return;
    const metadataBefore = await pool.query(
      "SELECT hostname, enrollment, profile_version, opted_out_at FROM public.ds_domains WHERE hostname = $1",
      [monitoredHost],
    );
    await pool.query(
      `INSERT INTO public.ds_scan_jobs(id, hostname, profile_version, trigger, state, queued_at, finished_at)
       VALUES ($1, $2, 'domain-v5', 'requested', 'completed', now(), now())`,
      [monitoredLegacyJobId, monitoredHost],
    );
    const legacyBefore = await pool.query(
      "SELECT id, hostname, profile_version, trigger, state, queued_at, finished_at FROM public.ds_scan_jobs WHERE id = $1",
      [monitoredLegacyJobId],
    );

    const monitoredReport = publicAuditPublishedReportFixture({ reportId: monitoredReportId, hostname: monitoredHost });
    await expect(store.write(monitoredReport)).resolves.toBe(monitoredReportId);
    await expect(store.readById(monitoredReportId)).resolves.toMatchObject(monitoredReport);
    await expect(store.readHistory(monitoredHost)).resolves.toEqual([monitoredReport]);

    await expect(store.write(publicAuditPublishedReportFixture({
      reportId: optedOutReportId, hostname: optedOutHost,
    }))).rejects.toThrow("public_audit_domain_unavailable");
    await expect(store.write(publicAuditPublishedReportFixture({
      reportId: missingReportId, hostname: nonexistentHost,
    }))).rejects.toThrow("public_audit_domain_unavailable");

    const metadataAfter = await pool.query(
      "SELECT hostname, enrollment, profile_version, opted_out_at FROM public.ds_domains WHERE hostname = $1",
      [monitoredHost],
    );
    const legacyAfter = await pool.query(
      "SELECT id, hostname, profile_version, trigger, state, queued_at, finished_at FROM public.ds_scan_jobs WHERE id = $1",
      [monitoredLegacyJobId],
    );
    expect(metadataAfter.rows).toEqual(metadataBefore.rows);
    expect(legacyAfter.rows).toEqual(legacyBefore.rows);
  });

  it("returns exact-host history newest first, capped at twelve, and hides opted-out domains", async () => {
    if (!pool) return;
    for (const [index, id] of historyIds.entries()) {
      const completedAt = new Date(Date.now() - index * 1000).toISOString();
      await store.write(publicAuditPublishedReportFixture({ reportId: id!, hostname: historyHost, completedAt }));
    }
    const history = await store.readHistory(historyHost, 12);
    expect(history.map((report) => report.reportId)).toEqual(historyIds.slice(0, 12));
    await pool.query("UPDATE public.ds_domains SET opted_out_at = now() WHERE hostname = $1", [historyHost]);
    await expect(store.readById(historyIds[0]!)).resolves.toBeNull();
    await expect(store.readHistory(historyHost)).resolves.toEqual([]);
  });

  it("applies 30-day and 90-day retention only to eligible new reports", async () => {
    if (!pool) return;
    const old30 = new Date(Date.now() - 31 * 86400000).toISOString();
    const old90 = new Date(Date.now() - 91 * 86400000).toISOString();
    const recent = new Date(Date.now() - 10 * 86400000).toISOString();
    const certifiedAt = new Date(Date.now() - 31 * 86400000);
    const certifiedAtIso = certifiedAt.toISOString();
    await pool.query("BEGIN");
    try {
      // This seed bypasses unrelated report-ingestion triggers; it tests purge isolation.
      await pool.query("SET LOCAL session_replication_role = replica");
      await pool.query(
        `INSERT INTO public.ds_scan_jobs(id, hostname, profile_version, trigger, state, queued_at, finished_at)
         VALUES ($1, $2, 'domain-v3', 'requested', 'completed', $3, $3)`,
        [certifiedLegacyJobId, certifiedHost, certifiedAtIso],
      );
      await pool.query(
        `INSERT INTO public.ds_scan_runs(
           id, job_id, hostname, profile_version, scanner_version, vantage, trigger,
           started_at, completed_at, expires_at, verdict, scope_json
         ) VALUES ($1, $2, $3, 'domain-v3', 'test', 'same_vps', 'requested',
           $4, $4, $4::timestamptz + interval '60 minutes', 'pass', '["/"]'::jsonb)`,
        [certifiedLegacyRunId, certifiedLegacyJobId, certifiedHost, certifiedAtIso],
      );
      await pool.query("SET LOCAL session_replication_role = origin");
      await pool.query(
        `INSERT INTO public.ds_beta_certifications(
           hostname, policy_version, state, latest_report_id, certified_report_id,
           latest_assessment_status, latest_assessment, state_reason, last_checked_at, activated_at
         ) VALUES ($1, 'beta-0.1', 'active', $2, $2, 'eligible', '{}'::jsonb,
           'test_certified', $3, $3)`,
        [certifiedHost, certifiedLegacyRunId, certifiedAtIso],
      );
      await pool.query("COMMIT");
    } catch (error) {
      await pool.query("ROLLBACK");
      throw error;
    }
    await store.write(publicAuditPublishedReportFixture({
      reportId: certifiedPublicReportId, hostname: certifiedHost, completedAt: certifiedAtIso,
    }));
    await store.write(publicAuditPublishedReportFixture({ reportId: retentionIds[0]!, hostname: retentionHost, completedAt: old30 }));
    await store.write(publicAuditPublishedReportFixture({ reportId: retentionIds[1]!, hostname: retentionHost, completedAt: old90 }));
    await store.write(publicAuditPublishedReportFixture({ reportId: retentionIds[2]!, hostname: retentionHost, completedAt: recent }));
    await pool.query("SELECT public.ds_purge_inactive_public_reports(now() - interval '30 days')");
    const certifiedRunAfter30 = await pool.query("SELECT id FROM public.ds_scan_runs WHERE id = $1", [certifiedLegacyRunId]);
    expect(certifiedRunAfter30.rows).toHaveLength(1);
    const certificationAfter30 = await pool.query(
      "SELECT state, certified_report_id FROM public.ds_beta_certifications WHERE hostname = $1",
      [certifiedHost],
    );
    expect(certificationAfter30.rows[0]).toEqual({ state: "active", certified_report_id: certifiedLegacyRunId });
    const certifiedPublicAfter30 = await pool.query(
      "SELECT id FROM public.ds_public_audit_reports WHERE id = $1",
      [certifiedPublicReportId],
    );
    expect(certifiedPublicAfter30.rows).toHaveLength(1);
    const after30 = await pool.query("SELECT id FROM public.ds_public_audit_reports WHERE hostname = $1 ORDER BY id", [retentionHost]);
    expect(after30.rows.map((row) => row.id)).toEqual([retentionIds[2]]);
    await store.write(publicAuditPublishedReportFixture({ reportId: retentionIds[3]!, hostname: retentionHost, completedAt: old90 }));
    await store.write(publicAuditPublishedReportFixture({
      reportId: randomUUID(), hostname: certifiedHost, completedAt: old90,
    }));
    await pool.query("SELECT public.ds_purge_expired_reports(now() - interval '90 days')");
    const certifiedRunAfter90 = await pool.query("SELECT id FROM public.ds_scan_runs WHERE id = $1", [certifiedLegacyRunId]);
    expect(certifiedRunAfter90.rows).toHaveLength(1);
    const certificationAfter90 = await pool.query(
      "SELECT state, certified_report_id FROM public.ds_beta_certifications WHERE hostname = $1",
      [certifiedHost],
    );
    expect(certificationAfter90.rows[0]).toEqual({ state: "active", certified_report_id: certifiedLegacyRunId });
    const certifiedPublicAfter90 = await pool.query(
      "SELECT id FROM public.ds_public_audit_reports WHERE id = $1",
      [certifiedPublicReportId],
    );
    expect(certifiedPublicAfter90.rows).toHaveLength(1);
    const after90 = await pool.query("SELECT id FROM public.ds_public_audit_reports WHERE hostname = $1", [retentionHost]);
    expect(after90.rows.map((row) => row.id)).toEqual([retentionIds[2]]);
  });
});
