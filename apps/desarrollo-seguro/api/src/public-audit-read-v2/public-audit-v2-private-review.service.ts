import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  PRIVATE_REVIEW_PUBLIC_V2_HOSTNAME,
  toPrivateReviewPublicV2,
  type PrivateReviewPublicV2,
} from "@desarrolloseguro/core";
import {
  PUBLIC_AUDIT_V2_PRIVATE_REVIEW_READER,
  PUBLIC_AUDIT_V2_REPORT_READER,
  type PublicAuditV2PrivateReviewReader,
  type PublicAuditV2ReportReader,
} from "./public-audit-v2-read.tokens.js";

const NOT_AVAILABLE = "public_audit_v2_private_review_not_found";
const UNAVAILABLE = "public_audit_v2_storage_unavailable";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

/** Solo el último informe V2 de grumphya.com; el informe no se toca, el resumen se lee aparte. */
@Injectable()
export class PublicAuditV2PrivateReviewService {
  constructor(
    @Inject(PUBLIC_AUDIT_V2_REPORT_READER)
    private readonly reports: PublicAuditV2ReportReader,
    @Inject(PUBLIC_AUDIT_V2_PRIVATE_REVIEW_READER)
    private readonly summaries: PublicAuditV2PrivateReviewReader,
  ) {}

  async getPrivateReview(reportIdInput: unknown): Promise<PrivateReviewPublicV2> {
    if (typeof reportIdInput !== "string" || !UUID.test(reportIdInput)) {
      throw new BadRequestException("invalid_public_audit_v2_report_id");
    }
    try {
      if (await this.readLatestReportId() !== reportIdInput) throw new NotFoundException(NOT_AVAILABLE);
      const summary = await this.summaries.readLatestSummary();
      const review = summary === null ? null : toPrivateReviewPublicV2(summary, new Date());
      if (review === null) throw new NotFoundException(NOT_AVAILABLE);
      return review;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      logFailure(error);
      throw new ServiceUnavailableException(UNAVAILABLE);
    }
  }

  private async readLatestReportId(): Promise<string | null> {
    const [latest] = await this.reports.readHistory(PRIVATE_REVIEW_PUBLIC_V2_HOSTNAME, 1);
    if (latest === undefined) return null;
    const report = (latest as { report?: { reportId?: unknown; hostname?: unknown } }).report;
    if (typeof report?.reportId !== "string" || report.hostname !== PRIVATE_REVIEW_PUBLIC_V2_HOSTNAME) {
      throw new Error("private_review_latest_report_invalid");
    }
    return report.reportId;
  }
}

/** Solo la categoría (código propio o SQLSTATE): nunca el mensaje libre ni el dato leído. */
function logFailure(error: unknown): void {
  const message = error instanceof Error ? error.message : "";
  const code = (error as { code?: unknown } | null)?.code;
  const category = /^[a-z][a-z0-9_]*$/u.test(message)
    ? message
    : typeof code === "string" && /^[A-Z0-9_]+$/u.test(code) ? code : "unknown";
  process.stderr.write(`development_security_private_review_failed category=${category}\n`);
}
