import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  normalizePublicAuditHostname,
  evaluatePublicAuditProvisionalHttpNoteForReportV1,
  getPublicAuditCausalRuleRefsV1,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditReportSummaryV1,
  parsePublicAuditRunV2,
  parsePublicAuditStoredReportV2,
  type PublicAuditPublishedReportV2,
  type PublicAuditReportSummaryV1,
} from "@desarrolloseguro/core";
import {
  PUBLIC_AUDIT_V2_RECTIFICATION_READER,
  PUBLIC_AUDIT_V2_REPORT_READER,
  type PublicAuditV2Rectification,
  type PublicAuditV2RectificationReader,
  type PublicAuditV2ReportReader,
} from "./public-audit-v2-read.tokens.js";
import { PUBLIC_AUDIT_UNREADABLE_ROW, StoredRowError } from "./public-audit-v2-postgres-reader.js";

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
  /** `true` si aplica la nota provisional por HTTP sin cifrar (T1): la nota, si la hay, va marcada como provisional. */
  provisionalHttpNote: boolean;
};

/** El informe publicado, con su historial de marcas aparte cuando el aviso está encendido y el informe anotado. */
type ServedMarks = { rectifications?: PublicAuditV2Rectification[]; historic?: true };

export type PublicAuditV2ReportResponse = PublicAuditPublishedReportV2 & ServedMarks;

export type PublicAuditV2SummaryResponse = PublicAuditReportSummaryV1 & ServedMarks;

@Injectable()
export class PublicAuditV2ReadService {
  private readonly logger = new Logger(PublicAuditV2ReadService.name);

  constructor(
    @Inject(PUBLIC_AUDIT_V2_REPORT_READER)
    private readonly reports: PublicAuditV2ReportReader,
    /** `null` con el aviso de rectificación apagado: no se consulta la marca. */
    @Optional()
    @Inject(PUBLIC_AUDIT_V2_RECTIFICATION_READER)
    private readonly rectifications: PublicAuditV2RectificationReader | null = null,
  ) {}

  async getReport(reportIdInput: unknown): Promise<PublicAuditV2ReportResponse> {
    const reportId = normalizeReportId(reportIdInput);
    try {
      const stored = await this.reports.readReportAggregate(reportId);
      if (stored === null) throw new NotFoundException(REPORT_NOT_FOUND);
      if (isV1Report(stored)) throw new NotFoundException(REPORT_NOT_FOUND);
      const report = parseStoredV2Report(stored);
      if (report.reportId !== reportId) throw new Error("public_audit_v2_report_identity_invalid");
      return await this.withMarks(reportId, toServedReportV2(report));
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof BadRequestException) throw error;
      this.logger.error(`public_audit_v2_report_read_failed ${JSON.stringify({ ...describeFailure(error), reportId })}`);
      throw new ServiceUnavailableException(STORAGE_UNAVAILABLE);
    }
  }

  /** Resumen de un informe de más de 90 días; la base decide qué es público (edad, sustitución, exclusión). */
  async getReportSummary(reportIdInput: unknown): Promise<PublicAuditV2SummaryResponse> {
    const reportId = normalizeReportId(reportIdInput);
    try {
      const stored = await this.reports.readReportSummary(reportId);
      if (stored === null) throw new NotFoundException(REPORT_NOT_FOUND);
      const summary = parsePublicAuditReportSummaryV1(stored);
      if (summary.reportId !== reportId) throw new Error("public_audit_v2_report_identity_invalid");
      return await this.withMarks(reportId, summary);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new ServiceUnavailableException(STORAGE_UNAVAILABLE);
    }
  }

  /** Un fallo al leer las marcas impide servir: nunca se calla una marca que puede existir. */
  private async withMarks<T extends object>(reportId: string, served: T): Promise<T & ServedMarks> {
    const marks = this.rectifications === null ? [] : await this.rectifications.readRectifications(reportId);
    const marked: T & ServedMarks = marks.length === 0 ? served : { ...served, rectifications: marks };
    // Sustituido por una versión posterior (dictamen 53, punto 1): se sirve marcado como histórico.
    return await this.reports.readSuperseded(reportId) ? { ...marked, historic: true } : marked;
  }

  async getHistory(hostnameInput: unknown): Promise<PublicAuditV2HistoryEntry[]> {
    const hostname = normalizeHostname(hostnameInput);
    try {
      const records = await this.reports.readHistory(hostname, HISTORY_LIMIT);
      if (!Array.isArray(records) || records.length > HISTORY_LIMIT) invalidStoredData();

      const entries: PublicAuditV2HistoryEntry[] = [];
      // H1 (norma 23): una fila ilegible se registra con su diagnóstico y no tumba las demás. Una fila de otro
      // dominio sigue siendo un fallo de integridad de toda la respuesta.
      for (const record of records) {
        if (isV1Report(record)) continue;
        const recordHostname = storedHostname(record);
        if (recordHostname !== null && recordHostname !== hostname) invalidStoredData();
        try {
          entries.push(toHistoryEntry(parseStoredV2Report(record)));
        } catch (error) {
          this.logger.warn(`public_audit_v2_stored_report_unreadable ${JSON.stringify(describeFailure(error, record))}`);
        }
      }

      if (new Set(entries.map(({ reportId }) => reportId)).size !== entries.length ||
          entries.some((entry, index) => index > 0 && Date.parse(entries[index - 1]!.completedAt) < Date.parse(entry.completedAt))) {
        invalidStoredData();
      }
      return entries;
    } catch (error) {
      this.logger.error(`public_audit_v2_history_read_failed ${JSON.stringify(describeFailure(error))}`);
      throw new ServiceUnavailableException(STORAGE_UNAVAILABLE);
    }
  }
}

function parseStoredV2Report(input: unknown): PublicAuditPublishedReportV2 {
  if (isRecord(input) && input.contractVersion === PUBLIC_AUDIT_UNREADABLE_ROW) {
    throw new StoredReportError("row", typeof input.check === "string" ? input.check : undefined);
  }
  if (!isRecord(input) || !hasExactKeys(input, ["contractVersion", "run", "captureFacts", "report"]) ||
      input.contractVersion !== "public-audit-stored-aggregate-v2") throw new StoredReportError("aggregate");

  const captureFacts = atStage("capture_facts", () => parsePublicAuditCaptureDeterministicFactsV2(input.captureFacts));
  const run = atStage("run", () => parsePublicAuditRunV2(input.run, { facts: captureFacts }));
  return atStage("report", () => parsePublicAuditStoredReportV2(input.report, {
    run,
    causalRuleRefs: getCausalRuleRefs(),
  }));
}

class StoredReportError extends Error {
  constructor(readonly stage: string, readonly step?: string, readonly fields?: unknown, readonly field?: unknown) {
    super("public_audit_v2_stored_report_invalid");
  }
}

function atStage<T>(stage: string, parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    const detail = error as { validationStep?: string; validationFields?: unknown; validationField?: unknown };
    throw new StoredReportError(stage, detail.validationStep, detail.validationFields, detail.validationField);
  }
}

/** Solo identificadores públicos, versiones, nombres de campo y códigos propios: nunca valores ni mensajes ajenos. */
function describeFailure(error: unknown, record?: unknown): Record<string, unknown> {
  const stored = isRecord(record) && isRecord(record.report) ? record.report : isRecord(record) ? record : {};
  const token = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_.-]{1,80}$/u.test(value) ? value : undefined;
  const detail = error instanceof StoredRowError
    ? { stage: "row", step: error.check }
    : error instanceof StoredReportError
    ? { stage: error.stage, step: error.step, fields: error.fields, field: error.field }
    : {
      code: token((error as { code?: unknown } | null)?.code),
      reason: error instanceof Error && /^public_audit_[a-z0-9_]{1,80}$/u.test(error.message) ? error.message : undefined,
    };
  return {
    reportId: token(stored.reportId),
    ...detail,
    rubricVersion: token(stored.rubricVersion),
    deterministicRulesVersion: token(stored.deterministicRulesVersion),
    completedAt: typeof stored.completedAt === "string" && /^[0-9T:.Z-]{20,30}$/u.test(stored.completedAt) ? stored.completedAt : undefined,
  };
}

function storedHostname(record: unknown): string | null {
  if (!isRecord(record)) return null;
  const hostname = isRecord(record.report) ? record.report.hostname : record.hostname;
  return typeof hostname === "string" ? hostname : null;
}

/**
 * AMT2: la API no sirve `legalConsequences` (cuantías, artículos sancionadores, clasificación). Se filtra al servir;
 * el informe guardado no cambia.
 */
function toServedReportV2(report: PublicAuditPublishedReportV2): PublicAuditPublishedReportV2 {
  const served: PublicAuditPublishedReportV2 = { ...report };
  delete served.legalConsequences;
  return served;
}

function getCausalRuleRefs(): readonly string[] {
  // The trusted rule catalog supplies this list through Core; it is deliberately
  // not accepted from the request or report payload.
  const rules = getPublicAuditCausalRuleRefsV1("public-audit-fact-grouping-v1");
  if (!Array.isArray(rules)) invalidStoredData();
  return rules;
}

function toHistoryEntry(report: PublicAuditPublishedReportV2): PublicAuditV2HistoryEntry {
  // SEC4W (REV2 F2): un informe con rúbrica V3 es metodología actual aunque no lleve scoreV3; su nota es la de su rúbrica.
  // DIC40D: con bloque scoreV4 (metodología V4) la nota mostrada es la suya; sin él, el comportamiento de siempre.
  const scoreV4 = report.scoreV4;
  const scoreV3 = report.scoreV3;
  const current = scoreV4 !== undefined || scoreV3 !== undefined || report.rubricVersion === "public-audit-rubric-v3" ||
    report.rubricVersion === "public-audit-rubric-v4";
  return {
    reportId: report.reportId,
    hostname: report.hostname,
    status: report.status,
    completedAt: report.completedAt,
    score: scoreV4 !== undefined ? scoreV4.score : scoreV3 !== undefined ? scoreV3.score : report.score.value,
    methodology: current ? "current" : "previous",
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
