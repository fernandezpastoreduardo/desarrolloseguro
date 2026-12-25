import type { Pool } from "pg";
import type { ClaimedReviewMail, ReviewMailOutbox, ReviewMailSettlement } from "../review-mail/review-mail-dispatcher.js";
import type { PublicReviewRequestStore, StoredPublicReviewRequest } from "./public-review-request.service.js";
import type { ReviewRequestType } from "./public-review-request-validation.js";

type ClaimedRow = {
  claimed_request_id: unknown;
  claimed_hostname: unknown;
  claimed_report_id: unknown;
  claimed_request_type: unknown;
  claimed_contact_email: unknown;
  claimed_reason: unknown;
  claimed_received_at: unknown;
  claimed_attempts: unknown;
};

/**
 * Único acceso de la API a las solicitudes y su cola: solo funciones SECURITY DEFINER (migración 114). Cada
 * fila que vuelve de la base se valida con tipos antes de usarla; una forma inesperada es un error, no un valor
 * por defecto.
 */
export class PostgresReviewRequestStore implements PublicReviewRequestStore, ReviewMailOutbox {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async insert(record: StoredPublicReviewRequest): Promise<void> {
    await this.pool.query(
      "SELECT public.ds_insert_public_review_request($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [
        record.requestId,
        record.receivedAt,
        record.hostname,
        record.reportId,
        record.requestType,
        record.reason,
        record.contactEmail,
        record.requesterName,
        record.identityVerificationProvided,
        record.evidence,
      ],
    );
  }

  async claimDue(limit: number, leaseSeconds: number): Promise<ClaimedReviewMail[]> {
    const result = await this.pool.query<ClaimedRow>(
      "SELECT * FROM public.ds_claim_public_review_mail($1, $2)",
      [limit, leaseSeconds],
    );
    return result.rows.map(toClaimedReviewMail);
  }

  async settle(requestId: string, settlement: ReviewMailSettlement): Promise<void> {
    await this.pool.query("SELECT public.ds_settle_public_review_mail($1, $2, $3, $4)", [
      requestId,
      settlement.status,
      settlement.nextAttemptAt,
      settlement.errorCode,
    ]);
  }
}

function toClaimedReviewMail(row: ClaimedRow): ClaimedReviewMail {
  return {
    requestId: text(row.claimed_request_id, "claimed_request_id"),
    hostname: text(row.claimed_hostname, "claimed_hostname"),
    reportId: text(row.claimed_report_id, "claimed_report_id"),
    requestType: text(row.claimed_request_type, "claimed_request_type") as ReviewRequestType,
    contactEmail: text(row.claimed_contact_email, "claimed_contact_email"),
    reason: text(row.claimed_reason, "claimed_reason"),
    receivedAt: date(row.claimed_received_at, "claimed_received_at"),
    attempts: integer(row.claimed_attempts, "claimed_attempts"),
  };
}

function text(value: unknown, column: string): string {
  if (typeof value !== "string") throw new Error(`public_review_request_row_invalid:${column}`);
  return value;
}

function integer(value: unknown, column: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`public_review_request_row_invalid:${column}`);
  }
  return value;
}

function date(value: unknown, column: string): Date {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new Error(`public_review_request_row_invalid:${column}`);
  }
  return value;
}
