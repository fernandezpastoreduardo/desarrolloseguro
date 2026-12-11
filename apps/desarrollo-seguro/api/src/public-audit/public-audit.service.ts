import {
  BadRequestException,
  Injectable,
  Inject,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1,
  normalizeHostname,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditPublishedReportV1,
  parsePublicAuditRunV2,
  parsePublicAuditStoredReportV2,
  type PublicAuditPublishedReportV1,
  type PublicAuditPublishedReportV2,
} from "@desarrolloseguro/core";
import {
  PUBLIC_AUDIT_CAUSAL_RULE_CATALOG,
  PUBLIC_AUDIT_JOB_READER,
  PUBLIC_AUDIT_REPORT_READER,
  PUBLIC_AUDIT_REQUEST_QUEUE,
  PUBLIC_AUDIT_TARGET_VALIDATOR,
} from "./public-audit.tokens.js";
import {
  UnconfiguredPublicAuditCausalRuleCatalog,
  type PublicAuditCausalRuleCatalog,
} from "./public-audit-causal-rule-catalog.js";

const HISTORY_LIMIT = 12;
const STORAGE_UNAVAILABLE = "public_audit_storage_unavailable";
const INVALID_REQUEST = "invalid_public_audit_request";
const INVALID_ID = "invalid_public_audit_id";
const REPORT_NOT_FOUND = "public_audit_report_not_found";
const JOB_NOT_FOUND = "public_audit_job_not_found";
const CAPACITY_REACHED = "public_audit_capacity_reached";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const JOB_STATES = ["queued", "running", "complete", "incomplete", "failed"] as const;
const STAGES = ["target_resolution", "navigation", "capture", "consent", "deterministic_checks", "luna_analysis", "assembly"] as const;
const PROGRESS_CODES = ["started", "completed", "partial", "unavailable", "failed"] as const;
const ERROR_CODES = ["capture_failed", "consent_incomplete", "deterministic_check_failed", "luna_unavailable", "report_validation_failed", "persistence_failed", "lease_expired"] as const;

export type PublicAuditJobState = (typeof JOB_STATES)[number];
export type PublicAuditProgress = { stage: (typeof STAGES)[number]; code: (typeof PROGRESS_CODES)[number] };

export type PublicAuditJobSnapshot = {
  hostname: string;
  jobId: string;
  profileVersion: "public-audit-v1";
  state: PublicAuditJobState;
  queuedAt: string;
  startedAt: string | null;
  checkedAt: string;
  progress: PublicAuditProgress | null;
  reportId: string | null;
  errorCode: (typeof ERROR_CODES)[number] | null;
};

export type PublicAuditRequestQueue = {
  enqueue(hostname: string, targetUrl: string): Promise<{
    outcome: "queued" | "running" | "capacity_reached";
    jobId?: string;
  }>;
};

export type PublicAuditJobReader = {
  readJob(hostname: string, jobId: string): Promise<unknown | null>;
};

export type PublicAuditReportReader = {
  readPublicAuditReport(reportId: string, causalRuleRefs?: readonly string[]): Promise<unknown | null>;
  readPublicAuditHistory(hostname: string, limit: number, causalRuleRefs?: readonly string[]): Promise<unknown[]>;
};

export type PublicAuditTargetValidator = {
  validate(input: unknown, hostname: string): string;
};

export type PublicAuditJobResponse = PublicAuditJobSnapshot;
export type PublicAuditHistoryEntry = {
  reportId: string;
  hostname: string;
  profileVersion: "public-audit-v1";
  status: PublicAuditPublishedReportV1["status"];
  completedAt: string;
  score: number | null;
};

@Injectable()
export class PublicAuditService {
  constructor(
    @Inject(PUBLIC_AUDIT_REQUEST_QUEUE)
    private readonly queue: PublicAuditRequestQueue,
    @Inject(PUBLIC_AUDIT_JOB_READER)
    private readonly jobs: PublicAuditJobReader,
    @Inject(PUBLIC_AUDIT_REPORT_READER)
    private readonly reports: PublicAuditReportReader,
    @Inject(PUBLIC_AUDIT_TARGET_VALIDATOR)
    private readonly targets: PublicAuditTargetValidator,
    @Inject(PUBLIC_AUDIT_CAUSAL_RULE_CATALOG)
    private readonly causalRules: PublicAuditCausalRuleCatalog = new UnconfiguredPublicAuditCausalRuleCatalog(),
  ) {}

  async requestAnalysis(hostInput: unknown, body: unknown): Promise<{
    hostname: string;
    jobId: string;
    state: "queued" | "running";
  }> {
    const hostname = normalizeRequestHostname(hostInput);
    if (!isAuthorizedRequest(body)) throw new BadRequestException(INVALID_REQUEST);
    const targetUrl = this.targets.validate(body.targetUrl, hostname);
    try {
      const admission = await this.queue.enqueue(hostname, targetUrl);
      if (admission.outcome === "capacity_reached") {
        throw new ServiceUnavailableException(CAPACITY_REACHED);
      }
      if (!UUID.test(admission.jobId ?? "")) throw new Error("public_audit_admission_invalid");
      return { hostname, jobId: admission.jobId!, state: admission.outcome };
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(STORAGE_UNAVAILABLE);
    }
  }

  async getAnalysis(hostInput: unknown, jobIdInput: unknown): Promise<PublicAuditJobResponse> {
    const hostname = normalizeRequestHostname(hostInput);
    const jobId = normalizeId(jobIdInput);
    try {
      const snapshot = await this.jobs.readJob(hostname, jobId);
      if (!snapshot) throw new NotFoundException(JOB_NOT_FOUND);
      return parseJobSnapshot(snapshot, hostname, jobId);
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof BadRequestException) throw error;
      throw new ServiceUnavailableException(STORAGE_UNAVAILABLE);
    }
  }

  async getReport(reportIdInput: unknown): Promise<PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2> {
    const reportId = normalizeId(reportIdInput);
    try {
      const causalRuleRefs = this.causalRules.getRuleRefs(PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1);
      const input = await this.reports.readPublicAuditReport(reportId, causalRuleRefs);
      if (input === null) throw new NotFoundException(REPORT_NOT_FOUND);
      const report = parseStoredReport(input, causalRuleRefs);
      if (report.reportId !== reportId || report.profileVersion !== "public-audit-v1") {
        throw new Error("public_audit_report_row_invalid");
      }
      return report;
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof BadRequestException) throw error;
      throw new ServiceUnavailableException(STORAGE_UNAVAILABLE);
    }
  }

  async getHistory(hostInput: unknown): Promise<PublicAuditHistoryEntry[]> {
    const hostname = normalizeRequestHostname(hostInput);
    try {
      const causalRuleRefs = this.causalRules.getRuleRefs(PUBLIC_AUDIT_CAUSAL_GROUPING_VERSION_V1);
      const records = await this.reports.readPublicAuditHistory(hostname, HISTORY_LIMIT, causalRuleRefs);
      if (records.length > HISTORY_LIMIT) throw new Error("public_audit_history_limit_exceeded");
      return records.map((record) => {
        const report = parseStoredReport(record, causalRuleRefs);
        if (report.hostname !== hostname || report.profileVersion !== "public-audit-v1") {
          throw new Error("public_audit_history_scope_invalid");
        }
        return {
          reportId: report.reportId,
          hostname: report.hostname,
          profileVersion: report.profileVersion,
          status: report.status,
          completedAt: report.completedAt,
          score: report.score.value,
        };
      });
    } catch {
      throw new ServiceUnavailableException(STORAGE_UNAVAILABLE);
    }
  }
}

function parseStoredReport(
  input: unknown,
  causalRuleRefs: readonly string[],
): PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2 {
  if (!isRecord(input) || input.contractVersion !== "public-audit-stored-aggregate-v2") {
    return parsePublicAuditPublishedReportV1(input);
  }
  if (!hasExactKeys(input, ["contractVersion", "run", "captureFacts", "report"])) {
    throw new Error("public_audit_report_aggregate_invalid");
  }
  const captureFacts = parsePublicAuditCaptureDeterministicFactsV2(input.captureFacts);
  const run = parsePublicAuditRunV2(input.run, { facts: captureFacts });
  return parsePublicAuditStoredReportV2(input.report, { run, causalRuleRefs });
}

function parseJobSnapshot(input: unknown, hostname: string, jobId: string): PublicAuditJobSnapshot {
  if (!isRecord(input) || !hasExactKeys(input, [
    "hostname", "jobId", "profileVersion", "state", "queuedAt", "startedAt",
    "checkedAt", "progress", "reportId", "errorCode",
  ])) throw new Error("public_audit_job_snapshot_invalid");
  if (input.hostname !== hostname || input.jobId !== jobId || input.profileVersion !== "public-audit-v1" || !oneOf(JOB_STATES, input.state)) {
    throw new Error("public_audit_job_snapshot_invalid");
  }
  const queuedAt = parseTimestamp(input.queuedAt);
  const checkedAt = parseTimestamp(input.checkedAt);
  const startedAt = input.startedAt === null ? null : parseTimestamp(input.startedAt);
  const progress = input.progress === null ? null : parseProgress(input.progress);
  const reportId = input.reportId === null ? null : parseNullableId(input.reportId);
  const errorCode = input.errorCode === null ? null : oneOf(ERROR_CODES, input.errorCode) ? input.errorCode : null;
  if (input.errorCode !== null && errorCode === null) throw new Error("public_audit_job_snapshot_invalid");
  if ((input.state === "complete" || input.state === "incomplete") !== (reportId !== null) ||
      (input.state === "failed") !== (errorCode !== null) ||
      (input.state === "queued" && progress !== null) ||
      (input.state === "running" && (startedAt === null || progress === null)) ||
      ((input.state === "complete" || input.state === "incomplete" || input.state === "failed") && startedAt === null) ||
      (input.state !== "running" && progress !== null) ||
      Date.parse(checkedAt) < Date.parse(queuedAt) ||
      startedAt !== null && Date.parse(startedAt) < Date.parse(queuedAt)) {
    throw new Error("public_audit_job_snapshot_invalid");
  }
  return {
    hostname,
    jobId,
    profileVersion: "public-audit-v1",
    state: input.state,
    queuedAt,
    startedAt,
    checkedAt,
    progress,
    reportId,
    errorCode,
  };
}

function parseProgress(input: unknown): PublicAuditProgress {
  if (!isRecord(input) || !hasExactKeys(input, ["stage", "code"]) ||
      !oneOf(STAGES, input.stage) || !oneOf(PROGRESS_CODES, input.code)) {
    throw new Error("public_audit_job_progress_invalid");
  }
  return { stage: input.stage, code: input.code };
}

function normalizeRequestHostname(input: unknown): string {
  try {
    return normalizeHostname(input);
  } catch {
    throw new BadRequestException("invalid_hostname");
  }
}

function normalizeId(input: unknown): string {
  if (typeof input !== "string" || !UUID.test(input)) throw new BadRequestException(INVALID_ID);
  return input;
}

function parseNullableId(input: unknown): string {
  if (typeof input !== "string" || !UUID.test(input)) throw new Error("public_audit_job_snapshot_invalid");
  return input;
}

function parseTimestamp(input: unknown): string {
  if (typeof input !== "string" || !Number.isFinite(Date.parse(input))) throw new Error("public_audit_job_timestamp_invalid");
  const parsed = new Date(input);
  if (parsed.toISOString() !== input) throw new Error("public_audit_job_timestamp_invalid");
  return input;
}

function isAuthorizedRequest(input: unknown): input is { authorized: true; targetUrl: unknown } {
  return isRecord(input) && hasExactKeys(input, ["authorized", "targetUrl"]) &&
    input.authorized === true && "targetUrl" in input;
}

function hasExactKeys(input: Record<string, unknown>, expected: string[]): boolean {
  return Object.keys(input).length === expected.length && expected.every((key) => key in input);
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function oneOf<const T extends readonly string[]>(values: T, input: unknown): input is T[number] {
  return typeof input === "string" && values.includes(input);
}
