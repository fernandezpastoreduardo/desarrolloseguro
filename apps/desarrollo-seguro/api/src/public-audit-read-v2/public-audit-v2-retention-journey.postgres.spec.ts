import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Module, type INestApplication } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { NestFactory } from "@nestjs/core";
import { publicAuditReportSha256V1 } from "@desarrolloseguro/persistence/public-audit-report-hash";
import { runInactivePublicReportCleanup, runRetentionCycle } from "@desarrolloseguro/persistence/retention-scheduler";
import { publicAuditV2PersistenceFixture } from "@desarrolloseguro/persistence/public-audit-v2-persistence-fixture";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgresPublicAuditV2ReportReader } from "./public-audit-v2-postgres-reader.js";
import { PublicAuditV2ReadController } from "./public-audit-v2-read.controller.js";
import { PublicAuditV2ReadService } from "./public-audit-v2-read.service.js";

// Recorrido de R1: publicación → purgas del planificador → API HTTP. Spec: public-audit-report-retention-v1.md.
const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = ADMIN_DATABASE_URL && process.env.DS_TEST_POSTGRES_ISOLATED === "1" ? describe : describe.skip;
const PREFIX = "api/desarrollo-seguro/v1";
const FIXTURE_DAY = "2026-12-11";

describePostgres.sequential("public audit report link over its retention, PostgreSQL and HTTP", () => {
  let pool: Pool;
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    const url = new URL(ADMIN_DATABASE_URL!);
    url.pathname = "/development_security_test_runtime";
    pool = new Pool({ connectionString: url.toString(), max: 2 });
    const service = new PublicAuditV2ReadService(new PostgresPublicAuditV2ReportReader(pool));

    @Module({ controllers: [PublicAuditV2ReadController], providers: [{ provide: PublicAuditV2ReadService, useValue: service }] })
    class JourneyModule {}
    Reflect.defineMetadata(GUARDS_METADATA, [], PublicAuditV2ReadController);
    Reflect.defineMetadata("design:paramtypes", [PublicAuditV2ReadService], PublicAuditV2ReadController);
    app = await NestFactory.create(JourneyModule, { logger: ["error"] });
    app.setGlobalPrefix(PREFIX);
    await app.listen(0, "127.0.0.1");
    base = `${await app.getUrl()}/${PREFIX}/public-audit-v2`;
  });

  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  async function publish(daysAgo: number, hostname = `journey-${randomUUID().replaceAll("-", "")}.example.org`) {
    const reportId = randomUUID();
    const fixture = publicAuditV2PersistenceFixture({ reportId, runId: randomUUID(), hostname });
    const day = new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
    const aged = JSON.parse(JSON.stringify(fixture).replaceAll(FIXTURE_DAY, day)) as typeof fixture;
    await pool.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'public-audit-v1') ON CONFLICT (hostname) DO NOTHING`,
      [hostname],
    );
    await pool.query(
      `INSERT INTO public.ds_public_audit_reports
         (id, hostname, profile_version, status, completed_at, score_value, report_json, run_json, capture_facts_json)
       VALUES ($1, $2, 'public-audit-v1', 'complete', $3, 100, $4, $5, $6)`,
      [reportId, hostname, aged.report.completedAt, aged.report, aged.run, aged.captureFacts],
    );
    return { reportId, hostname, report: aged.report };
  }

  async function schedulerCycle(): Promise<void> {
    await runRetentionCycle(pool);
    await runInactivePublicReportCleanup(pool);
  }

  async function read(reportId: string) {
    const full = await fetch(`${base}/reports/${reportId}`);
    const summary = await fetch(`${base}/reports/${reportId}/summary`);
    return {
      full: full.status,
      fullBody: full.status === 200 ? await full.json() as unknown : null,
      summary: summary.status,
      summaryBody: summary.status === 200 ? await summary.json() as Record<string, unknown> : null,
    };
  }

  async function hold(reportId: string): Promise<void> {
    await pool.query(
      `INSERT INTO public.ds_public_audit_evidence_retention
         (run_id, evidence_ref, report_id, clase, published_at, hold_status, hold_placed_at)
       VALUES ($1, $2, $3, 'candidato_publicado', now() - interval '100 days', 'active', now())`,
      [randomUUID(), randomUUID(), reportId],
    );
  }

  async function stored(reportId: string): Promise<boolean> {
    const result = await pool.query("SELECT 1 FROM public.ds_public_audit_reports WHERE id = $1", [reportId]);
    return result.rows.length === 1;
  }

  async function filedApart(reportId: string): Promise<boolean> {
    const result = await pool.query("SELECT 1 FROM public.ds_public_audit_report_hold_files WHERE report_id = $1", [reportId]);
    return result.rows.length === 1;
  }

  it("serves the whole report at 89 days, even after both scheduler purges", async () => {
    // Se compara con lo que se sirve antes de las purgas (no con el registro crudo): la lectura V2 sirve su proyección.
    const { reportId } = await publish(89);
    const before = await read(reportId);
    expect(before.full).toBe(200);
    await schedulerCycle();
    const result = await read(reportId);
    expect([result.full, result.summary]).toEqual([200, 404]);
    expect(publicAuditReportSha256V1(result.fullBody)).toBe(publicAuditReportSha256V1(before.fullBody));
  });

  it("serves only the summary at 91 days, before and after the purge, with the same hash", async () => {
    const { reportId, hostname, report } = await publish(91);
    const before = await read(reportId);
    await schedulerCycle();
    const after = await read(reportId);
    expect(await stored(reportId)).toBe(false);
    expect(after).toEqual(before);
    expect([after.full, after.summary]).toEqual([404, 200]);
    expect(after.summaryBody).toEqual({
      contractVersion: "public-audit-report-summary-v1",
      reportId,
      hostname,
      status: "complete",
      completedAt: report.completedAt,
      summaryCode: report.summaryCode,
      score: 100,
      methodology: "previous",
      scoreNote: null,
      reportSha256: publicAuditReportSha256V1(report),
    });
  });

  it("finds nothing after twelve months", async () => {
    const { reportId } = await publish(400);
    await schedulerCycle();
    expect(await read(reportId)).toMatchObject({ full: 404, summary: 404 });
  });

  it("files a held report apart while the public only sees the summary", async () => {
    const { reportId } = await publish(91);
    await hold(reportId);
    await schedulerCycle();
    expect([await stored(reportId), await filedApart(reportId)]).toEqual([false, true]);
    expect(await read(reportId)).toMatchObject({ full: 404, summary: 200 });
  });

  it("does not publish a held report after twelve months", async () => {
    const { reportId } = await publish(400);
    await hold(reportId);
    await schedulerCycle();
    expect([await stored(reportId), await filedApart(reportId)]).toEqual([false, true]);
    expect(await read(reportId)).toMatchObject({ full: 404, summary: 404 });
  });

  it("finds nothing once an older report past 90 days is substituted", async () => {
    const older = await publish(91);
    await schedulerCycle();
    expect((await read(older.reportId)).summary).toBe(200);
    await publish(1, older.hostname);
    expect(await read(older.reportId)).toMatchObject({ full: 404, summary: 404 });
    await schedulerCycle();
    expect(await read(older.reportId)).toMatchObject({ full: 404, summary: 404 });
  });
});
