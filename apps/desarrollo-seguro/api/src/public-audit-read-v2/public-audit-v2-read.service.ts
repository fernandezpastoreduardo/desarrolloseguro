import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  normalizePublicAuditHostname,
  getPublicAuditCausalRuleRefsV1,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditRunV2,
  parsePublicAuditStoredReportV2,
  type PublicAuditPublishedReportV2,
} from "@desarrolloseguro/core";
import {
  resolvePublicAuditVigentScoreV2,
  type PublicAuditVigentScoreV2,
} from "@desarrolloseguro/core/public-audit-vigent-score-v2";
import {
  PUBLIC_AUDIT_V2_REPORT_READER,
  type PublicAuditV2ReportReader,
} from "./public-audit-v2-read.tokens.js";

const HISTORY_LIMIT = 12;
const REPORT_NOT_FOUND = "public_audit_v2_report_not_found";
const STORAGE_UNAVAILABLE = "public_audit_v2_storage_unavailable";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const REPORT_V1 = "public-audit-published-report-v1";

/**
 * Entrada del historial. `score` es la nota vigente del informe (V3 si la tiene, V2 en otro caso); `scoreSource` dice cuál
 * es y `scoreProvisional` si la V3 vigente es provisional. Los informes antiguos son siempre `scoreSource: "v2"`.
 */
export type PublicAuditV2HistoryEntry = {
  reportId: string;
  hostname: string;
  status: "complete" | "incomplete";
  completedAt: string;
  score: number | null;
  scoreSource: "v3" | "v2";
  scoreProvisional: boolean;
};

/** Informe publicado con su nota vigente explícita (`vigentScore`), además de `score` y `scoreV3` del DTO. */
export type PublicAuditV2ReportResponse = PublicAuditPublishedReportV2 & { vigentScore: PublicAuditVigentScoreV2 };

@Injectable()
export class PublicAuditV2ReadService {
  constructor(
    @Inject(PUBLIC_AUDIT_V2_REPORT_READER)
    private readonly reports: PublicAuditV2ReportReader,
  ) {}

  async getReport(reportIdInput: unknown): Promise<PublicAuditV2ReportResponse> {
    const reportId = normalizeReportId(reportIdInput);
    try {
      const stored = await this.reports.readReportAggregate(reportId);
      if (stored === null) throw new NotFoundException(REPORT_NOT_FOUND);
      if (isV1Report(stored)) throw new NotFoundException(REPORT_NOT_FOUND);
      const report = parseStoredV2Report(stored);
      if (report.reportId !== reportId) throw new Error("public_audit_v2_report_identity_invalid");
      return { ...report, vigentScore: resolvePublicAuditVigentScoreV2(report) };
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof BadRequestException) throw error;
      throw new ServiceUnavailableException(STORAGE_UNAVAILABLE);
    }
  }

  async getHistory(hostnameInput: unknown): Promise<PublicAuditV2HistoryEntry[]> {
    const hostname = normalizeHostname(hostnameInput);
    try {
      const records = await this.reports.readHistory(hostname, HISTORY_LIMIT);
      if (!Array.isArray(records) || records.length > HISTORY_LIMIT) invalidStoredData();

      const entries: PublicAuditV2HistoryEntry[] = [];
      for (const record of records) {
        if (isV1Report(record)) continue;
        const report = parseStoredV2Report(record);
        if (report.hostname !== hostname) invalidStoredData();
        entries.push(toHistoryEntry(report));
      }

      if (new Set(entries.map(({ reportId }) => reportId)).size !== entries.length ||
          entries.some((entry, index) => index > 0 && Date.parse(entries[index - 1]!.completedAt) < Date.parse(entry.completedAt))) {
        invalidStoredData();
      }
      return entries;
    } catch {
      throw new ServiceUnavailableException(STORAGE_UNAVAILABLE);
    }
  }
}

function parseStoredV2Report(input: unknown): PublicAuditPublishedReportV2 {
  if (!isRecord(input) || !hasExactKeys(input, ["contractVersion", "run", "captureFacts", "report"]) ||
      input.contractVersion !== "public-audit-stored-aggregate-v2") invalidStoredData();

  const captureFacts = parsePublicAuditCaptureDeterministicFactsV2(input.captureFacts);
  const run = parsePublicAuditRunV2(input.run, { facts: captureFacts });
  return parsePublicAuditStoredReportV2(input.report, {
    run,
    causalRuleRefs: getCausalRuleRefs(),
  });
}

function getCausalRuleRefs(): readonly string[] {
  // The trusted rule catalog supplies this list through Core; it is deliberately
  // not accepted from the request or report payload.
  const rules = getPublicAuditCausalRuleRefsV1("public-audit-fact-grouping-v1");
  if (!Array.isArray(rules)) invalidStoredData();
  return rules;
}

function toHistoryEntry(report: PublicAuditPublishedReportV2): PublicAuditV2HistoryEntry {
  const vigent = resolvePublicAuditVigentScoreV2(report);
  return {
    reportId: report.reportId,
    hostname: report.hostname,
    status: report.status,
    completedAt: report.completedAt,
    score: vigent.value,
    scoreSource: vigent.source,
    scoreProvisional: vigent.source === "v3" ? vigent.provisional : false,
  };
}

function normalizeHostname(input: unknown): string {
  try {
    return normalizePublicAuditHostname(input);
  } catch {
    throw new BadRequestException("invalid_public_audit_v2_hostname");
  }
}

function normalizeReportId(input: unknown): string {
  if (typeof input !== "string" || !UUID.test(input)) {
    throw new BadRequestException("invalid_public_audit_v2_report_id");
  }
  return input;
}

function isV1Report(input: unknown): boolean {
  if (!isRecord(input)) return false;
  if (input.policyVersion === REPORT_V1) return true;
  return input.contractVersion === "public-audit-stored-aggregate-v2" &&
    isRecord(input.report) && input.report.policyVersion === REPORT_V1;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function hasExactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(record);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(record, key));
}

function invalidStoredData(): never {
  throw new Error("public_audit_v2_stored_report_invalid");
}
