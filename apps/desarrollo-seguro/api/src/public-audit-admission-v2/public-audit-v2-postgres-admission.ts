import type { Pool } from "pg";
import { normalizePublicAuditHostname } from "@desarrolloseguro/core";
import { ScanHostnameError } from "@desarrolloseguro/persistence";
import type { PublicAuditV2Admission, PublicAuditV2JobReader, PublicAuditV2RequestQueue } from "./public-audit-v2-admission.tokens.js";

const ADMISSION_OUTCOMES = ["queued", "running", "complete", "incomplete", "capacity_reached"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export class PostgresPublicAuditV2RequestQueue implements PublicAuditV2RequestQueue {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async enqueue(hostname: string, targetUrl: string): Promise<PublicAuditV2Admission> {
    assertCanonicalPublicAuditHostname(hostname);
    const result = await this.pool.query<{ outcome: unknown; job_id: unknown }>(
      "SELECT outcome, job_id FROM public.ds_enqueue_public_audit($1, $2)",
      [hostname, targetUrl],
    );
    const row = result.rows[0];
    const outcome = ADMISSION_OUTCOMES.find((candidate) => candidate === row?.outcome);
    if (!row || outcome === undefined) {
      throw new Error("public_audit_v2_admission_response_invalid");
    }
    if (outcome === "capacity_reached") {
      if (row.job_id !== null) throw new Error("public_audit_v2_admission_response_invalid");
      return { outcome: "capacity_reached" };
    }
    if (typeof row.job_id !== "string" || !UUID.test(row.job_id)) {
      throw new Error("public_audit_v2_admission_response_invalid");
    }
    return { outcome, jobId: row.job_id };
  }
}

type JobRow = {
  job_id: unknown; hostname: unknown; profile_version: unknown; state: unknown; queued_at: unknown;
  started_at: unknown; finished_at: unknown; public_error_code: unknown; progress_json: unknown; report_id: unknown;
};

export class PostgresPublicAuditV2JobReader implements PublicAuditV2JobReader {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async readJob(hostname: string, jobId: string): Promise<unknown | null> {
    const result = await this.pool.query<JobRow>(
      "SELECT * FROM public.ds_read_public_audit_job($1, $2::uuid)",
      [hostname, jobId],
    );
    const row = result.rows[0];
    if (!row) return null;
    const queueAhead = row.state === "queued" ? await this.readQueueAhead(hostname, jobId) : null;
    return {
      jobId: row.job_id,
      hostname: row.hostname,
      profileVersion: row.profile_version,
      state: row.state,
      queuedAt: toIso(row.queued_at),
      startedAt: row.started_at === null ? null : toIso(row.started_at),
      finishedAt: row.finished_at === null ? null : toIso(row.finished_at),
      progress: row.state === "running" ? row.progress_json : null,
      errorCode: row.public_error_code,
      failureCategory: row.state === "failed" ? await this.readFailureCategory(hostname, jobId) : null,
      failureStage: row.state === "failed" ? await this.readFailureStage(hostname, jobId) : null,
      reportId: row.report_id,
      // null: el trabajo salió de la cola entre las dos lecturas; sin recuento, no se inventa uno.
      ...(queueAhead === null ? {} : { queueAhead }),
    };
  }

  /** Solo un recuento de análisis por delante; nunca qué dominios. */
  private async readQueueAhead(hostname: string, jobId: string): Promise<unknown> {
    const result = await this.pool.query<{ queue_ahead: unknown }>(
      "SELECT public.ds_public_audit_queue_ahead($1, $2::uuid) AS queue_ahead",
      [hostname, jobId],
    );
    if (result.rows.length !== 1) throw new Error("public_audit_v2_queue_ahead_response_invalid");
    return result.rows[0]!.queue_ahead;
  }

  /** Fase en la que se detuvo un trabajo fallido (FLW2-T4). Se lee aparte, como la categoría. */
  private async readFailureStage(hostname: string, jobId: string): Promise<unknown> {
    const result = await this.pool.query<{ failure_stage: unknown }>(
      "SELECT public.ds_read_public_audit_failure_stage($1, $2::uuid) AS failure_stage",
      [hostname, jobId],
    );
    if (result.rows.length !== 1) throw new Error("public_audit_v2_failure_stage_response_invalid");
    return result.rows[0]!.failure_stage;
  }

  /** Categoría cerrada de un trabajo fallido. Se lee aparte para no cambiar la firma de ds_read_public_audit_job. */
  private async readFailureCategory(hostname: string, jobId: string): Promise<unknown> {
    const result = await this.pool.query<{ failure_category: unknown }>(
      "SELECT public.ds_read_public_audit_failure_category($1, $2::uuid) AS failure_category",
      [hostname, jobId],
    );
    if (result.rows.length !== 1) throw new Error("public_audit_v2_failure_category_response_invalid");
    return result.rows[0]!.failure_category;
  }
}

/** Compuerta de canonicidad de la cola V2: política única V2; mismo código de error que la capa de persistencia. */
function assertCanonicalPublicAuditHostname(input: unknown): string {
  let canonical: string;
  try {
    canonical = normalizePublicAuditHostname(input);
  } catch {
    throw new ScanHostnameError("scan_hostname_not_canonical");
  }
  if (canonical !== input) throw new ScanHostnameError("scan_hostname_not_canonical");
  return canonical;
}

function toIso(input: unknown): unknown {
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? input : input.toISOString();
  return input;
}
