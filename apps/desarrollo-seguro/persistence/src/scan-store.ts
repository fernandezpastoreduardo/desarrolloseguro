import type { Pool } from "pg";
import {
  PostgresPublicScanReportReader,
} from "./public-scan-report-reader.js";
import { PostgresReportBadgeStore, type ReportBadgeRecord, type ReportBadgeVerification } from "./report-badge-store.js";
import type { ClaimedScanJob, ScanFailureDisposition, ScanTrigger } from "./scan-job-lease-contract.js";
import { PostgresScanJobLeaseStore } from "./scan-job-lease-store.js";
import { PostgresScanAdmissionStore } from "./scan-admission-store.js";
import { PostgresScanReportWriter } from "./scan-report-writer.js";
import { PostgresPublicScanJobReader } from "./public-scan-job-reader.js";
import { PostgresPublicScanDomainReader } from "./public-scan-domain-reader.js";
import { PublicScanDomainResolver } from "./public-scan-domain-resolution.js";
import type { EnsureScanInput, EnsureScanResult, ScanEnrollment } from "./scan-admission-contract.js";
export type { EnsureScanInput, EnsureScanResult, ScanEnrollment } from "./scan-admission-contract.js";
export { ScanLeaseLostError } from "./scan-job-lease-store.js";
export {
  assertCanonicalScanHostname,
  SCAN_HOSTNAME_ERROR_CODES,
  ScanHostnameError,
  type ScanHostnameErrorCode,
} from "./scan-hostname.js";
export type { ClaimedScanJob, ScanFailureDisposition, ScanTrigger } from "./scan-job-lease-contract.js";
import type { PublicBetaCertification } from "./public-beta-certification-reader.js";
import {
  PUBLIC_SCAN_SEVERITIES,
  parsePublicScanReport,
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
  type PublicAuditProgress,
  type FirstEntryPolicyAccess,
  type PublicServiceDeclarationEvidence,
  type ScanFailureDiagnostic,
} from "@desarrolloseguro/core";
import type { ScanFailureCode } from "@desarrolloseguro/core";
import type { InternalAuditDiagnostic } from "@desarrolloseguro/core";
import type { PersistedInternalAuditDiagnostic } from "./internal-audit-diagnostic-persistence.js";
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
  internalAuditDiagnostic?: PersistedInternalAuditDiagnostic | null;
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
  internalAuditDiagnostic?: InternalAuditDiagnostic | PersistedInternalAuditDiagnostic | null;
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
  private readonly publicScanJobs: PostgresPublicScanJobReader;
  private readonly publicScanDomains: PostgresPublicScanDomainReader;
  private readonly publicScanDomainResolver: PublicScanDomainResolver;

  constructor(private readonly pool: Pool) {
    this.publicReports = new PostgresPublicScanReportReader(pool, parsePublicScanReport);
    this.reportBadges = new PostgresReportBadgeStore(pool);
    this.jobLeases = new PostgresScanJobLeaseStore(pool);
    this.admissions = new PostgresScanAdmissionStore(pool);
    this.reportWriter = new PostgresScanReportWriter(pool);
    this.publicScanJobs = new PostgresPublicScanJobReader(pool);
    this.publicScanDomains = new PostgresPublicScanDomainReader(pool, parsePublicScanReport);
    this.publicScanDomainResolver = new PublicScanDomainResolver((hostname, targetPath, targetUrl) =>
      this.publicScanDomains.read(hostname, targetPath, targetUrl),
    );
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

  async revokeReportBadgesByHostnames(input: { hostnames: string[]; at: Date }): Promise<number> {
    return this.reportBadges.revokeReportBadgesByHostnames(input);
  }

  async revokeReportBadge(input: { hostname: string; reportId: string; tokenHash: string; at: Date }): Promise<boolean> {
    return this.reportBadges.revokeReportBadge(input);
  }

  async readPublicDomainSnapshot(
    hostname: string,
    targetUrl?: string,
    resolveAlias = true,
  ): Promise<PublicDomainSnapshot | null> {
    return this.publicScanDomainResolver.read(hostname, targetUrl, resolveAlias);
  }

  async readPublicScanJobSnapshot(hostname: string, jobId: string): Promise<PublicScanJobSnapshot | null> {
    return this.publicScanJobs.read(hostname, jobId);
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
