import type { Pool } from "pg";
import {
  PostgresPublicScanReportReader,
  PUBLIC_CHECKS_LATERAL,
  PUBLIC_FIRST_ENTRY_POLICY_ACCESS_LATERAL,
  PUBLIC_INTERNAL_AUDIT_LATERAL,
  PUBLIC_LEGAL_COOKIE_FINDINGS_LATERAL,
  PUBLIC_POLICY_TRANSPARENCY_LATERAL,
  PUBLIC_PRIVACY_LATERAL,
  PUBLIC_PROCESSOR_TRANSPARENCY_LATERAL,
  PUBLIC_PROVIDER_CATALOG_VERSION_LATERAL,
  PUBLIC_REPORT_COLUMNS,
  PUBLIC_SERVICE_COMPARISON_LATERAL,
} from "./public-scan-report-reader.js";
import { PostgresReportBadgeStore, type ReportBadgeRecord, type ReportBadgeVerification } from "./report-badge-store.js";
import type { ClaimedScanJob, ScanFailureDisposition, ScanTrigger } from "./scan-job-lease-contract.js";
import { PostgresScanJobLeaseStore } from "./scan-job-lease-store.js";
import { PostgresScanAdmissionStore } from "./scan-admission-store.js";
import { PostgresScanReportWriter } from "./scan-report-writer.js";
import type { EnsureScanInput, EnsureScanResult, ScanEnrollment } from "./scan-admission-contract.js";
export type { EnsureScanInput, EnsureScanResult, ScanEnrollment } from "./scan-admission-contract.js";
export { ScanLeaseLostError } from "./scan-job-lease-store.js";
export type { ClaimedScanJob, ScanFailureDisposition, ScanTrigger } from "./scan-job-lease-contract.js";
import { publicBetaCertificationColumns, type PublicBetaCertification } from "./public-beta-certification-reader.js";
import {
  PUBLIC_SCAN_SEVERITIES,
  parseEnrollment,
  parseOneOf,
  parseProfileVersion,
  parsePublicScanFailure,
  parsePublicScanReport,
  requireString,
} from "./public-scan-row-parser.js";
export type { PublicBetaCertification } from "./public-beta-certification-reader.js";
export type { ReportBadgeRecord, ReportBadgeVerification } from "./report-badge-store.js";
import {
  SCAN_FAILURE_CODES,
  type PrivacyAssessment,
  type LegalCookieFinding,
  type InternalAuditPublicSummary,
  type ProcessorTransparencyAssessment,
  type PublicPolicyTransparencyAssessment,
  type PublicServiceComparison,
  parseScanTargetUrl,
  parsePublicAuditProgress,
  type PublicAuditProgress,
  type FirstEntryPolicyAccess,
  type PublicServiceDeclarationEvidence,
  type ScanFailureDiagnostic,
} from "@desarrolloseguro/core";
import type { ScanFailureCode } from "@desarrolloseguro/core";
export { SCAN_FAILURE_CODES };
export type { ScanFailureCode };

export type ScanJobState = "queued" | "running" | "completed" | "failed";
export type ScanVerdict = "pass" | "fail" | "inconclusive";
export type CheckStatus = "pass" | "fail" | "unknown" | "not_applicable";
export type PublicScanStatus = CheckStatus;
export type PublicScanSeverity = (typeof PUBLIC_SCAN_SEVERITIES)[number];

export type PublicScanReportCheck = {
  controlId: string;
  status: PublicScanStatus;
  required: boolean;
  severity: PublicScanSeverity;
  observedAt: Date;
  targetPath: string;
  method: string;
  summary: string;
  limitation: string;
  evidence: Record<string, unknown>;
};

export type PublicScanReport = {
  id: string;
  hostname: string;
  profileVersion: string;
  scannerVersion: string;
  vantage: "same_vps";
  trigger: ScanTrigger;
  startedAt: Date;
  completedAt: Date;
  expiresAt: Date;
  verdict: ScanVerdict;
  scope: string[];
  checks: PublicScanReportCheck[];
  certification: PublicBetaCertification | null;
  privacyAssessment?: PrivacyAssessment | null;
  processorTransparencyAssessment?: ProcessorTransparencyAssessment | null;
  publicPolicyTransparencyAssessment?: PublicPolicyTransparencyAssessment | null;
  publicServiceComparison?: PublicServiceComparison | null;
  providerCatalogVersion: string | null;
  firstEntryPolicyAccess?: FirstEntryPolicyAccess | null;
  legalCookieFindings?: LegalCookieFinding[];
  internalAuditSummary?: InternalAuditPublicSummary | null;
};

export type PublicDomainSnapshot = {
  hostname: string;
  enrollment: ScanEnrollment;
  profileVersion: string;
  optedOut: boolean;
  activeJobId: string | null;
  activeProgress?: PublicAuditProgress | null;
  lastReport: PublicScanReport | null;
  lastFailure?: { code: ScanFailureCode; failedAt: Date; diagnostic?: ScanFailureDiagnostic | null } | null;
  hostnameResolution?: {
    observedReportId: string;
    requestedHostname: string;
    canonicalHostname: string;
    statusCode: 301 | 308;
    responseStatusCode: number;
    fromHostname: string;
    toHostname: string;
  };
};

export type PublicScanJobSnapshot = {
  jobId: string;
  state: "queued" | "running" | "completed" | "failed";
  progress: PublicAuditProgress | null;
  reportId: string | null;
  lastFailure: { code: ScanFailureCode; failedAt: Date; diagnostic?: ScanFailureDiagnostic | null } | null;
};

export type ScanCheck = {
  controlId: string;
  status: CheckStatus;
  required: boolean;
  severity: string;
  observedAt: Date;
  targetPath: string;
  method: string;
  summary: string;
  limitation: string;
  evidence: Record<string, unknown>;
};

export type ScanRunInput = {
  jobId: string;
  leaseToken: string;
  hostname: string;
  profileVersion: string;
  scannerVersion: string;
  startedAt: Date;
  completedAt: Date;
  verdict: ScanVerdict;
  scope: readonly string[];
  checks: readonly ScanCheck[];
  privacyAssessment?: PrivacyAssessment | null;
  processorTransparencyAssessment?: ProcessorTransparencyAssessment | null;
  publicPolicyTransparencyAssessment?: PublicPolicyTransparencyAssessment | null;
  publicServiceComparison?: PublicServiceComparison | null;
  legalCookieFindings?: LegalCookieFinding[] | null;
  /** Short-lived worker evidence; persisted only after combining with browser observations. */
  publicServiceDeclarations?: PublicServiceDeclarationEvidence[];
  /** Immutable catalog snapshot loaded by the worker for this scan. */
  providerCatalogVersion?: string | null;
  firstEntryPolicyAccess?: FirstEntryPolicyAccess | null;
  internalAuditSummary?: InternalAuditPublicSummary | null;
  metrics: {
    requestsCount: number;
    bytesCount: number;
    durationMs: number;
    pagesCount: number;
  };
};

export interface ScanJobStore {
  recoverExpiredLeases(now: Date, maxAttempts: number): Promise<number>;
  claimNextScan(
    now: Date,
    leaseDurationMs: number,
  ): Promise<ClaimedScanJob | null>;
  renewScanLease(
    jobId: string,
    leaseToken: string,
    now: Date,
    leaseDurationMs: number,
  ): Promise<boolean>;
  updateScanProgress?(jobId: string, leaseToken: string, progress: PublicAuditProgress): Promise<boolean>;
  failScan(
    jobId: string,
    leaseToken: string,
    failureCode: ScanFailureCode,
    maxAttempts: number,
    diagnostic?: ScanFailureDiagnostic | null,
  ): Promise<ScanFailureDisposition>;
  completeScan(input: ScanRunInput): Promise<string>;
}

export class PostgresScanStore implements ScanJobStore {
  private readonly publicReports: PostgresPublicScanReportReader;
  private readonly reportBadges: PostgresReportBadgeStore;
  private readonly jobLeases: PostgresScanJobLeaseStore;
  private readonly admissions: PostgresScanAdmissionStore;
  private readonly reportWriter: PostgresScanReportWriter;

  constructor(private readonly pool: Pool) {
    this.publicReports = new PostgresPublicScanReportReader(pool, parsePublicScanReport);
    this.reportBadges = new PostgresReportBadgeStore(pool);
    this.jobLeases = new PostgresScanJobLeaseStore(pool);
    this.admissions = new PostgresScanAdmissionStore(pool);
    this.reportWriter = new PostgresScanReportWriter(pool);
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.pool.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async updateScanProgress(jobId: string, leaseToken: string, progress: PublicAuditProgress): Promise<boolean> {
    return this.jobLeases.updateScanProgress(jobId, leaseToken, progress);
  }

  async issueReportBadge(record: ReportBadgeRecord): Promise<boolean> {
    return this.reportBadges.issueReportBadge(record);
  }

  async resolveCanonicalHostname(hostname: string): Promise<string | null> {
    return this.reportBadges.resolveCanonicalHostname(hostname);
  }

  async verifyReportBadge(input: { hostname: string; requestedHostname?: string; reportId: string; tokenHash: string; at: Date }): Promise<ReportBadgeVerification> {
    return this.reportBadges.verifyReportBadge(input);
  }

  async revokeReportBadge(input: { hostname: string; reportId: string; tokenHash: string; at: Date }): Promise<boolean> {
    return this.reportBadges.revokeReportBadge(input);
  }

  async readPublicDomainSnapshot(
    hostname: string,
    targetUrl?: string,
    resolveAlias = true,
  ): Promise<PublicDomainSnapshot | null> {
    const parsedTarget = targetUrl === undefined ? null : parseScanTargetUrl(targetUrl);
    if (parsedTarget && parsedTarget.hostname !== hostname) throw new Error("invalid_scan_target_url");
    const normalizedTargetUrl = parsedTarget?.targetUrl ?? null;
    const targetPath = parsedTarget?.targetPath ?? null;
    const result = await this.pool.query<Record<string, unknown>>(
      `SELECT domains.hostname, domains.enrollment,
         CASE WHEN $2::text IS NULL THEN domains.profile_version ELSE 'domain-v5' END AS profile_version,
         domains.opted_out_at, active_job.id AS active_job_id,
         active_job.progress_json AS active_progress,
         failed_job.public_error_code AS last_failure_code,
         failed_job.failure_diagnostic AS last_failure_diagnostic,
         failed_job.finished_at AS last_failure_at,
       ${PUBLIC_REPORT_COLUMNS}, check_rows.checks
       FROM public.ds_domains AS domains
       LEFT JOIN LATERAL (
         SELECT id, progress_json FROM public.ds_scan_jobs
         WHERE hostname = domains.hostname
           AND profile_version = CASE WHEN $2::text IS NULL
             THEN domains.profile_version ELSE 'domain-v5' END
           AND state IN ('queued', 'running')
           AND ($3::text IS NULL OR target_url = $3)
         ORDER BY queued_at ASC LIMIT 1
       ) AS active_job ON true
       LEFT JOIN LATERAL (
         SELECT public_error_code, failure_diagnostic, finished_at FROM public.ds_scan_jobs
         WHERE hostname = domains.hostname
           AND profile_version = CASE WHEN $2::text IS NULL
             THEN domains.profile_version ELSE 'domain-v5' END
           AND state = 'failed'
           AND $3::text IS NULL
           AND (profile_version <> 'domain-v5' OR trigger = 'scheduled')
         ORDER BY finished_at DESC NULLS LAST, queued_at DESC LIMIT 1
       ) AS failed_job ON true
       LEFT JOIN LATERAL (
         SELECT id, hostname, profile_version, scanner_version, vantage,
           trigger, started_at, completed_at, expires_at, verdict, scope_json,
           ${publicBetaCertificationColumns("ds_scan_runs")}
         FROM public.ds_scan_runs
         WHERE hostname = domains.hostname
           AND profile_version = CASE WHEN $2::text IS NULL
             THEN domains.profile_version ELSE 'domain-v5' END
           AND ($2::text IS NULL OR scope_json @> jsonb_build_array($2::text))
         ORDER BY completed_at DESC LIMIT 1
       ) AS reports ON true
       ${PUBLIC_CHECKS_LATERAL}
       ${PUBLIC_PRIVACY_LATERAL}
       ${PUBLIC_PROCESSOR_TRANSPARENCY_LATERAL}
       ${PUBLIC_POLICY_TRANSPARENCY_LATERAL}
       ${PUBLIC_SERVICE_COMPARISON_LATERAL}
       ${PUBLIC_LEGAL_COOKIE_FINDINGS_LATERAL}
       ${PUBLIC_PROVIDER_CATALOG_VERSION_LATERAL}
       ${PUBLIC_FIRST_ENTRY_POLICY_ACCESS_LATERAL}
       ${PUBLIC_INTERNAL_AUDIT_LATERAL}
       WHERE domains.hostname = $1`,
      [hostname, targetPath, normalizedTargetUrl],
    );
    const row = result.rows[0];
    if (!row) return null;

    const report = row.report_id ? parsePublicScanReport(row) : null;
    const snapshot: PublicDomainSnapshot = {
      hostname: requireString(row.hostname),
      enrollment: parseEnrollment(row.enrollment),
      profileVersion: parseProfileVersion(row.profile_version),
      optedOut: row.opted_out_at !== null,
      activeJobId: row.active_job_id ? requireString(row.active_job_id) : null,
      activeProgress: parsePublicAuditProgress(row.active_progress),
      lastReport: report,
      lastFailure: parsePublicScanFailure(row),
    };
    if (!resolveAlias || targetUrl !== undefined || !report) return snapshot;
    const redirect = readGrumphyaRedirect(report, hostname);
    if (!redirect) return snapshot;
    const canonicalSnapshot = await this.readPublicDomainSnapshot(redirect.canonicalHostname);
    if (canonicalSnapshot) {
      return {
        ...canonicalSnapshot,
        hostname,
        hostnameResolution: redirect,
      };
    }
    return {
      ...snapshot,
      lastReport: null,
      hostnameResolution: redirect,
    };
  }

  async readPublicScanJobSnapshot(hostname: string, jobId: string): Promise<PublicScanJobSnapshot | null> {
    const result = await this.pool.query<Record<string, unknown>>(
      `SELECT jobs.id AS job_id, jobs.state, jobs.progress_json,
         jobs.public_error_code AS last_failure_code,
         jobs.failure_diagnostic AS last_failure_diagnostic,
         jobs.finished_at AS last_failure_at,
         reports.id AS report_id
       FROM public.ds_scan_jobs AS jobs
       INNER JOIN public.ds_domains AS domains ON domains.hostname = jobs.hostname
         AND domains.opted_out_at IS NULL
       LEFT JOIN public.ds_scan_runs AS reports ON reports.job_id = jobs.id
         AND reports.hostname = jobs.hostname
         AND reports.profile_version = jobs.profile_version
       WHERE jobs.id = $1::uuid AND jobs.hostname = $2
         AND jobs.profile_version = 'domain-v5' AND jobs.trigger = 'requested'
       LIMIT 1`,
      [jobId, hostname],
    );
    const row = result.rows[0];
    if (!row) return null;
    const state = parseOneOf(row.state, ["queued", "running", "completed", "failed"] as const);
    const lastFailure = state === "failed" ? parsePublicScanFailure(row) : null;
    if (state === "failed" && !lastFailure) throw new Error("public_scan_job_failure_missing");
    return {
      jobId: requireString(row.job_id),
      state,
      progress: parsePublicAuditProgress(row.progress_json),
      reportId: row.report_id ? requireString(row.report_id) : null,
      lastFailure: lastFailure ?? null,
    };
  }

  async readPublicReport(reportId: string): Promise<PublicScanReport | null> {
    return this.publicReports.readById(reportId);
  }

  async readPublicReportHistory(
    hostname: string,
    limit: number,
  ): Promise<PublicScanReport[]> {
    return this.publicReports.readHistory(hostname, limit);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async ensureDomain(
    hostname: string,
    enrollment: ScanEnrollment,
    profileVersion: string,
  ): Promise<void> {
    return this.admissions.ensureDomain(hostname, enrollment, profileVersion);
  }

  async ensureFreshScan(input: EnsureScanInput): Promise<EnsureScanResult> {
    return this.admissions.ensureFreshScan(input);
  }

  async requestOnDemandScan(hostname: string, targetUrl?: string): Promise<EnsureScanResult> {
    return this.admissions.requestOnDemandScan(hostname, targetUrl);
  }

  async requestOnDemandTargetScan(hostname: string, targetUrl: string): Promise<EnsureScanResult> {
    return this.admissions.requestOnDemandTargetScan(hostname, targetUrl);
  }

  async claimNextScan(
    now: Date,
    leaseDurationMs: number,
  ): Promise<ClaimedScanJob | null> {
    return this.jobLeases.claimNextScan(now, leaseDurationMs);
  }

  async recoverExpiredLeases(now: Date, maxAttempts: number): Promise<number> {
    return this.jobLeases.recoverExpiredLeases(now, maxAttempts);
  }

  async renewScanLease(
    jobId: string,
    leaseToken: string,
    now: Date,
    leaseDurationMs: number,
  ): Promise<boolean> {
    return this.jobLeases.renewScanLease(jobId, leaseToken, now, leaseDurationMs);
  }

  async failScan(
    jobId: string,
    leaseToken: string,
    failureCode: ScanFailureCode,
    maxAttempts: number,
    diagnostic: ScanFailureDiagnostic | null = null,
  ): Promise<ScanFailureDisposition> {
    return this.jobLeases.failScan(jobId, leaseToken, failureCode, maxAttempts, diagnostic);
  }

  async completeScan(input: ScanRunInput): Promise<string> {
    return this.reportWriter.completeScan(input);
  }
}

function readGrumphyaRedirect(
  report: PublicScanReport,
  requestedHostname: string,
): NonNullable<PublicDomainSnapshot["hostnameResolution"]> | null {
  if (report.expiresAt.getTime() <= Date.now()) return null;
  const check = report.checks.find((item) =>
    item.controlId === "DS-HTTP-01" && item.method === "GET",
  );
  const evidence = check?.evidence;
  if (
    !evidence ||
    evidence.requestedHostname !== requestedHostname ||
    evidence.canonicalHostname !== evidence.finalHostname ||
    evidence.redirectFromHostname !== requestedHostname ||
    evidence.redirectToHostname !== evidence.canonicalHostname ||
    (evidence.redirectStatusCode !== 301 && evidence.redirectStatusCode !== 308) ||
    typeof evidence.finalHostname !== "string" ||
    typeof evidence.redirectFromHostname !== "string" ||
    typeof evidence.redirectToHostname !== "string" ||
    typeof evidence.canonicalHostname !== "string" ||
    typeof evidence.statusCode !== "number" ||
    evidence.statusCode < 100 || evidence.statusCode > 599 ||
    evidence.finalHostname === requestedHostname
  ) return null;
  return {
    observedReportId: report.id,
    requestedHostname,
    canonicalHostname: evidence.canonicalHostname,
    statusCode: evidence.redirectStatusCode,
    responseStatusCode: evidence.statusCode as number,
    fromHostname: evidence.redirectFromHostname,
    toHostname: evidence.redirectToHostname,
  };
}
