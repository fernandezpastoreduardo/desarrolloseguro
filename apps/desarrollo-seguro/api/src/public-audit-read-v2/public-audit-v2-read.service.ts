import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  normalizePublicAuditHostname,
  evaluatePublicAuditProvisionalHttpNoteForReportV1,
  getPublicAuditCausalRuleRefsV1,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditRunV2,
  parsePublicAuditStoredReportV2,
  type PublicAuditPublishedReportV2,
} from "@desarrolloseguro/core";
import {
  PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS,
  PUBLIC_AUDIT_V2_REPORT_READER,
  type PublicAuditV2ReportReader,
} from "./public-audit-v2-read.tokens.js";

const HISTORY_LIMIT = 12;
const REPORT_NOT_FOUND = "public_audit_v2_report_not_found";
const STORAGE_UNAVAILABLE = "public_audit_v2_storage_unavailable";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const REPORT_V1 = "public-audit-published-report-v1";

export type PublicAuditV2HistoryEntry = {
  reportId: string;
  hostname: string;
  status: "complete" | "incomplete";
  completedAt: string;
  /** Nota mostrada: `scoreV3.score` con `current`; la nota V2 con `previous`. */
  score: number | null;
  /** `current` si el informe trae `scoreV3`; `previous` si solo tiene la nota V2 (informes anteriores). */
  methodology: "current" | "previous";
  /** `true` si la nota de `scoreV3` es provisional (dato ya guardado). Campo aditivo: solo con la bandera encendida. */
  provisional?: boolean;
  /** `true` si aplica la nota provisional por HTTP sin cifrar (T1): la nota, si la hay, va marcada como provisional. */
  provisionalHttpNote: boolean;
};

@Injectable()
export class PublicAuditV2ReadService {
  constructor(
    @Inject(PUBLIC_AUDIT_V2_REPORT_READER)
    private readonly reports: PublicAuditV2ReportReader,
    @Inject(PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS)
    private readonly provisionalFields: boolean,
  ) {}

  async getReport(reportIdInput: unknown): Promise<PublicAuditPublishedReportV2> {
    const reportId = normalizeReportId(reportIdInput);
    try {
      const stored = await this.reports.readReportAggregate(reportId);
      if (stored === null) throw new NotFoundException(REPORT_NOT_FOUND);
      if (isV1Report(stored)) throw new NotFoundException(REPORT_NOT_FOUND);
      const report = parseStoredV2Report(stored);
      if (report.reportId !== reportId) throw new Error("public_audit_v2_report_identity_invalid");
      return this.provisionalFields ? report : withoutMethodologyVersion(report);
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
        entries.push(toHistoryEntry(report, this.provisionalFields));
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

/** El informe tal como lo admite un parser anterior a la versión de metodología. */
function withoutMethodologyVersion(report: PublicAuditPublishedReportV2): PublicAuditPublishedReportV2 {
  if (report.scoreV3 === undefined) return report;
  const scoreV3 = { ...report.scoreV3 };
  delete scoreV3.methodologyVersion;
  return { ...report, scoreV3 };
}

function toHistoryEntry(report: PublicAuditPublishedReportV2, provisionalFields: boolean): PublicAuditV2HistoryEntry {
  const current = report.scoreV3 !== undefined;
  return {
    reportId: report.reportId,
    hostname: report.hostname,
    status: report.status,
    completedAt: report.completedAt,
    score: current ? report.scoreV3!.score : report.score.value,
    methodology: current ? "current" : "previous",
    ...(provisionalFields ? { provisional: report.scoreV3?.provisional ?? false } : {}),
    provisionalHttpNote: evaluatePublicAuditProvisionalHttpNoteForReportV1(report),
  };
}

/**
 * Política única V2 (core `normalizePublicAuditHostname`). Un «%» y un nombre o sufijo reservado se rechazan
 * con su código propio; el resto de entradas inválidas conserva `invalid_public_audit_v2_hostname`.
 */
function normalizeHostname(input: unknown): string {
  try {
    return normalizePublicAuditHostname(input);
  } catch (error) {
    if (error instanceof Error && error.message === "hostname_percent_encoding") {
      throw new BadRequestException("hostname_percent_encoding");
    }
    if (error instanceof Error && error.message === "hostname_reserved_suffix") {
      throw new BadRequestException("hostname_reserved_suffix");
    }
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
