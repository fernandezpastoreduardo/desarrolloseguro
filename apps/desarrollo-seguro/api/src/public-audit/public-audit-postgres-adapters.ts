import { BadRequestException } from "@nestjs/common";
import { parseScanTargetUrl } from "@desarrolloseguro/core";
import { PostgresPublicAuditJobStore } from "@desarrolloseguro/persistence/public-audit-jobs";
import { PostgresPublicAuditReportStore } from "@desarrolloseguro/persistence/public-audit-reports";
import type { Pool } from "pg";
import type {
  PublicAuditJobReader,
  PublicAuditReportReader,
  PublicAuditRequestQueue,
  PublicAuditTargetValidator,
} from "./public-audit.service.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export class PostgresPublicAuditRequestQueueAdapter implements PublicAuditRequestQueue {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async enqueue(hostname: string, targetUrl: string): Promise<{
    outcome: "queued" | "running" | "capacity_reached";
    jobId?: string;
  }> {
    const result = await this.pool.query<{ outcome: unknown; job_id: unknown }>(
      "SELECT outcome, job_id FROM public.ds_enqueue_public_audit($1, $2)",
      [hostname, targetUrl],
    );
    const row = result.rows[0];
    if (!row || (row.outcome !== "queued" && row.outcome !== "running" && row.outcome !== "capacity_reached")) {
      throw new Error("public_audit_admission_response_invalid");
    }
    if (row.outcome === "capacity_reached") {
      if (row.job_id !== null) throw new Error("public_audit_admission_response_invalid");
      return { outcome: row.outcome };
    }
    if (typeof row.job_id !== "string" || !UUID.test(row.job_id)) {
      throw new Error("public_audit_admission_response_invalid");
    }
    return { outcome: row.outcome, jobId: row.job_id };
  }
}

export class PostgresPublicAuditJobReaderAdapter implements PublicAuditJobReader {
  constructor(
    private readonly store: PostgresPublicAuditJobStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async readJob(hostname: string, jobId: string): Promise<unknown | null> {
    const job = await this.store.readJob(hostname, jobId);
    if (!job) return null;
    const checkedAt = this.now().toISOString();
    return {
      hostname: job.hostname,
      jobId: job.jobId,
      profileVersion: job.profileVersion,
      state: job.state,
      queuedAt: job.queuedAt,
      startedAt: job.startedAt,
      checkedAt,
      progress: job.state === "running" ? job.progress : null,
      reportId: job.reportId,
      errorCode: job.errorCode,
    };
  }
}

export class PostgresPublicAuditReportReaderAdapter implements PublicAuditReportReader {
  constructor(private readonly store: PostgresPublicAuditReportStore) {}

  readPublicAuditReport(reportId: string, causalRuleRefs: readonly string[] = []): Promise<unknown | null> {
    return this.store.readById(reportId, causalRuleRefs);
  }

  readPublicAuditHistory(hostname: string, limit: number, causalRuleRefs: readonly string[] = []): Promise<unknown[]> {
    return this.store.readHistory(hostname, limit, causalRuleRefs);
  }
}

export class PublicAuditTargetUrlValidator implements PublicAuditTargetValidator {
  validate(input: unknown, hostname: string): string {
    let target: ReturnType<typeof parseScanTargetUrl>;
    try {
      target = parseScanTargetUrl(input);
    } catch {
      throw new BadRequestException("invalid_public_audit_request");
    }
    if (target.hostname !== hostname) {
      throw new BadRequestException("public_audit_target_hostname_mismatch");
    }
    if (typeof input !== "string" || input.includes("?") || input.includes("#") || target.targetPath !== "/") {
      throw new BadRequestException("invalid_public_audit_request");
    }
    return target.targetUrl;
  }
}
