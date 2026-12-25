import type { Pool } from "pg";
import {
  assessPrivacy,
  assessProcessorTransparency,
  evaluateVerdict,
  parseFirstEntryPolicyAccess,
  parseInternalAuditPublicSummary,
  parseInternalAuditDiagnostic,
  parseLegalCookieFindings,
  parsePrivacyAssessment,
  parseProcessorTransparencyAssessment,
  parsePublicPolicyTransparencyAssessment,
  parsePublicServiceComparison,
  sanitizeScanObservations,
  toInternalAuditPublicSummary,
  withoutPublicAuditV2OnlyEvidence,
} from "@desarrolloseguro/core";
import { ScanLeaseLostError } from "./scan-job-lease-store.js";
import { getScanEvidenceRejectionDiagnostic } from "./scan-evidence-rejection-diagnostic.js";
import type { ScanRunInput } from "./scan-store.js";
import {
  INTERNAL_AUDIT_DIAGNOSTIC_POLICY_VERSION,
  parsePersistedInternalAuditDiagnostic,
} from "./internal-audit-diagnostic-persistence.js";

/** Persists the final report through the existing atomic PostgreSQL function. */
export class PostgresScanReportWriter {
  constructor(private readonly pool: Pool) {}

  async completeScan(input: ScanRunInput): Promise<string> {
    const sanitized = sanitizeScanObservations(
      input.hostname,
      input.profileVersion,
      input.scope,
      input.checks,
    );
    const observations = { ...sanitized, checks: withoutPublicAuditV2OnlyEvidence(sanitized.checks) };
    if (evaluateVerdict(observations.checks) !== input.verdict) {
      throw new Error("scan_verdict_does_not_match_checks");
    }
    const privacyAssessment = input.privacyAssessment == null
      ? assessPrivacy({ criteria: [] })
      : parsePrivacyAssessment(input.privacyAssessment);
    if (!privacyAssessment) throw new Error("invalid_privacy_assessment");
    let processorTransparencyAssessment = input.processorTransparencyAssessment == null
      ? null
      : parseProcessorTransparencyAssessment(input.processorTransparencyAssessment);
    if ((input.hostname === "grumphya.com" || input.hostname === "desarrolloseguro.org") && processorTransparencyAssessment === null) {
      processorTransparencyAssessment = assessProcessorTransparency({ status: "auditor_error" });
    }
    const internalAuditSummary = input.hostname === "grumphya.com"
      ? parseInternalAuditPublicSummary(input.internalAuditSummary ?? toInternalAuditPublicSummary(null))
      : null;
    if (input.hostname === "grumphya.com" && !internalAuditSummary ||
        input.hostname !== "grumphya.com" && input.internalAuditSummary != null) {
      throw new Error("invalid_internal_audit_public_summary");
    }
    const rawInternalAuditDiagnostic = input.internalAuditDiagnostic;
    const internalAuditDiagnostic = rawInternalAuditDiagnostic == null
      ? null
      : parsePersistedInternalAuditDiagnostic(rawInternalAuditDiagnostic) ?? (() => {
          const parsed = parseInternalAuditDiagnostic(rawInternalAuditDiagnostic);
          return parsed ? { policyVersion: INTERNAL_AUDIT_DIAGNOSTIC_POLICY_VERSION, ...parsed } : null;
        })();
    if (rawInternalAuditDiagnostic != null && !internalAuditDiagnostic ||
        input.hostname !== "grumphya.com" && internalAuditDiagnostic !== null) {
      throw new Error("invalid_internal_audit_diagnostic");
    }
    if (!new Set(["grumphya.com", "desarrolloseguro.org"]).has(input.hostname) && processorTransparencyAssessment ||
        input.processorTransparencyAssessment != null && !processorTransparencyAssessment) {
      throw new Error("invalid_processor_transparency_assessment");
    }
    const publicPolicyTransparencyAssessment = input.publicPolicyTransparencyAssessment == null
      ? null
      : parsePublicPolicyTransparencyAssessment(input.publicPolicyTransparencyAssessment);
    if (input.publicPolicyTransparencyAssessment != null && !publicPolicyTransparencyAssessment) {
      throw new Error("invalid_public_policy_assessment");
    }
    const publicServiceComparison = input.publicServiceComparison == null
      ? null
      : parsePublicServiceComparison(input.publicServiceComparison);
    if (input.publicServiceComparison != null && !publicServiceComparison) {
      throw new Error("invalid_public_service_comparison");
    }
    if (input.providerCatalogVersion != null && !/^[a-f0-9]{64}$/u.test(input.providerCatalogVersion)) {
      throw new Error("invalid_provider_catalog_version");
    }
    const firstEntryPolicyAccess = input.firstEntryPolicyAccess == null
      ? null
      : parseFirstEntryPolicyAccess(input.firstEntryPolicyAccess);
    if (input.firstEntryPolicyAccess != null && !firstEntryPolicyAccess) {
      throw new Error("invalid_first_entry_policy_access");
    }
    const legalCookieFindings = input.legalCookieFindings == null
      ? []
      : parseLegalCookieFindings(input.legalCookieFindings);
    if (input.legalCookieFindings != null && !legalCookieFindings) {
      throw new Error("invalid_legal_cookie_findings");
    }
    try {
      const result = await this.pool.query<{ ds_complete_scan: string }>(
        `SELECT ds_complete_scan_with_provider_catalog(
          $1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb,
          $10::jsonb, $11::jsonb, $12::jsonb, $13::jsonb, $14::jsonb, $15::jsonb, $16, $17::jsonb, $18::jsonb
        ) AS ds_complete_scan`,
        [
          input.jobId,
          input.leaseToken,
          input.completedAt,
          input.scannerVersion,
          input.startedAt,
          input.verdict,
          JSON.stringify(observations.scope),
          JSON.stringify(observations.checks),
          JSON.stringify(input.metrics),
          JSON.stringify(privacyAssessment),
          processorTransparencyAssessment === null ? null : JSON.stringify(processorTransparencyAssessment),
          internalAuditSummary === null ? null : JSON.stringify(internalAuditSummary),
          publicPolicyTransparencyAssessment === null ? null : JSON.stringify(publicPolicyTransparencyAssessment),
          publicServiceComparison === null ? null : JSON.stringify(publicServiceComparison),
          JSON.stringify(legalCookieFindings),
          input.providerCatalogVersion ?? null,
          firstEntryPolicyAccess === null ? null : JSON.stringify(firstEntryPolicyAccess),
          internalAuditDiagnostic === null ? null : JSON.stringify(internalAuditDiagnostic),
        ],
      );
      const runId = result.rows[0]?.ds_complete_scan;
      if (!runId) throw new Error("scan_run_insert_failed");
      return runId;
    } catch (error) {
      if (error instanceof Error && error.message.includes("scan_lease_lost")) {
        throw new ScanLeaseLostError();
      }
      if (error instanceof Error && error.message === "scan_evidence_invalid") {
        const scanFailureDiagnostic = getScanEvidenceRejectionDiagnostic(error);
        if (scanFailureDiagnostic) {
          throw Object.assign(new Error("scan_evidence_invalid"), { scanFailureDiagnostic });
        }
      }
      throw error;
    }
  }
}
