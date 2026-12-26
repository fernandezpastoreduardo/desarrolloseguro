import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assessPublicServiceComparison,
  assessDevelopmentSecurityProcessorRegistry,
  assessFirstEntryPolicyAccess,
  INTERNAL_AUDIT_CRITERIA,
  SCAN_FAILURE_DIAGNOSTIC_CODES,
  SCAN_FAILURE_DIAGNOSTIC_STAGES,
  type FirstEntryPolicyAccess,
  type InternalAuditPublicSummary,
} from "@desarrolloseguro/core";
import {
  PostgresScanStore,
  ScanLeaseLostError,
  type ClaimedScanJob,
  type ScanCheck,
} from "./scan-store.js";
import { runDevelopmentSecurityMigrations } from "./run-migrations.js";
import { isSafePostgresTestTarget } from "./postgres-test-safety.js";
import { PostgresProviderCatalogStore } from "./provider-catalog-store.js";
import { getScanEvidenceRejectionDiagnostic } from "./scan-evidence-rejection-diagnostic.js";

const DOMAIN_V5_PERFORMANCE_CONTRACT = JSON.parse(readFileSync(
  new URL("../../test-fixtures/domain-v5-performance-contract.json", import.meta.url),
  "utf8",
)) as {
  targetPath: string;
  complete: { submittedStatus: string; evidence: Record<string, number | string | boolean>; expectedStatus: string };
  partial: {
    submittedStatus: string;
    evidence: Record<string, number | string | boolean>;
    expectedStatus: string;
    expectedAbsent: string[];
    expectedPresent: string[];
  };
  invalid: Array<{ id: string; evidence: Record<string, number | string> }>;
};

const TEST_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const TEST_POSTGRES_ISOLATED = process.env.DS_TEST_POSTGRES_ISOLATED;
const TEST_HOSTNAME = "sample.example.net";
const TEST_PROFILE = "controls-v1";
const TEST_SCANNER = "scanner-test-version";
const TEST_NOW = new Date();
const TEST_START = new Date(TEST_NOW.getTime() - 60_000);
const TEST_LEASE_MS = 30_000;
const MAX_ATTEMPTS = 2;

const describePostgres = isSafePostgresTestTarget(
  TEST_DATABASE_URL,
  TEST_POSTGRES_ISOLATED,
)
  ? describe
  : describe.skip;

describePostgres.sequential("PostgresScanStore", () => {
  let pool: Pool;
  let store: PostgresScanStore;

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) return;
    pool = new Pool({ connectionString: TEST_DATABASE_URL });
    store = new PostgresScanStore(pool);
    await runDevelopmentSecurityMigrations(pool);
  });

  beforeEach(async () => {
    if (!pool) return;
    await pool.query(
      `TRUNCATE ds_scan_metrics, ds_check_results, ds_scan_runs,
       ds_scan_jobs, ds_domains, ds_scan_provider_catalog_versions,
       ds_provider_catalog_active, ds_provider_catalog_refresh_runs, ds_report_badges CASCADE`,
    );
    await store.ensureDomain(TEST_HOSTNAME, "monitored", TEST_PROFILE);
    await pool.query(
      "UPDATE ds_scan_admission_epoch SET allow_fresh_report_refresh = false WHERE singleton IS TRUE",
    );
  });

  afterEach(async () => {
    if (!pool) return;
    await pool.query(
      "UPDATE ds_scan_admission_epoch SET allow_fresh_report_refresh = false WHERE singleton IS TRUE",
    );
  });

  it("registers domain-v5 and atomically clears the target URL on all terminal paths", async () => {
    const result = await pool.query<{
      control_count: number;
      claim_definition: string;
      complete_definition: string;
      fail_definition: string;
      recover_definition: string;
    }>(
      `SELECT
         (SELECT count(*)::integer FROM public.ds_profile_controls WHERE profile_version = 'domain-v5') AS control_count,
         pg_get_functiondef('public.ds_claim_next_scan(integer)'::regprocedure) AS claim_definition,
         pg_get_functiondef('public.ds_complete_scan(uuid,uuid,timestamptz,text,timestamptz,text,jsonb,jsonb,jsonb)'::regprocedure) AS complete_definition,
         pg_get_functiondef('public.ds_fail_scan(uuid,uuid,text,integer,jsonb)'::regprocedure) AS fail_definition,
         pg_get_functiondef('public.ds_recover_expired_scan_leases(integer)'::regprocedure) AS recover_definition`,
    );
    const definitions = result.rows[0];
    expect(definitions?.control_count).toBeGreaterThan(0);
    expect(definitions?.claim_definition).toContain("target_url text");
    expect(definitions?.complete_definition).toContain("public_error_code = NULL, target_url = NULL");
    expect(definitions?.fail_definition).toContain("target_url = CASE WHEN next_state = 'failed' THEN NULL ELSE target_url END");
    expect(definitions?.recover_definition).toContain("target_url = CASE WHEN attempts >= p_max_attempts THEN NULL ELSE target_url END");
  });

  it("keeps check payload SQL failures separated into bounded diagnostic codes", async () => {
    const result = await pool.query<{ definition: string }>(
      "SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure) AS definition",
    );
    const definition = result.rows[0]?.definition ?? "";

    for (const code of [
      "scan_check_required_invalid",
      "scan_check_severity_not_allowlisted",
      "scan_check_summary_not_allowlisted",
      "scan_check_limitation_not_allowlisted",
      "scan_check_evidence_payload_not_allowlisted",
      "scan_check_evidence_size_exceeded",
    ]) {
      expect(definition).toContain(code);
    }
    expect(definition).not.toContain("scan_check_payload_not_allowlisted");
  });

  it("keeps the performance summary helper private and grants it to a provisioned worker", async () => {
    const result = await pool.query<{
      public_execute: boolean;
      worker_exists: boolean;
      worker_execute: boolean;
    }>(
      `SELECT
         EXISTS (
           SELECT 1
           FROM aclexplode(COALESCE(helper.proacl, acldefault('f', helper.proowner))) AS privilege
           WHERE privilege.grantee = 0 AND privilege.privilege_type = 'EXECUTE'
         ) AS public_execute,
         EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ds_worker') AS worker_exists,
         CASE
           WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ds_worker')
             THEN has_function_privilege(
               'ds_worker',
               'public.ds_domain_v5_performance_profile_summary(jsonb,text)',
               'EXECUTE'
             )
           ELSE false
         END AS worker_execute
       FROM pg_proc AS helper
       WHERE helper.oid = 'public.ds_domain_v5_performance_profile_summary(jsonb,text)'::regprocedure`,
    );

    expect(result.rows[0]?.public_execute).toBe(false);
    if (result.rows[0]?.worker_exists) {
      expect(result.rows[0]?.worker_execute).toBe(true);
    }
  });

  it("keeps Chromium privacy summary rules enabled for domain-v5", async () => {
    const result = await pool.query<{ definition: string }>(
      "SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure) AS definition",
    );
    const definition = result.rows[0]?.definition ?? "";
    expect(definition).toContain("run_profile_version IN ('domain-v4', 'domain-v5')");
    expect(definition).toContain("NEW.control_id = 'DS-PRIV-06'");
    expect(definition).toContain("run_profile_version = 'domain-v5'");
    expect(definition).toContain("NOT run_scope @> jsonb_build_array(NEW.target_path)");
  });

  it("accepts first-entry policy evidence linked from an informational notice", async () => {
    const policyLinkVisit = {
      status: "evaluated",
      link: { hostname: "example.org", path: "/privacy", kind: "privacy" },
      documentAccess: "accessible",
      navigationStartedAtMs: 20,
      beforeNavigation: {
        capturedAtMs: 10,
        cookies: [],
        storageKeys: [],
        cookieReadComplete: true,
        storageReadComplete: true,
      },
      afterNavigation: {
        capturedAtMs: 30,
        cookies: [],
        storageKeys: [],
        cookieReadComplete: true,
        storageReadComplete: true,
      },
    } as const;
    const assessments = [
      {
        policyVersion: "first-entry-policy-access-v1",
        status: "pass",
        reasonCode: "information_notice_link_accessible_without_consent",
        consentPromptDetected: false,
        thirdPartyCookieDetected: false,
        nonEssentialThirdPartyStorageDetected: false,
        linkLocation: "information_notice",
        link: { hostname: "example.org", path: "/privacy", kind: "privacy" },
        documentAccess: "accessible",
        policyLinkVisit,
      },
      {
        policyVersion: "first-entry-policy-access-v1",
        status: "fail",
        reasonCode: "information_notice_insufficient_with_third_party_cookies",
        consentPromptDetected: false,
        thirdPartyCookieDetected: true,
        nonEssentialThirdPartyStorageDetected: true,
        linkLocation: "information_notice",
        link: { hostname: "example.org", path: "/privacy", kind: "privacy" },
        documentAccess: "accessible",
      },
    ];

    const result = await pool.query<{ valid: boolean }>(
      "SELECT public.ds_valid_first_entry_policy_access($1::jsonb) AS valid",
      [JSON.stringify(assessments[0])],
    );
    const insufficient = await pool.query<{ valid: boolean }>(
      "SELECT public.ds_valid_first_entry_policy_access($1::jsonb) AS valid",
      [JSON.stringify(assessments[1])],
    );
    const malformedVisit = await pool.query<{ valid: boolean }>(
      "SELECT public.ds_valid_first_entry_policy_access($1::jsonb) AS valid",
      [JSON.stringify({ ...assessments[0], policyLinkVisit: { ...policyLinkVisit, afterNavigation: null } })],
    );

    expect(result.rows[0]?.valid).toBe(true);
    expect(insufficient.rows[0]?.valid).toBe(true);
    expect(malformedVisit.rows[0]?.valid).toBe(false);
  });

  it("persists domain-v4 first-entry snapshots and transport-failure summaries together", async () => {
    const link = { hostname: TEST_HOSTNAME, path: "/privacy", kind: "privacy" } as const;
    const assessment: FirstEntryPolicyAccess = {
      ...assessFirstEntryPolicyAccess({
        consentPromptDetected: false,
        thirdPartyCookieDetected: false,
        nonEssentialThirdPartyStorageDetected: false,
        consentComponentLink: null,
        informationNoticeLink: link,
        footerLink: null,
        componentLinkDocumentAccess: "not_checked",
        informationNoticeDocumentAccess: "accessible",
        footerLinkDocumentAccess: "not_checked",
      }),
      policyLinkVisit: {
        status: "evaluated",
        link,
        documentAccess: "accessible",
        navigationStartedAtMs: 20,
        beforeNavigation: {
          capturedAtMs: 10,
          cookies: [],
          storageKeys: [],
          cookieReadComplete: true,
          storageReadComplete: true,
        },
        afterNavigation: {
          capturedAtMs: 30,
          cookies: [],
          storageKeys: [],
          cookieReadComplete: true,
          storageReadComplete: true,
        },
      },
    };
    await store.ensureFreshScan({ hostname: TEST_HOSTNAME, profileVersion: "domain-v4", trigger: "requested" });
    const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    if (!job) throw new Error("expected_claimed_first_entry_policy_scan");
    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname: TEST_HOSTNAME,
      profileVersion: "domain-v4",
      scannerVersion: TEST_SCANNER,
      startedAt: TEST_START,
      completedAt: TEST_NOW,
      verdict: "inconclusive",
      scope: ["/"],
      checks: [
        ...makeEligibleDomainV3Checks().map((check) => {
          const base = {
            ...check,
            limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v4.",
          };
          if (["DS-HDR-01", "DS-PRIV-05", "DS-PRIV-06", "DS-QUAL-02"].includes(check.controlId)) {
            return {
              ...base,
              status: "unknown" as const,
              evidence: { ...check.evidence, probeErrorCode: "transport_failed" },
            };
          }
          if (check.controlId === "DS-TLS-02") {
            return {
              ...base,
              status: "unknown" as const,
              evidence: { ...check.evidence, tls10ProbeError: "transport_failed" },
            };
          }
          return base;
        }),
        {
          ...CHECK,
          controlId: "DS-PRIV-04",
          method: "GET",
          status: "unknown",
          summary: "El lector no pudo completar esta comprobación: se produjo un error de transporte.",
          limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v4.",
          evidence: {
            inspected: true,
            privacyPolicyLinksFound: 1,
            policyLinksFound: 1,
            sitePrivacyPolicyFetched: true,
            policyPagesFetched: 1,
            policyPagesMissing: 0,
            policyPagesDenied: 0,
            policyRecipientsMentioned: true,
            policyPurposesMentioned: true,
            policyTextBlocked: false,
            policyProbeFailed: true,
            policyLanguageCatalogVersion: "public-policy-language-eea-v1",
            probeErrorCode: "transport_failed",
          },
        },
      ],
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
      firstEntryPolicyAccess: assessment,
    });

    const report = await store.readPublicReport(reportId);
    expect(report?.firstEntryPolicyAccess).toEqual(assessment);
    expect(report).toMatchObject({ profileVersion: "domain-v4", verdict: "inconclusive" });
    expect(report?.checks).toHaveLength(10);
    for (const controlId of ["DS-HDR-01", "DS-PRIV-04", "DS-PRIV-05", "DS-PRIV-06", "DS-QUAL-02"]) {
      expect(report?.checks.find((check) => check.controlId === controlId))
        .toMatchObject({ status: "unknown", summary: "El lector no pudo completar esta comprobación: se produjo un error de transporte." });
    }
    expect(report?.checks.find((check) => check.controlId === "DS-TLS-02")?.summary)
      .toContain("TLS 1.0: se produjo un error de transporte.");
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("persists source-registry processor evidence for desarrolloseguro.org", async () => {
    const hostname = "desarrolloseguro.org";
    await store.ensureDomain(hostname, "on_demand", "domain-v3");
    await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
    const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    if (!job) throw new Error("expected_claimed_self_domain_processor_scan");
    const processorTransparencyAssessment = assessDevelopmentSecurityProcessorRegistry({
      deploymentRevision: "a".repeat(40),
      registryRevision: "v1",
      processors: [],
      now: new Date(),
    });
    const publicPolicyTransparencyAssessment = {
      policyVersion: "public-policy-v1",
      status: "pass",
      reasonCode: "disclosure_found",
      evidence: {
        linksFound: 1,
        pagesInspected: 1,
        unavailablePages: 0,
        accessDeniedPages: 0,
        providerMentions: 1,
        providersMissingPurpose: 0,
        categories: ["analytics"],
      },
    } satisfies import("@desarrolloseguro/core").PublicPolicyTransparencyAssessment;

    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname,
      profileVersion: "domain-v3",
      scannerVersion: TEST_SCANNER,
      startedAt: new Date(Date.now() - 1_000),
      completedAt: new Date(),
      verdict: "pass",
      scope: ["/"],
      checks: makeEligibleDomainV3Checks(),
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
      processorTransparencyAssessment,
      publicPolicyTransparencyAssessment,
    });

    const report = await store.readPublicReport(reportId);
    expect(report?.hostname).toBe(hostname);
    expect(report?.processorTransparencyAssessment).toEqual(processorTransparencyAssessment);
    expect(report?.publicPolicyTransparencyAssessment).toEqual(publicPolicyTransparencyAssessment);
  });

  it("persists public-policy evidence atomically with a non-client report", async () => {
    const hostname = "policy.example.net";
    await store.ensureDomain(hostname, "on_demand", "domain-v3");
    await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
    const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    if (!job) throw new Error("expected_claimed_public_policy_scan");
    const assessment = {
      policyVersion: "public-policy-v1",
      status: "pass",
      reasonCode: "disclosure_found",
      evidence: {
        linksFound: 2,
        pagesInspected: 2,
        unavailablePages: 0,
        accessDeniedPages: 0,
        providerMentions: 2,
        providersMissingPurpose: 0,
        categories: ["analytics", "advertising"],
      },
    } satisfies import("@desarrolloseguro/core").PublicPolicyTransparencyAssessment;
    const siteSource = {
      sourceId: "site-policy",
      version: "scan-1",
      title: "Privacy notice",
      url: "https://policy.example.net/privacy",
      capturedAt: new Date().toISOString(),
      excerpt: "The site says it does not send idea text to OpenAI.",
      documentKind: "privacy",
      sourceKind: "audited_site",
    } as const;
    const providerSource = {
      sourceId: "openai-data-controls",
      version: "catalog-1",
      title: "API data controls",
      url: "https://developers.openai.com/api/docs/guides/your-data",
      capturedAt: new Date().toISOString(),
      excerpt: "OpenAI documents processing submitted API content.",
      documentKind: "service",
      sourceKind: "provider_official",
    } as const;
    const serviceComparison = {
      policyVersion: "public-service-comparison-v1",
      status: "fail",
      reasonCode: "provider_documentation_contradiction",
      items: [{
        providerId: "openai-api",
        observation: "declared",
        observedDomains: [],
        declaredPurposes: ["ai_processing"],
      }],
      providerDocumentation: [{
        providerId: "openai-api",
        status: "contradiction_confirmed",
        reasonCode: "opposing_explicit_statements",
        comparisons: [{
          factId: "provider_receives_content",
          siteStatement: siteSource,
          siteValue: false,
          providerFact: providerSource,
          providerValue: true,
          relation: "opposes",
        }],
      }],
    } satisfies import("@desarrolloseguro/core").PublicServiceComparison;
    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname,
      profileVersion: "domain-v3",
      scannerVersion: TEST_SCANNER,
      startedAt: new Date(Date.now() - 1_000),
      completedAt: new Date(),
      verdict: "pass",
      scope: ["/"],
      checks: makeEligibleDomainV3Checks(),
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
      publicPolicyTransparencyAssessment: assessment,
      publicServiceComparison: serviceComparison,
    });

    const report = await store.readPublicReport(reportId);
    expect(report?.publicPolicyTransparencyAssessment).toEqual(assessment);
    expect(report?.publicServiceComparison).toEqual(serviceComparison);
    const persisted = await pool.query<{ assessment_json: unknown }>(
      "SELECT assessment_json FROM ds_scan_public_policy_transparency WHERE run_id = $1",
      [reportId],
    );
    expect(persisted.rows[0]?.assessment_json).toEqual(assessment);
    const persistedComparison = await pool.query<{ comparison_json: unknown }>(
      "SELECT comparison_json FROM ds_scan_public_service_comparisons WHERE run_id = $1",
      [reportId],
    );
    expect(persistedComparison.rows[0]?.comparison_json).toEqual(serviceComparison);
  });

  it("persists observed services when public-policy inspection is incomplete", async () => {
    const hostname = "partial-policy.example.net";
    await store.ensureDomain(hostname, "on_demand", "domain-v3");
    await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
    const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    if (!job) throw new Error("expected_claimed_partial_policy_scan");
    const serviceComparison = assessPublicServiceComparison({
      observed: [{ providerId: "google-analytics", domain: "www.google-analytics.com" }],
      declared: [],
      policyStatus: "unknown",
    });

    expect(serviceComparison).toMatchObject({
      status: "unknown",
      reasonCode: "auditor_error",
      items: [{ providerId: "google-analytics", observation: "observed" }],
    });
    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname,
      profileVersion: "domain-v3",
      scannerVersion: TEST_SCANNER,
      startedAt: new Date(Date.now() - 1_000),
      completedAt: new Date(),
      verdict: "pass",
      scope: ["/"],
      checks: makeEligibleDomainV3Checks(),
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
      publicServiceComparison: serviceComparison,
    });

    expect((await store.readPublicReport(reportId))?.publicServiceComparison).toEqual(serviceComparison);
  });

  it("pins each report to the active provider catalog version", async () => {
    const catalog = new PostgresProviderCatalogStore(pool);
    const scheduledAt = new Date("2026-11-01T02:00:00.000Z");
    expect(await catalog.beginRefresh(scheduledAt)).toBe(true);
    const version = await catalog.activate({
      providerFacts: [{ providerId: "sample-provider", facts: [] }],
      legalRules: [],
      sources: [{
        providerId: "sample-provider",
        documentId: "sample-privacy",
        title: "Sample privacy documentation",
        url: "https://sample-provider.example/privacy",
        status: "fetched",
        sha256: "a".repeat(64),
        checkedAt: "2026-11-01T02:00:00.000Z",
      }],
      scheduledAt,
    });
    expect((await catalog.readActive())?.catalogVersion).toBe(version);

    await store.ensureFreshScan({ hostname: TEST_HOSTNAME, profileVersion: TEST_PROFILE, trigger: "requested" });
    const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    if (!job) throw new Error("expected_claimed_catalog_scan");
    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname: TEST_HOSTNAME,
      profileVersion: TEST_PROFILE,
      scannerVersion: TEST_SCANNER,
      startedAt: TEST_START,
      completedAt: TEST_NOW,
      verdict: "pass",
      scope: ["/"],
      checks: makePassingControls(),
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
      providerCatalogVersion: version,
    });
    expect((await store.readPublicReport(reportId))?.providerCatalogVersion).toBe(version);
    const link = await pool.query<{ catalog_version: string }>(
      "SELECT catalog_version FROM ds_scan_provider_catalog_versions WHERE run_id = $1",
      [reportId],
    );
    expect(link.rows[0]?.catalog_version).toBe(version);
  });

  it("keeps domain enrollment stable when on-demand requests repeat", async () => {
    await store.ensureDomain(TEST_HOSTNAME, "on_demand", "new-profile");
    const result = await pool.query(
      "SELECT enrollment, profile_version FROM ds_domains WHERE hostname = $1",
      [TEST_HOSTNAME],
    );

    expect(result.rows[0]).toEqual({
      enrollment: "monitored",
      profile_version: TEST_PROFILE,
    });
  });

  it("issues report badges only for a matching eligible report and supports binding and revocation", async () => {
    const hostname = "grumphya.com";
    await store.ensureDomain(hostname, "on_demand", "domain-v3");
    await store.ensureFreshScan({
      hostname,
      profileVersion: "domain-v3",
      trigger: "requested",
    });
    const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    if (!job) throw new Error("expected_claimed_badge_test_scan");
    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname,
      profileVersion: "domain-v3",
      scannerVersion: "test",
      startedAt: new Date(Date.now() - 1000),
      completedAt: new Date(),
      verdict: "pass",
      scope: ["/"],
      checks: makeEligibleDomainV3Checks(),
      metrics: {
        requestsCount: 0,
        bytesCount: 0,
        durationMs: 1,
        pagesCount: 0,
      },
    });
    const tokenHash = "a".repeat(64);

    await expect(store.issueReportBadge({ hostname, reportId, tokenHash })).resolves.toBe(true);
    await expect(store.issueReportBadge({ hostname: "other.example", reportId, tokenHash: "b".repeat(64) })).resolves.toBe(false);
    await expect(store.verifyReportBadge({ hostname: "other.example", reportId, tokenHash, at: new Date() })).resolves.toBe("redirect_not_valid");
    await expect(store.verifyReportBadge({ hostname, reportId, tokenHash, at: new Date() })).resolves.toBe("verified");
    await expect(store.verifyReportBadge({ hostname, reportId, tokenHash: "0".repeat(64), at: new Date() })).resolves.toBe("badge_expired");
    await expect(store.revokeReportBadge({ hostname, reportId, tokenHash, at: new Date() })).resolves.toBe(true);
    await expect(store.verifyReportBadge({ hostname, reportId, tokenHash, at: new Date() })).resolves.toBe("badge_revoked");
  });

  describe("report badge validity", () => {
    const hostname = "badge-validity.example.net";
    const tokenHash = "9".repeat(64);

    const certify = async (completedAt: Date): Promise<string> => {
      await store.ensureDomain(hostname, "on_demand", "domain-v3");
      await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
      const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
      if (!job) throw new Error("expected_claimed_badge_validity_scan");
      const reportId = await store.completeScan({
        jobId: job.id,
        leaseToken: job.leaseToken,
        hostname,
        profileVersion: "domain-v3",
        scannerVersion: TEST_SCANNER,
        startedAt: new Date(completedAt.getTime() - 1_000),
        completedAt,
        verdict: "pass",
        scope: ["/"],
        checks: makeEligibleDomainV3Checks(),
        metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
      });
      await pool.query(
        "UPDATE ds_scan_jobs SET queued_at = clock_timestamp() - interval '25 hours' WHERE id = $1",
        [job.id],
      );
      return reportId;
    };

    const issue = async (reportId: string): Promise<void> => {
      await expect(store.issueReportBadge({ hostname, reportId, tokenHash })).resolves.toBe(true);
    };

    const verify = (reportId: string) =>
      store.verifyReportBadge({ hostname, reportId, tokenHash, at: new Date() });

    // Envejece el sello como si hubieran pasado los días indicados.
    const age = async (days: number): Promise<void> => {
      await pool.query(
        "UPDATE ds_report_badges SET issued_at = issued_at - make_interval(days => $1) WHERE token_hash = $2",
        [days, tokenHash],
      );
    };

    it("stays verified 31 days after issuance while the certification is active and fresh", async () => {
      const reportId = await certify(new Date(Date.now() - 60_000));
      await issue(reportId);
      await age(31);

      await expect(verify(reportId)).resolves.toBe("verified");
    });

    it("survives the purge of its issuing report and can still be revoked", async () => {
      const issuingReportId = await certify(new Date(Date.now() - 10 * 60_000));
      await issue(issuingReportId);
      const currentReportId = await certify(new Date(Date.now() - 60_000));
      // Los informes son inmutables por trigger; solo el superusuario de la prueba los envejece.
      const ager = await pool.connect();
      try {
        await ager.query("SET session_replication_role = replica");
        await ager.query(
          `UPDATE ds_scan_runs
           SET started_at = started_at - interval '100 days', completed_at = completed_at - interval '100 days',
               expires_at = expires_at - interval '100 days'
           WHERE id = $1`,
          [issuingReportId],
        );
        await ager.query("SET session_replication_role = origin");
      } finally {
        ager.release();
      }
      await pool.query("SELECT ds_purge_expired_reports(now() - interval '91 days')");
      await expect(pool.query("SELECT 1 FROM ds_scan_runs WHERE id = $1", [issuingReportId]))
        .resolves.toMatchObject({ rowCount: 0 });

      await expect(verify(currentReportId)).resolves.toBe("verified");

      await pool.query("UPDATE ds_beta_certifications SET state = 'suspended' WHERE hostname = $1", [hostname]);
      await expect(verify(currentReportId)).resolves.toBe("report_not_current");
      await pool.query("UPDATE ds_beta_certifications SET state = 'active' WHERE hostname = $1", [hostname]);

      await expect(
        store.revokeReportBadge({ hostname, reportId: issuingReportId, tokenHash, at: new Date() }),
      ).resolves.toBe(true);
      await expect(verify(currentReportId)).resolves.toBe("badge_revoked");
    });

    it("revokes every badge of the given hostnames without knowing tokens or report ids", async () => {
      const insert = async (badgeHostname: string, hash: string) => pool.query(
        "INSERT INTO ds_report_badges(token_hash, hostname, report_id) VALUES ($1, $2, gen_random_uuid())",
        [hash, badgeHostname],
      );
      await insert("grumphya.com", "1".repeat(64));
      await insert("www.grumphya.com", "2".repeat(64));
      await insert("desarrolloseguro.org", "3".repeat(64));
      const hostnames = ["grumphya.com", "www.grumphya.com"];
      // issued_at lleva microsegundos de la base y Date solo milisegundos: en el mismo instante quedaría anterior.
      const at = new Date(Date.now() + 1_000);

      await expect(store.revokeReportBadgesByHostnames({ hostnames, at })).resolves.toBe(2);
      await expect(store.revokeReportBadgesByHostnames({ hostnames, at })).resolves.toBe(0);
      await expect(
        pool.query("SELECT hostname FROM ds_report_badges WHERE revoked_at IS NULL"),
      ).resolves.toMatchObject({ rows: [{ hostname: "desarrolloseguro.org" }] });
    });
  });

  it("round-trips the complete 14-criterion internal audit summary for Grumphya", async () => {
    const hostname = "grumphya.com";
    const criterionIds = Object.keys(INTERNAL_AUDIT_CRITERIA) as Array<keyof typeof INTERNAL_AUDIT_CRITERIA>;
    const internalAuditSummary: InternalAuditPublicSummary = {
      policyVersion: "internal-audit-public-v1",
      status: "complete",
      observedAt: TEST_NOW.toISOString(),
      criteria: criterionIds.map((id) => ({ id, status: "pass" })),
    };
    const internalAuditDiagnostic = {
      status: "completed" as const,
      stage: "complete" as const,
      completedOperations: 7,
      totalOperations: 7,
      summaryStatus: "complete" as const,
    };

    await store.ensureDomain(hostname, "monitored", "domain-v3");
    await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
    const job = await store.claimNextScan(TEST_NOW, TEST_LEASE_MS);
    if (!job) throw new Error("expected_grumphya_internal_audit_scan");

    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname,
      profileVersion: "domain-v3",
      scannerVersion: TEST_SCANNER,
      startedAt: TEST_START,
      completedAt: TEST_NOW,
      verdict: "pass",
      scope: ["/"],
      checks: makeEligibleDomainV3Checks(),
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 1 },
      internalAuditSummary,
      internalAuditDiagnostic,
    });

    const report = await store.readPublicReport(reportId);
    expect(report?.internalAuditSummary).toEqual(internalAuditSummary);
    expect(report?.internalAuditSummary?.criteria).toHaveLength(14);
    expect(report?.internalAuditDiagnostic).toEqual({
      policyVersion: "internal-audit-diagnostic-v1",
      ...internalAuditDiagnostic,
    });
  });

  it("round-trips a failed internal audit diagnostic when no failed operation is known", async () => {
    const hostname = "grumphya.com";
    const criterionIds = Object.keys(INTERNAL_AUDIT_CRITERIA) as Array<keyof typeof INTERNAL_AUDIT_CRITERIA>;
    const internalAuditSummary: InternalAuditPublicSummary = {
      policyVersion: "internal-audit-public-v1",
      status: "review",
      observedAt: TEST_NOW.toISOString(),
      criteria: criterionIds.map((id) => ({ id, status: "unknown" })),
    };
    const internalAuditDiagnostic = {
      status: "failed" as const,
      stage: "runtime" as const,
      counts: { completedOperations: 2, totalOperations: 7 },
      reasonCode: "internal_audit_run_failed" as const,
    };

    await store.ensureDomain(hostname, "monitored", "domain-v3");
    await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
    const job = await store.claimNextScan(TEST_NOW, TEST_LEASE_MS);
    if (!job) throw new Error("expected_grumphya_failed_internal_audit_scan");
    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname,
      profileVersion: "domain-v3",
      scannerVersion: TEST_SCANNER,
      startedAt: TEST_START,
      completedAt: TEST_NOW,
      verdict: "pass",
      scope: ["/"],
      checks: makeEligibleDomainV3Checks(),
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 1 },
      internalAuditSummary,
      internalAuditDiagnostic,
    });

    const report = await store.readPublicReport(reportId);
    expect(report?.internalAuditSummary).toEqual(internalAuditSummary);
    expect(report?.internalAuditSummary?.criteria).toHaveLength(14);
    expect(report?.internalAuditDiagnostic).toEqual({
      policyVersion: "internal-audit-diagnostic-v1",
      ...internalAuditDiagnostic,
    });
  });

  it("accepts a complete diagnostic for three configured resources", async () => {
    const hostname = "grumphya.com";
    const criterionIds = Object.keys(INTERNAL_AUDIT_CRITERIA) as Array<keyof typeof INTERNAL_AUDIT_CRITERIA>;
    const internalAuditSummary: InternalAuditPublicSummary = {
      policyVersion: "internal-audit-public-v1",
      status: "complete",
      observedAt: TEST_NOW.toISOString(),
      criteria: criterionIds.map((id) => ({ id, status: "pass" })),
    };
    const internalAuditDiagnostic = {
      status: "completed" as const,
      stage: "complete" as const,
      completedOperations: 3,
      totalOperations: 3,
      summaryStatus: "complete" as const,
    };
    await store.ensureDomain(hostname, "monitored", "domain-v3");
    await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
    const job = await store.claimNextScan(TEST_NOW, TEST_LEASE_MS);
    if (!job) throw new Error("expected_grumphya_three_operation_scan");
    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname,
      profileVersion: "domain-v3",
      scannerVersion: TEST_SCANNER,
      startedAt: TEST_START,
      completedAt: TEST_NOW,
      verdict: "pass",
      scope: ["/"],
      checks: makeEligibleDomainV3Checks(),
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 1 },
      internalAuditSummary,
      internalAuditDiagnostic,
    });

    const report = await store.readPublicReport(reportId);
    expect(report?.internalAuditDiagnostic).toEqual({
      policyVersion: "internal-audit-diagnostic-v1",
      ...internalAuditDiagnostic,
    });
  });

  it("accepts an unknown configured operation count for transport failure", async () => {
    const hostname = "grumphya.com";
    const criterionIds = Object.keys(INTERNAL_AUDIT_CRITERIA) as Array<keyof typeof INTERNAL_AUDIT_CRITERIA>;
    const internalAuditSummary: InternalAuditPublicSummary = {
      policyVersion: "internal-audit-public-v1",
      status: "review",
      observedAt: TEST_NOW.toISOString(),
      criteria: criterionIds.map((id) => ({ id, status: "unknown" })),
    };
    const internalAuditDiagnostic = {
      status: "transport_failure" as const,
      stage: "transport" as const,
      completedOperations: null,
      totalOperations: null,
      transportFailureCode: "socket_unavailable" as const,
    };
    await store.ensureDomain(hostname, "monitored", "domain-v3");
    await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
    const job = await store.claimNextScan(TEST_NOW, TEST_LEASE_MS);
    if (!job) throw new Error("expected_grumphya_transport_failure_scan");
    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname,
      profileVersion: "domain-v3",
      scannerVersion: TEST_SCANNER,
      startedAt: TEST_START,
      completedAt: TEST_NOW,
      verdict: "pass",
      scope: ["/"],
      checks: makeEligibleDomainV3Checks(),
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 1 },
      internalAuditSummary,
      internalAuditDiagnostic,
    });

    const report = await store.readPublicReport(reportId);
    expect(report?.internalAuditDiagnostic).toEqual({
      policyVersion: "internal-audit-diagnostic-v1",
      ...internalAuditDiagnostic,
    });
  });

  it("rejects internal audit failure diagnostics whose completed count exceeds the configured total", async () => {
    const invalid = await pool.query<{ valid: boolean }>(
      `SELECT public.ds_valid_internal_audit_diagnostic($1::jsonb) AS valid`,
      [JSON.stringify({
        policyVersion: "internal-audit-diagnostic-v1",
        status: "failed",
        stage: "runtime",
        counts: { completedOperations: 3, totalOperations: 2 },
        reasonCode: "internal_audit_run_failed",
      })],
    );
    expect(invalid.rows[0]?.valid).toBe(false);
    const nullableConfiguredCount = await pool.query<{ valid: boolean }>(
      `SELECT public.ds_valid_internal_audit_diagnostic($1::jsonb) AS valid`,
      [JSON.stringify({
        policyVersion: "internal-audit-diagnostic-v1",
        status: "failed",
        stage: "configuration",
        counts: { completedOperations: 0, totalOperations: null },
        reasonCode: "internal_audit_disabled",
      })],
    );
    expect(nullableConfiguredCount.rows[0]?.valid).toBe(true);
    const inventedRuntimeCount = await pool.query<{ valid: boolean }>(
      `SELECT public.ds_valid_internal_audit_diagnostic($1::jsonb) AS valid`,
      [JSON.stringify({
        policyVersion: "internal-audit-diagnostic-v1",
        status: "failed",
        stage: "runtime",
        counts: { completedOperations: 0, totalOperations: null },
        reasonCode: "internal_audit_run_failed",
      })],
    );
    expect(inventedRuntimeCount.rows[0]?.valid).toBe(false);
  });

  it("resolves a fresh www report to the permanent redirect destination and its certified report", async () => {
    const completeDomainReport = async (hostname: string, checks: ScanCheck[]) => {
      await store.ensureDomain(hostname, "on_demand", "domain-v3");
      await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
      const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
      if (!job) throw new Error("expected_claimed_hostname_resolution_scan");
      return store.completeScan({
        jobId: job.id,
        leaseToken: job.leaseToken,
        hostname,
        profileVersion: "domain-v3",
        scannerVersion: TEST_SCANNER,
        startedAt: new Date(Date.now() - 1_000),
        completedAt: new Date(),
        verdict: "pass",
        scope: ["/"],
        checks,
        metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
      });
    };
    const canonicalReportId = await completeDomainReport("grumphya.com", makeEligibleDomainV3Checks());
    const genericHostname = "synthetic.example.net";
    const genericAliasChecks = makeEligibleDomainV3Checks().map((check) =>
      check.controlId === "DS-HTTP-01" && check.method === "GET"
        ? {
            ...check,
            evidence: {
              ...check.evidence,
              requestedHostname: genericHostname,
              finalHostname: `www.${genericHostname}`,
              canonicalHostname: `www.${genericHostname}`,
              redirectStatusCode: 308,
              redirectFromHostname: genericHostname,
              redirectToHostname: `www.${genericHostname}`,
            },
          }
        : check,
    );
    const genericAliasReportId = await completeDomainReport(genericHostname, genericAliasChecks);
    const genericAliasReport = await store.readPublicReport(genericAliasReportId);
    expect(genericAliasReport?.checks.find(({ controlId }) => controlId === "DS-HTTP-01")?.evidence).toMatchObject({
      requestedHostname: genericHostname,
      finalHostname: `www.${genericHostname}`,
      redirectToHostname: `www.${genericHostname}`,
      redirectStatusCode: 308,
    });

    const aliasChecks = makeEligibleDomainV3Checks().map((check) =>
      check.controlId === "DS-HTTP-01" && check.method === "GET"
        ? {
            ...check,
            evidence: {
              ...check.evidence,
              requestedHostname: "www.grumphya.com",
              finalHostname: "grumphya.com",
              canonicalHostname: "grumphya.com",
              redirectStatusCode: 301,
              redirectFromHostname: "www.grumphya.com",
              redirectToHostname: "grumphya.com",
            },
          }
        : check,
    );
    const aliasReportId = await completeDomainReport("www.grumphya.com", aliasChecks);

    await expect(store.resolveCanonicalHostname("www.grumphya.com")).resolves.toBe("grumphya.com");
    const snapshot = await store.readPublicDomainSnapshot("www.grumphya.com");
    expect(snapshot?.hostnameResolution).toMatchObject({
      observedReportId: aliasReportId,
      requestedHostname: "www.grumphya.com",
      canonicalHostname: "grumphya.com",
      statusCode: 301,
    });
    expect(snapshot?.lastReport?.id).toBe(canonicalReportId);
    expect((await store.readPublicReport(aliasReportId))?.certification).toBeNull();

    const temporaryChecks = makeEligibleDomainV3Checks().map((check) =>
      check.controlId === "DS-HTTP-01" && check.method === "GET"
        ? { ...check, evidence: { ...check.evidence, requestedHostname: "www.grumphya.com", finalHostname: "grumphya.com", redirectStatusCode: 302, redirectFromHostname: "www.grumphya.com", redirectToHostname: "grumphya.com" } }
        : check,
    );
    await completeDomainReport("www.grumphya.com", temporaryChecks);
    await expect(store.resolveCanonicalHostname("www.grumphya.com")).resolves.toBeNull();

    const wwwCurrentSnapshot = await store.readPublicDomainSnapshot("www.grumphya.com");
    const reverseChecks = makeEligibleDomainV3Checks().map((check) =>
      check.controlId === "DS-HTTP-01" && check.method === "GET"
        ? {
            ...check,
            evidence: {
              ...check.evidence,
              requestedHostname: "grumphya.com",
              finalHostname: "www.grumphya.com",
              canonicalHostname: "www.grumphya.com",
              redirectStatusCode: 308,
              redirectFromHostname: "grumphya.com",
              redirectToHostname: "www.grumphya.com",
            },
          }
        : check,
    );
    await completeDomainReport("grumphya.com", reverseChecks);
    await expect(store.resolveCanonicalHostname("grumphya.com")).resolves.toBe("www.grumphya.com");
    await expect(store.readPublicDomainSnapshot("grumphya.com")).resolves.toMatchObject({
      hostnameResolution: { canonicalHostname: "www.grumphya.com", statusCode: 308 },
      lastReport: { id: wwwCurrentSnapshot?.lastReport?.id, hostname: "www.grumphya.com" },
    });
  });

  it("does not issue a badge while the certification is pending", async () => {
    const hostname = "pending.example.net";
    await store.ensureDomain(hostname, "on_demand", "domain-v1");
    await store.ensureFreshScan({ hostname, profileVersion: "domain-v1", trigger: "requested" });
    const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    if (!job) throw new Error("expected_claimed_pending_scan");
    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname,
      profileVersion: "domain-v1",
      scannerVersion: "test",
      startedAt: new Date(Date.now() - 1000),
      completedAt: new Date(),
      verdict: "inconclusive",
      scope: ["/"],
      checks: makeDomainV1Checks(),
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
    });

    const certification = await pool.query(
      "SELECT state, latest_assessment_status FROM ds_beta_certifications WHERE hostname = $1",
      [hostname],
    );
    expect(certification.rows[0]).toEqual({ state: "pending", latest_assessment_status: "pending" });
    await expect(
      store.issueReportBadge({ hostname, reportId, tokenHash: "c".repeat(64) }),
    ).resolves.toBe(false);
  });

  it("suspends and reactivates the certification across eligible reports", async () => {
    const hostname = "lifecycle.example.net";
    await store.ensureDomain(hostname, "on_demand", "domain-v3");

    const completeLifecycleScan = async (
      checks: ScanCheck[],
      verdict: "pass" | "fail",
    ): Promise<string> => {
      await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
      const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
      if (!job) throw new Error("expected_claimed_lifecycle_scan");
      const completedAt = new Date(Date.now() - 5 * 60 * 1000);
      const reportId = await store.completeScan({
        jobId: job.id,
        leaseToken: job.leaseToken,
        hostname,
        profileVersion: "domain-v3",
        scannerVersion: "test",
        startedAt: new Date(completedAt.getTime() - 1000),
        completedAt,
        verdict,
        scope: ["/"],
        checks,
        metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
      });
      // Beta scan admission has no report cache, so lifecycle assertions can
      // request the next audit immediately after completion.
      await pool.query(
        "UPDATE ds_scan_jobs SET queued_at = clock_timestamp() - interval '25 hours' WHERE id = $1",
        [job.id],
      );
      return reportId;
    };

    const eligibleReportId = await completeLifecycleScan(makeEligibleDomainV3Checks(), "pass");
    await expect(
      pool.query("SELECT state FROM ds_beta_certifications WHERE hostname = $1", [hostname]),
    ).resolves.toMatchObject({ rows: [{ state: "active" }] });
    await expect(
      pool.query(
        "SELECT from_state, to_state, report_id, reason_code FROM ds_beta_certification_events WHERE hostname = $1 ORDER BY created_at",
        [hostname],
      ),
    ).resolves.toMatchObject({
      rows: [{ from_state: null, to_state: "active", report_id: eligibleReportId, reason_code: "eligible_assessment" }],
    });

    const tokenHash = "d".repeat(64);
    await expect(store.issueReportBadge({ hostname, reportId: eligibleReportId, tokenHash })).resolves.toBe(true);

    const blockedChecks = makeEligibleDomainV3Checks().map((check) =>
      check.controlId === "DS-TLS-01"
        ? { ...check, status: "fail" as const, summary: "Comprobación DS-TLS-01: fail.", evidence: { protocol: "TLSv1.3", certificateValid: false, hostnameMatches: true } }
        : check,
    );
    const blockedReportId = await completeLifecycleScan(blockedChecks, "fail");
    expect(blockedReportId).not.toBe(eligibleReportId);
    await expect(
      pool.query("SELECT state FROM ds_beta_certifications WHERE hostname = $1", [hostname]),
    ).resolves.toMatchObject({ rows: [{ state: "suspended" }] });
    await expect(
      pool.query(
        "SELECT from_state, to_state, report_id, reason_code FROM ds_beta_certification_events WHERE hostname = $1 ORDER BY created_at",
        [hostname],
      ),
    ).resolves.toMatchObject({
      rows: [
        { from_state: null, to_state: "active", report_id: eligibleReportId, reason_code: "eligible_assessment" },
        { from_state: "active", to_state: "suspended", report_id: blockedReportId, reason_code: "blocked_assessment" },
      ],
    });
    await expect(store.verifyReportBadge({ hostname, reportId: eligibleReportId, tokenHash, at: new Date() })).resolves.toBe("report_not_current");

    const reactivatedReportId = await completeLifecycleScan(makeEligibleDomainV3Checks(), "pass");
    await expect(
      pool.query("SELECT state, certified_report_id FROM ds_beta_certifications WHERE hostname = $1", [hostname]),
    ).resolves.toMatchObject({ rows: [{ state: "active", certified_report_id: reactivatedReportId }] });
    await expect(
      pool.query(
        "SELECT from_state, to_state, report_id, reason_code FROM ds_beta_certification_events WHERE hostname = $1 ORDER BY created_at",
        [hostname],
      ),
    ).resolves.toMatchObject({
      rows: [
        { from_state: null, to_state: "active", report_id: eligibleReportId, reason_code: "eligible_assessment" },
        { from_state: "active", to_state: "suspended", report_id: blockedReportId, reason_code: "blocked_assessment" },
        { from_state: "suspended", to_state: "active", report_id: reactivatedReportId, reason_code: "eligible_assessment" },
      ],
    });
    await expect(
      store.verifyReportBadge({ hostname, reportId: eligibleReportId, tokenHash, at: new Date() }),
    ).resolves.toBe("report_not_current");
    await expect(
      store.verifyReportBadge({ hostname, reportId: reactivatedReportId, tokenHash, at: new Date() }),
    ).resolves.toBe("verified");
    await expect(store.issueReportBadge({ hostname, reportId: reactivatedReportId, tokenHash: "e".repeat(64) })).resolves.toBe(true);
  });

  it("keeps an active certification and badge during a pending reassessment", async () => {
    const hostname = "pending-reassessment.example.net";
    await store.ensureDomain(hostname, "on_demand", "domain-v3");
    const completeAt = async (completedAt: Date, checks: ScanCheck[], verdict: "pass" | "inconclusive") => {
      await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
      const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
      if (!job) throw new Error("expected_claimed_pending_reassessment_scan");
      const reportId = await store.completeScan({
        jobId: job.id,
        leaseToken: job.leaseToken,
        hostname,
        profileVersion: "domain-v3",
        scannerVersion: TEST_SCANNER,
        startedAt: new Date(completedAt.getTime() - 1_000),
        completedAt,
        verdict,
        scope: ["/"],
        checks,
        metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
      });
      await pool.query(
        "UPDATE ds_scan_jobs SET queued_at = clock_timestamp() - interval '25 hours' WHERE id = $1",
        [job.id],
      );
      return reportId;
    };

    const eligibleReportId = await completeAt(new Date(Date.now() - 30 * 60 * 1000), makeEligibleDomainV3Checks(), "pass");
    const pendingChecks = makeEligibleDomainV3Checks().map((check) =>
      check.controlId === "DS-HDR-01"
        ? { ...check, status: "unknown" as const, summary: "Comprobación DS-HDR-01: unknown." }
        : check,
    );
    const pendingReportId = await completeAt(new Date(Date.now() - 10 * 60 * 1000), pendingChecks, "inconclusive");
    const tokenHash = "f".repeat(64);

    await expect(
      pool.query("SELECT state, latest_assessment_status, certified_report_id FROM ds_beta_certifications WHERE hostname = $1", [hostname]),
    ).resolves.toMatchObject({
      rows: [{ state: "active", latest_assessment_status: "pending", certified_report_id: eligibleReportId }],
    });
    expect(pendingReportId).not.toBe(eligibleReportId);
    await expect(store.issueReportBadge({ hostname, reportId: eligibleReportId, tokenHash })).resolves.toBe(true);
    await expect(store.verifyReportBadge({ hostname, reportId: eligibleReportId, tokenHash, at: new Date() })).resolves.toBe("verified");
    await expect(
      store.verifyReportBadge({
        hostname,
        reportId: eligibleReportId,
        tokenHash,
        at: new Date(Date.now() + 2 * 60 * 60 * 1000),
      }),
    ).resolves.toBe("report_not_current");
  });

  it("does not let an older report overwrite a newer certification state", async () => {
    const hostname = "ordered-certification.example.net";
    await store.ensureDomain(hostname, "on_demand", "domain-v3");

    const completeScanAt = async (completedAt: Date, checks: ScanCheck[], verdict: "pass" | "fail") => {
      await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
      const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
      if (!job) throw new Error("expected_claimed_ordered_scan");
      const reportId = await store.completeScan({
        jobId: job.id,
        leaseToken: job.leaseToken,
        hostname,
        profileVersion: "domain-v3",
        scannerVersion: TEST_SCANNER,
        startedAt: new Date(completedAt.getTime() - 1_000),
        completedAt,
        verdict,
        scope: ["/"],
        checks,
        metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
      });
      await pool.query(
        "UPDATE ds_scan_jobs SET queued_at = clock_timestamp() - interval '25 hours' WHERE id = $1",
        [job.id],
      );
      return reportId;
    };

    const newerCompletedAt = new Date(Date.now() - 60 * 60 * 1000);
    const eligibleReportId = await completeScanAt(newerCompletedAt, makeEligibleDomainV3Checks(), "pass");
    const olderChecks = makeEligibleDomainV3Checks().map((check) =>
      check.controlId === "DS-TLS-01"
        ? {
          ...check,
          status: "fail" as const,
          summary: "Comprobación DS-TLS-01: fail.",
          evidence: { protocol: "TLSv1.3", certificateValid: false, hostnameMatches: true },
        }
        : check,
    );
    const olderReportId = await completeScanAt(
      new Date(newerCompletedAt.getTime() - 60 * 60 * 1000),
      olderChecks,
      "fail",
    );

    await expect(
      pool.query(
        "SELECT state, latest_report_id, certified_report_id FROM ds_beta_certifications WHERE hostname = $1",
        [hostname],
      ),
    ).resolves.toMatchObject({
      rows: [{ state: "active", latest_report_id: eligibleReportId, certified_report_id: eligibleReportId }],
    });
    expect(olderReportId).not.toBe(eligibleReportId);
  });

  it("queues due certified audits and gives manual requests priority", async () => {
    const hostname = "scheduled-certification.example.net";
    const completedAt = new Date(Date.now() - 45 * 60 * 1000);
    await store.ensureDomain(hostname, "on_demand", "domain-v3");
    await store.ensureFreshScan({ hostname, profileVersion: "domain-v3", trigger: "requested" });
    const certificationJob = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    if (!certificationJob) throw new Error("expected_claimed_certification_scan");
    await store.completeScan({
      jobId: certificationJob.id,
      leaseToken: certificationJob.leaseToken,
      hostname,
      profileVersion: "domain-v3",
      scannerVersion: TEST_SCANNER,
      startedAt: new Date(completedAt.getTime() - 1_000),
      completedAt,
      verdict: "pass",
      scope: ["/"],
      checks: makeEligibleDomainV3Checks(),
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
    });
    await expect(
      pool.query("SELECT state FROM ds_beta_certifications WHERE hostname = $1", [hostname]),
    ).resolves.toMatchObject({ rows: [{ state: "active" }] });

    const notDue = await pool.query<{ ds_enqueue_due_certification_scans: number }>(
      "SELECT public.ds_enqueue_due_certification_scans($1)",
      [new Date(completedAt.getTime() + 39 * 60 * 1000)],
    );
    expect(notDue.rows[0].ds_enqueue_due_certification_scans).toBe(0);

    const audit = await pool.query<{ ds_enqueue_due_certification_scans: number }>(
      "SELECT public.ds_enqueue_due_certification_scans($1)",
      [new Date(completedAt.getTime() + 40 * 60 * 1000)],
    );
    expect(audit.rows[0].ds_enqueue_due_certification_scans).toBe(1);

    const manual = await store.requestOnDemandScan("manual-priority.example.net");
    expect(manual.kind).toBe("queued");
    const claimed = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    expect(claimed?.trigger).toBe("requested");
  });

  it("shares one active job across concurrent requests", async () => {
    const requests = Array.from({ length: 10 }, () =>
      store.ensureFreshScan({
        hostname: TEST_HOSTNAME,
        profileVersion: TEST_PROFILE,
        trigger: "requested",
      }),
    );
    const results = await Promise.all(requests);
    const jobIds = new Set(
      results.flatMap((result) =>
        result.kind === "queued" || result.kind === "running"
          ? [result.jobId]
          : [],
      ),
    );

    expect(jobIds.size).toBe(1);
    expect([...jobIds][0]).toBeTruthy();
    expect(results.every((result) => result.kind === "queued")).toBe(true);
  });

  it("deduplicates the same active URL, rate-limits a different URL, and clears terminal job URLs", async () => {
    const targetUrl = "https://sample.example.net/careers?campaign=summer";
    const otherTargetUrl = "https://sample.example.net/careers?campaign=winter";
    const first = await store.requestOnDemandScan(TEST_HOSTNAME, targetUrl);
    const repeated = await store.requestOnDemandScan(TEST_HOSTNAME, targetUrl);
    const other = await store.requestOnDemandScan(TEST_HOSTNAME, otherTargetUrl);

    expect(first.kind).toBe("queued");
    expect(repeated).toEqual(first);
    expect(other.kind).toBe("rate_limited");
    if (first.kind !== "queued") throw new Error("expected_target_url_job");

    const activeJobs = await pool.query<{ target_url: string | null }>(
      "SELECT target_url FROM ds_scan_jobs WHERE hostname = $1 AND state = 'queued' ORDER BY target_url",
      [TEST_HOSTNAME],
    );
    expect(activeJobs.rows.map(({ target_url }) => target_url)).toEqual([targetUrl]);

    const claimed = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    expect(claimed?.targetUrl).toBe(targetUrl);
    if (!claimed) throw new Error("expected_claimed_target_url_job");
    await store.failScan(claimed.id, claimed.leaseToken, "executor_failed", 2);
    const retried = await pool.query<{ target_url: string | null; state: string }>(
      "SELECT target_url, state FROM ds_scan_jobs WHERE id = $1",
      [claimed.id],
    );
    expect(retried.rows[0]).toEqual({ target_url: targetUrl, state: "queued" });
    await pool.query(
      "UPDATE ds_scan_jobs SET available_at = clock_timestamp() WHERE id = $1",
      [claimed.id],
    );

    const retriedClaim = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    expect(retriedClaim?.targetUrl).toBe(targetUrl);
    if (!retriedClaim) throw new Error("expected_retried_target_url_job");
    await store.failScan(retriedClaim.id, retriedClaim.leaseToken, "executor_failed", 2);
    const terminal = await pool.query<{ target_url: string | null; state: string }>(
      "SELECT target_url, state FROM ds_scan_jobs WHERE id = $1",
      [retriedClaim.id],
    );
    expect(terminal.rows[0]).toEqual({ target_url: null, state: "failed" });
    const snapshot = await store.readPublicDomainSnapshot(TEST_HOSTNAME, targetUrl);
    const otherPathSnapshot = await store.readPublicDomainSnapshot(
      TEST_HOSTNAME,
      "https://sample.example.net/about?lang=en",
    );
    expect(snapshot?.lastFailure).toBeNull();
    expect(otherPathSnapshot?.lastFailure).toBeNull();
    await expect(store.readPublicScanJobSnapshot(TEST_HOSTNAME, first.jobId)).resolves.toMatchObject({
      jobId: first.jobId,
      state: "failed",
      lastFailure: { code: "executor_failed" },
      reportId: null,
    });
    await expect(store.readPublicScanJobSnapshot("other.example.net", first.jobId)).resolves.toBeNull();
  });

  it("does not let a completed scheduled legacy scan consume an exact URL request cooldown", async () => {
    const targetUrl = "https://sample.example.net/careers?campaign=summer";
    await pool.query(
      `INSERT INTO ds_scan_jobs(hostname, profile_version, trigger, state, queued_at, finished_at)
       VALUES ($1, 'domain-v4', 'scheduled', 'completed', clock_timestamp() - interval '5 minutes', clock_timestamp() - interval '4 minutes')`,
      [TEST_HOSTNAME],
    );

    await expect(store.requestOnDemandScan(TEST_HOSTNAME, targetUrl)).resolves.toMatchObject({
      kind: "queued",
    });
  });

  it("lets each deployment epoch refresh a URL without deleting its prior report", async () => {
    const targetUrl = "https://sample.example.net/careers?campaign=summer";
    const targetPath = "/careers?campaign=summer";
    const jobId = randomUUID();
    const reportId = randomUUID();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE ds_scan_admission_epoch SET advanced_at = clock_timestamp() - interval '3 hours' WHERE singleton IS TRUE",
      );
      await client.query("SET LOCAL session_replication_role = replica");
      await client.query(
        `INSERT INTO ds_scan_jobs(id, hostname, profile_version, trigger, state, queued_at, finished_at)
         VALUES ($1, $2, 'domain-v5', 'requested', 'completed', clock_timestamp() - interval '2 hours', clock_timestamp() - interval '2 hours')`,
        [jobId, TEST_HOSTNAME],
      );
      await client.query(
        `WITH timing AS (
           SELECT clock_timestamp() - interval '2 hours' AS completed_at
         )
         INSERT INTO ds_scan_runs(id, job_id, hostname, profile_version, scanner_version, vantage,
          trigger, started_at, completed_at, expires_at, verdict, scope_json)
         SELECT $1, $2, $3, 'domain-v5', 'test', 'same_vps', 'requested',
          timing.completed_at - interval '1 second', timing.completed_at,
          timing.completed_at + interval '60 minutes', 'inconclusive', jsonb_build_array($4::text)
         FROM timing`,
        [reportId, jobId, TEST_HOSTNAME, targetPath],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    await expect(store.requestOnDemandScan(TEST_HOSTNAME, targetUrl)).resolves.toMatchObject({
      kind: "rate_limited",
    });
    await pool.query("SELECT public.ds_advance_scan_admission_epoch()");
    await expect(store.requestOnDemandScan(TEST_HOSTNAME, targetUrl)).resolves.toMatchObject({
      kind: "queued",
    });
    await expect(
      pool.query("SELECT id FROM ds_scan_runs WHERE id = $1", [reportId]),
    ).resolves.toMatchObject({ rows: [{ id: reportId }] });
  });

  it("temporarily allows repeated fresh URL reports while keeping active-job limits", async () => {
    const targetUrl = "https://sample.example.net/careers?campaign=summer";
    const otherTargetUrl = "https://sample.example.net/careers?campaign=winter";
    const targetPath = "/careers?campaign=summer";
    const previousJobId = randomUUID();
    const previousReportId = randomUUID();
    const seedCompletedReport = async (jobId: string, reportId: string) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL session_replication_role = replica");
        await client.query(
          `INSERT INTO ds_scan_jobs(id, hostname, profile_version, trigger, state, queued_at, finished_at)
           VALUES ($1, $2, 'domain-v5', 'requested', 'completed', clock_timestamp() - interval '2 hours', clock_timestamp() - interval '30 minutes')`,
          [jobId, TEST_HOSTNAME],
        );
        await client.query(
          `WITH timing AS (
             SELECT clock_timestamp() - interval '30 minutes' AS completed_at
           )
           INSERT INTO ds_scan_runs(id, job_id, hostname, profile_version, scanner_version, vantage,
            trigger, started_at, completed_at, expires_at, verdict, scope_json)
           SELECT $1, $2, $3, 'domain-v5', 'test', 'same_vps', 'requested',
            timing.completed_at - interval '1 second', timing.completed_at,
            timing.completed_at + interval '60 minutes', 'inconclusive', jsonb_build_array($4::text)
           FROM timing`,
          [reportId, jobId, TEST_HOSTNAME, targetPath],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    };

    await pool.query(
      "UPDATE ds_scan_admission_epoch SET advanced_at = clock_timestamp() - interval '3 hours', allow_fresh_report_refresh = false WHERE singleton IS TRUE",
    );
    await seedCompletedReport(previousJobId, previousReportId);
    await expect(store.requestOnDemandScan(TEST_HOSTNAME, targetUrl)).resolves.toMatchObject({
      kind: "cached",
      reportId: previousReportId,
    });

    await pool.query(
      "UPDATE ds_scan_admission_epoch SET allow_fresh_report_refresh = true WHERE singleton IS TRUE",
    );
    const firstRefresh = await store.requestOnDemandScan(TEST_HOSTNAME, targetUrl);
    expect(firstRefresh.kind).toBe("queued");
    await expect(store.requestOnDemandScan(TEST_HOSTNAME, targetUrl)).resolves.toEqual(firstRefresh);
    await expect(store.requestOnDemandScan(TEST_HOSTNAME, otherTargetUrl)).resolves.toMatchObject({
      kind: "rate_limited",
    });
    if (firstRefresh.kind !== "queued") throw new Error("expected_refresh_job");

    const refreshedReportId = randomUUID();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL session_replication_role = replica");
      await client.query(
        "UPDATE ds_scan_jobs SET state = 'completed', finished_at = clock_timestamp() WHERE id = $1",
        [firstRefresh.jobId],
      );
      await client.query(
        `WITH timing AS (
           SELECT clock_timestamp() AS completed_at
         )
         INSERT INTO ds_scan_runs(id, job_id, hostname, profile_version, scanner_version, vantage,
          trigger, started_at, completed_at, expires_at, verdict, scope_json)
         SELECT $1, $2, $3, 'domain-v5', 'test', 'same_vps', 'requested',
          timing.completed_at - interval '1 second', timing.completed_at,
          timing.completed_at + interval '60 minutes', 'inconclusive', jsonb_build_array($4::text)
         FROM timing`,
        [refreshedReportId, firstRefresh.jobId, TEST_HOSTNAME, targetPath],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    await expect(store.requestOnDemandScan(TEST_HOSTNAME, targetUrl)).resolves.toMatchObject({
      kind: "queued",
    });
  });

  it("does not treat an old job completed after deployment as a current URL report", async () => {
    const targetUrl = "https://sample.example.net/careers?campaign=summer";
    const targetPath = "/careers?campaign=summer";
    const jobId = randomUUID();
    const reportId = randomUUID();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "UPDATE ds_scan_admission_epoch SET advanced_at = clock_timestamp() - interval '3 hours' WHERE singleton IS TRUE",
      );
      await client.query("SET LOCAL session_replication_role = replica");
      await client.query(
        `INSERT INTO ds_scan_jobs(id, hostname, profile_version, trigger, state, queued_at, finished_at)
         VALUES ($1, $2, 'domain-v5', 'requested', 'completed', clock_timestamp() - interval '2 hours', clock_timestamp() - interval '30 minutes')`,
        [jobId, TEST_HOSTNAME],
      );
      await client.query(
        `WITH timing AS (
           SELECT clock_timestamp() - interval '30 minutes' AS completed_at
         )
         INSERT INTO ds_scan_runs(id, job_id, hostname, profile_version, scanner_version, vantage,
          trigger, started_at, completed_at, expires_at, verdict, scope_json)
         SELECT $1, $2, $3, 'domain-v5', 'test', 'same_vps', 'requested',
          timing.completed_at - interval '1 minute', timing.completed_at,
          timing.completed_at + interval '60 minutes', 'inconclusive', jsonb_build_array($4::text)
         FROM timing`,
        [reportId, jobId, TEST_HOSTNAME, targetPath],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    await pool.query(
      "UPDATE ds_scan_admission_epoch SET advanced_at = clock_timestamp() - interval '1 hour' WHERE singleton IS TRUE",
    );

    await expect(store.requestOnDemandScan(TEST_HOSTNAME, targetUrl)).resolves.toMatchObject({
      kind: "queued",
    });
    await expect(
      pool.query("SELECT id FROM ds_scan_runs WHERE id = $1", [reportId]),
    ).resolves.toMatchObject({ rows: [{ id: reportId }] });
  });

  it("caps the shared waiting queue when callers race across domains", async () => {
    const hostnames = Array.from(
      { length: 12 },
      (_, index) => `quota-${index}.example.net`,
    );
    await Promise.all(
      hostnames.map((hostname) =>
        store.ensureDomain(hostname, "on_demand", TEST_PROFILE),
      ),
    );

    const results = await Promise.all(
      hostnames.map((hostname) =>
        store.ensureFreshScan({
          hostname,
          profileVersion: TEST_PROFILE,
          trigger: "requested",
        }),
      ),
    );
    const queuedCount = await pool.query<{ count: number }>(
      "SELECT count(*)::integer AS count FROM ds_scan_jobs WHERE state = 'queued'",
    );

    expect(results.map(({ kind }) => kind)).toContain("capacity_reached");
    expect(results.filter(({ kind }) => kind === "queued")).toHaveLength(10);
    expect(queuedCount.rows[0]?.count).toBe(10);
  });

  it("queues a new scan immediately after a recent report during beta", async () => {
    const job = await queueAndClaim();
    await complete(job);

    const repeatedScan = await store.ensureFreshScan({
      hostname: TEST_HOSTNAME,
      profileVersion: TEST_PROFILE,
      trigger: "requested",
    });

    expect(repeatedScan.kind).toBe("queued");
  });

  it("retains only a safe terminal failure category and prioritizes a fresh retry", async () => {
    const job = await queueAndClaim();
    await expect(
      store.failScan(job.id, job.leaseToken, "broker_failed", 1),
    ).resolves.toBe("failed");

    const failed = await store.readPublicDomainSnapshot(TEST_HOSTNAME);
    expect(failed?.lastFailure?.code).toBe("broker_failed");
    expect(failed?.lastFailure?.failedAt).toBeInstanceOf(Date);

    const retry = await store.requestOnDemandScan(TEST_HOSTNAME);
    const updating = await store.readPublicDomainSnapshot(TEST_HOSTNAME);
    expect(retry.kind).toBe("queued");
    expect(updating?.activeJobId).toBe(retry.kind === "queued" ? retry.jobId : null);
    expect(updating?.lastFailure?.code).toBe("broker_failed");
  });

  it("does not admit scans for unknown or opted-out domains", async () => {
    const unknown = await store.ensureFreshScan({
      hostname: "not-enrolled.example.net",
      profileVersion: TEST_PROFILE,
      trigger: "requested",
    });
    await pool.query(
      "UPDATE ds_domains SET opted_out_at = clock_timestamp() WHERE hostname = $1",
      [TEST_HOSTNAME],
    );
    const optedOut = await store.ensureFreshScan({
      hostname: TEST_HOSTNAME,
      profileVersion: TEST_PROFILE,
      trigger: "requested",
    });

    expect(unknown).toEqual({ kind: "unavailable" });
    expect(optedOut).toEqual({ kind: "unavailable" });
    const queued = await pool.query(
      "SELECT count(*)::integer AS count FROM ds_scan_jobs WHERE state = 'queued'",
    );
    expect(queued.rows[0]?.count).toBe(0);
  });

  it("admits requested scans for on-demand domains but not scheduled scans", async () => {
    const hostname = "on-demand.example.net";
    await store.ensureDomain(hostname, "on_demand", TEST_PROFILE);

    const scheduled = await store.ensureFreshScan({
      hostname,
      profileVersion: TEST_PROFILE,
      trigger: "scheduled",
    });
    const requested = await store.ensureFreshScan({
      hostname,
      profileVersion: TEST_PROFILE,
      trigger: "requested",
    });

    expect(scheduled).toEqual({ kind: "unavailable" });
    expect(requested.kind).toBe("queued");
  });

  it("enrolls a new domain and admits it atomically as on-demand", async () => {
    const hostname = "new-on-demand.example.net";

    const requested = await store.requestOnDemandScan(hostname);
    const snapshot = await store.readPublicDomainSnapshot(hostname);
    const repeated = await store.requestOnDemandScan(hostname);

    expect(requested.kind).toBe("queued");
    expect(snapshot).toMatchObject({
      hostname,
      enrollment: "on_demand",
      profileVersion: "domain-v4",
      optedOut: false,
    });
    expect(snapshot?.activeJobId).toBeTruthy();
    expect(repeated).toEqual(requested);
  });

  it("does not reactivate a domain that opted out of analysis", async () => {
    await pool.query(
      "UPDATE ds_domains SET opted_out_at = clock_timestamp() WHERE hostname = $1",
      [TEST_HOSTNAME],
    );

    await expect(store.requestOnDemandScan(TEST_HOSTNAME)).resolves.toEqual({
      kind: "unavailable",
    });
  });

  it("caps the number of on-demand domains stored in PostgreSQL", async () => {
    await pool.query(
      `INSERT INTO ds_domains(hostname, enrollment, profile_version)
       SELECT 'stored-' || number::text || '.example.net', 'on_demand', 'transport-v1'
       FROM generate_series(1, 1000) AS number`,
    );

    const result = await store.requestOnDemandScan("overflow.example.net");
    const overflowRow = await pool.query(
      "SELECT count(*)::integer AS count FROM ds_domains WHERE hostname = $1",
      ["overflow.example.net"],
    );

    expect(result).toEqual({ kind: "capacity_reached" });
    expect(overflowRow.rows[0]?.count).toBe(0);
  });

  it("gives a queued job to only one concurrent worker", async () => {
    await store.ensureFreshScan({
      hostname: TEST_HOSTNAME,
      profileVersion: TEST_PROFILE,
      trigger: "requested",
    });
    const claims = await Promise.all(
      Array.from({ length: 10 }, () =>
        store.claimNextScan(TEST_NOW, TEST_LEASE_MS),
      ),
    );

    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  it("enforces one global running scan across different domains", async () => {
    const otherHostname = "other.sample.example.net";
    await store.ensureDomain(otherHostname, "monitored", TEST_PROFILE);
    await Promise.all(
      [TEST_HOSTNAME, otherHostname].map((hostname) =>
        store.ensureFreshScan({
          hostname,
          profileVersion: TEST_PROFILE,
          trigger: "requested",
        }),
      ),
    );

    const claims = await Promise.all(
      Array.from({ length: 8 }, () =>
        store.claimNextScan(TEST_NOW, TEST_LEASE_MS),
      ),
    );
    expect(claims.filter(Boolean)).toHaveLength(1);

    const running = await pool.query(
      "SELECT count(*)::integer AS count FROM ds_scan_jobs WHERE state = 'running'",
    );
    expect(running.rows[0].count).toBe(1);
  });

  it("reads public reports with only persisted allowlisted evidence", async () => {
    const job = await queueAndClaim();
    const reportId = await complete(job);

    const snapshot = await store.readPublicDomainSnapshot(TEST_HOSTNAME);
    const report = await store.readPublicReport(reportId);

    expect(snapshot).toMatchObject({
      hostname: TEST_HOSTNAME,
      enrollment: "monitored",
      profileVersion: TEST_PROFILE,
      optedOut: false,
      activeJobId: null,
      lastReport: {
        id: reportId,
        verdict: "inconclusive",
        vantage: "same_vps",
      },
    });
    expect(snapshot?.lastReport?.checks[0].evidence).toEqual({});
    expect(report).toMatchObject({ id: reportId, hostname: TEST_HOSTNAME });
    expect(report?.checks[0].evidence).toEqual({});
    await expect(
      store.readPublicDomainSnapshot("unregistered.example.net"),
    ).resolves.toBeNull();
    await expect(
      store.readPublicReport("00000000-0000-4000-8000-000000000000"),
    ).resolves.toBeNull();
  });

  it("hides reports when an operator opts a domain out of public reporting", async () => {
    const job = await queueAndClaim();
    const reportId = await complete(job);
    await pool.query(
      "UPDATE ds_domains SET opted_out_at = now() WHERE hostname = $1",
      [TEST_HOSTNAME],
    );

    await expect(store.readPublicReport(reportId)).resolves.toBeNull();
    await expect(
      store.readPublicDomainSnapshot(TEST_HOSTNAME),
    ).resolves.toMatchObject({ optedOut: true });
  });

  it("reads a completed public request with its linked report and hides it after opt-out", async () => {
    const requested = await store.requestOnDemandScan(TEST_HOSTNAME, "https://sample.example.net/");
    expect(requested.kind).toBe("queued");
    if (requested.kind !== "queued") throw new Error("expected_public_request_job");
    const reportId = randomUUID();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL session_replication_role = replica");
      await client.query(
        "UPDATE ds_scan_jobs SET state = 'completed', finished_at = clock_timestamp() WHERE id = $1",
        [requested.jobId],
      );
      await client.query(
        `WITH timing AS (SELECT clock_timestamp() AS completed_at)
         INSERT INTO ds_scan_runs(id, job_id, hostname, profile_version, scanner_version, vantage,
          trigger, started_at, completed_at, expires_at, verdict, scope_json)
         SELECT $1, $2, $3, 'domain-v5', 'test', 'same_vps', 'requested',
          timing.completed_at - interval '1 second', timing.completed_at,
          timing.completed_at + interval '60 minutes', 'inconclusive', jsonb_build_array('/')
         FROM timing`,
        [reportId, requested.jobId, TEST_HOSTNAME],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const seeded = await pool.query<{
      job_state: string;
      job_profile: string;
      job_trigger: string;
      opted_out_at: Date | null;
      report_id: string | null;
    }>(
      `SELECT jobs.state AS job_state, jobs.profile_version AS job_profile,
         jobs.trigger AS job_trigger, domains.opted_out_at, reports.id AS report_id
       FROM ds_scan_jobs AS jobs
       INNER JOIN ds_domains AS domains ON domains.hostname = jobs.hostname
       LEFT JOIN ds_scan_runs AS reports ON reports.job_id = jobs.id
       WHERE jobs.id = $1`,
      [requested.jobId],
    );
    expect(seeded.rows[0]).toMatchObject({
      job_state: "completed",
      job_profile: "domain-v5",
      job_trigger: "requested",
      opted_out_at: null,
      report_id: reportId,
    });
    await expect(store.readPublicScanJobSnapshot(TEST_HOSTNAME, requested.jobId)).resolves.toMatchObject({
      jobId: requested.jobId,
      state: "completed",
      reportId,
      lastFailure: null,
    });
    await pool.query(
      "UPDATE ds_domains SET opted_out_at = clock_timestamp() WHERE hostname = $1",
      [TEST_HOSTNAME],
    );
    await expect(store.readPublicScanJobSnapshot(TEST_HOSTNAME, requested.jobId)).resolves.toBeNull();
  });

  it("does not reuse a fresh report when the profile version changes", async () => {
    const job = await queueAndClaim();
    const reportId = await complete(job);
    await pool.query(
      "UPDATE ds_scan_jobs SET queued_at = clock_timestamp() - interval '25 hours' WHERE id = $1",
      [job.id],
    );
    const changedProfile = await store.ensureFreshScan({
      hostname: TEST_HOSTNAME,
      profileVersion: "controls-v2",
      trigger: "requested",
    });

    expect(reportId).toBeTruthy();
    expect(changedProfile.kind).toBe("queued");
  });

  it("rejects a direct database completion outside the profile path allowlist", async () => {
    const job = await queueAndClaim();

    await expect(
      completeDirectly(job, ["/", "/admin"], [safeDnsCheck()]),
    ).rejects.toThrow("scan_scope_not_allowlisted");
  });

  it("accepts exact transport-v1 root coverage with five checks", async () => {
    const job = await queueAndClaim("transport-v1");

    const reportId = await completeDirectly(
      job,
      ["/"],
      makeTransportV1Checks(),
    );

    const result = await pool.query(
      `SELECT control_id, target_path, method
       FROM ds_check_results
       WHERE run_id = (
         SELECT id FROM ds_scan_runs
         WHERE hostname = $1 AND profile_version = 'transport-v1'
       )
       ORDER BY control_id, method`,
      [TEST_HOSTNAME],
    );
    expect(result.rows).toEqual([
      { control_id: "DS-DNS-01", target_path: "/", method: "DNS" },
      { control_id: "DS-HDR-01", target_path: "/", method: "GET" },
      { control_id: "DS-HTTP-01", target_path: "/", method: "GET" },
      { control_id: "DS-HTTP-01", target_path: "/", method: "HEAD" },
      { control_id: "DS-TLS-01", target_path: "/", method: "TLS" },
    ]);

    const publicReport = await store.readPublicReport(reportId);
    expect(publicReport).toMatchObject({
      id: reportId,
      profileVersion: "transport-v1",
      scope: ["/"],
    });
    expect(publicReport?.checks).toHaveLength(5);
    expect(publicReport?.checks[0].evidence).toEqual({
      addressClass: "public",
      aRecordCount: 1,
      aaaaRecordCount: 0,
    });
  });

  it("accepts domain-v1 root coverage and evaluates its initial cookie check", async () => {
    const job = await queueAndClaim("domain-v1");
    const reportId = await completeDirectly(job, ["/"], makeDomainV1Checks());
    const publicReport = await store.readPublicReport(reportId);

    expect(publicReport).toMatchObject({
      profileVersion: "domain-v1",
      scope: ["/"],
    });
    expect(publicReport?.checks).toHaveLength(6);
    expect(publicReport?.checks.find(({ controlId }) => controlId === "DS-PRIV-05"))
      .toMatchObject({
        status: "pass",
        summary: "Cookies en respuesta inicial: 0; coincidencias con la tabla local Analytics/Marketing: 0; sin atributo Secure: 0. No se interactuó con el banner de consentimiento.",
      });
    expect(publicReport?.checks.find(({ controlId }) => controlId === "DS-PRIV-05")?.evidence)
      .toMatchObject({ cookieCount: 0, catalogMatchCount: 0 });
  });

  it("accepts domain-v2 tracking and initial-response measurements in PostgreSQL", async () => {
    const job = await queueAndClaim("domain-v2");
    const reportId = await completeDirectly(job, ["/"], makeDomainV2Checks(), "pass");
    const publicReport = await store.readPublicReport(reportId);

    expect(publicReport).toMatchObject({ profileVersion: "domain-v2", verdict: "pass" });
    expect(publicReport?.checks).toHaveLength(8);
    expect(publicReport?.checks.find(({ controlId }) => controlId === "DS-PRIV-06")?.evidence)
      .toMatchObject({ thirdPartyResourceReferences: 2, knownTrackingResourceReferences: 0 });
    expect(publicReport?.checks.find(({ controlId }) => controlId === "DS-QUAL-02")?.evidence)
      .toMatchObject({ responseTimeMs: 800, responseBytes: 40_000 });
  });

  it("stores and returns the complete TLS version matrix for domain-v3", async () => {
    const job = await queueAndClaim("domain-v3");
    const checks = [
      ...makeDomainV2Checks().map((check) => ({
        ...check,
        limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v3.",
      })),
      {
        ...makeDomainV2Checks()[1],
        controlId: "DS-TLS-02",
        method: "TLS",
        summary: "Comprobación DS-TLS-02: pass.",
        limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v3.",
        evidence: { tls10Accepted: false, tls11Accepted: false, tls12Accepted: true, tls13Accepted: true },
      },
    ];
    const reportId = await completeDirectly(job, ["/"], checks, "pass");
    const report = await store.readPublicReport(reportId);

    expect(report).toMatchObject({ profileVersion: "domain-v3", scannerVersion: expect.any(String) });
    expect(report?.checks).toHaveLength(9);
    expect(report?.checks.find(({ controlId }) => controlId === "DS-TLS-02"))
      .toMatchObject({ status: "pass", evidence: { tls10Accepted: false, tls11Accepted: false, tls12Accepted: true, tls13Accepted: true } });
  });

  it("stores public-policy evidence for domain-v4 without exposing policy URLs or text", async () => {
    const job = await queueAndClaim("domain-v4");
    const checks: ScanCheck[] = [
      ...makeEligibleDomainV3Checks().map((check) => ({
        ...check,
        limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v4.",
      })),
      {
        ...CHECK,
        controlId: "DS-PRIV-04",
        method: "GET",
        status: "pass",
        summary: "Comprobación DS-PRIV-04: pass.",
        limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v4.",
        evidence: {
          inspected: true,
          privacyPolicyLinksFound: 1,
          policyLinksFound: 2,
          sitePrivacyPolicyFetched: true,
          policyPagesFetched: 2,
          policyPagesMissing: 0,
          policyPagesDenied: 0,
          policyRecipientsMentioned: true,
          policyPurposesMentioned: true,
          policyTextBlocked: false,
          policyProbeFailed: false,
          policyLanguageCatalogVersion: "public-policy-language-eea-v1",
        },
      },
    ];
    const reportId = await completeDirectly(job, ["/"], checks, "pass");
    const report = await store.readPublicReport(reportId);
    const policyCheck = report?.checks.find(({ controlId }) => controlId === "DS-PRIV-04");

    expect(report).toMatchObject({ profileVersion: "domain-v4", verdict: "pass" });
    expect(report?.checks).toHaveLength(10);
    expect(policyCheck?.status).toBe("pass");
    expect(policyCheck?.evidence).toMatchObject({
      privacyPolicyLinksFound: 1,
      policyPagesFetched: 2,
      policyLanguageCatalogVersion: "public-policy-language-eea-v1",
    });
    expect(JSON.stringify(report)).not.toContain("vendor.example");
    expect(JSON.stringify(report)).not.toContain("token=private");
  });

  it.each([
    {
      performanceStatus: "pass" as const,
      verdict: "pass" as const,
      httpEvidence: { inspected: false },
      browserEvidence: DOMAIN_V5_PERFORMANCE_CONTRACT.complete.evidence,
    },
    {
      performanceStatus: "fail" as const,
      verdict: "fail" as const,
      httpEvidence: { inspected: true, responseTimeMs: 3_000, responseBytes: 40_000 },
      browserEvidence: DOMAIN_V5_PERFORMANCE_CONTRACT.complete.evidence,
    },
    {
      performanceStatus: "fail" as const,
      verdict: "fail" as const,
      httpEvidence: { inspected: true, responseTimeMs: 3_000, responseBytes: 40_000 },
      browserEvidence: DOMAIN_V5_PERFORMANCE_CONTRACT.partial.evidence,
    },
  ])("persists independently proven HTTP failure with $performanceStatus status", async ({
    performanceStatus,
    verdict,
    httpEvidence,
    browserEvidence,
  }) => {
    const targetPath = DOMAIN_V5_PERFORMANCE_CONTRACT.targetPath;
    const targetUrl = `https://${TEST_HOSTNAME}${targetPath}`;
    const admission = await store.requestOnDemandScan(TEST_HOSTNAME, targetUrl);
    expect(admission.kind).toBe("queued");
    const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    if (!job) throw new Error("expected_claimed_domain_v5_scan");
    expect(job.profileVersion).toBe("domain-v5");

    const performanceEvidence = {
      ...browserEvidence,
      ...httpEvidence,
      probeErrorCode: "response_size_limit_exceeded",
    };
    const limitation = "Resultado limitado a las rutas públicas declaradas del perfil domain-v5.";
    const checks: ScanCheck[] = [
      ...makeEligibleDomainV3Checks().map((check) => {
        const base = { ...check, targetPath, limitation };
        if (check.controlId === "DS-QUAL-02") return { ...base, status: performanceStatus, evidence: performanceEvidence };
        if (check.controlId === "DS-HDR-01") {
          return { ...base, evidence: { ...check.evidence, finalScheme: "https" } };
        }
        if (check.controlId === "DS-PRIV-05") {
          return {
            ...base,
            status: "pass" as const,
            summary: "Antes de elegir, Chromium observó 0 cookies; 0 coincidían con cookies conocidas del catálogo y 0 carecían del atributo Secure.",
            evidence: {
              ...check.evidence,
              browserObservationComplete: true,
              browserCookieCount: 0,
              browserInsecureCookieCount: 0,
              browserCatalogMatchCount: 0,
            },
          };
        }
        if (check.controlId === "DS-PRIV-06") {
          return {
            ...base,
            status: "pass" as const,
            summary: "Antes de elegir, Chromium inició 0 solicitudes a terceros, incluidas 0 a rastreadores conocidos; se bloquearon 0 intentos y 0 solicitudes recibieron respuesta.",
            evidence: {
              ...check.evidence,
              browserObservationComplete: true,
              browserThirdPartyRequestCount: 0,
              browserKnownTrackingRequestCount: 0,
              browserBlockedTrackingRequestCount: 0,
              browserTrackingResponseCount: 0,
            },
          };
        }
        return base;
      }),
      {
        ...CHECK,
        controlId: "DS-PRIV-04",
        targetPath,
        method: "GET",
        status: "pass",
        summary: "Comprobación DS-PRIV-04: pass.",
        limitation,
        evidence: {
          inspected: true,
          privacyPolicyLinksFound: 1,
          policyLinksFound: 2,
          sitePrivacyPolicyFetched: true,
          policyPagesFetched: 2,
          policyPagesMissing: 0,
          policyPagesDenied: 0,
          policyRecipientsMentioned: true,
          policyPurposesMentioned: true,
          policyTextBlocked: false,
          policyProbeFailed: false,
          policyLanguageCatalogVersion: "public-policy-language-eea-v1",
        },
      },
    ];

    const reportId = await store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname: TEST_HOSTNAME,
      profileVersion: "domain-v5",
      scannerVersion: TEST_SCANNER,
      startedAt: new Date(Date.now() - 1_000),
      completedAt: new Date(),
      verdict,
      scope: [targetPath],
      checks,
      metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 1 },
    });
    const report = await store.readPublicReport(reportId);
    const completedJob = await pool.query<{ target_url: string | null }>(
      "SELECT target_url FROM ds_scan_jobs WHERE id = $1",
      [job.id],
    );

    expect(report).toMatchObject({
      id: reportId,
      profileVersion: "domain-v5",
      scope: [targetPath],
      verdict,
    });
    const performance = report?.checks.find(({ controlId }) => controlId === "DS-QUAL-02");
    expect(performance?.status).toBe(performanceStatus);
    expect(performance?.evidence).toMatchObject(performanceEvidence);
    expect(performance?.evidence).toMatchObject({
      ...httpEvidence,
      probeErrorCode: "response_size_limit_exceeded",
    });
    expect(report?.checks.find(({ controlId }) => controlId === "DS-PRIV-05")?.summary)
      .toContain("Chromium observó 0 cookies");
    expect(report?.checks.find(({ controlId }) => controlId === "DS-PRIV-06")?.summary)
      .toContain("Chromium inició 0 solicitudes a terceros");
    expect(report?.checks.find(({ controlId }) => controlId === "DS-PRIV-05")?.limitation)
      .toBe(limitation);
    expect(report?.checks.find(({ controlId }) => controlId === "DS-PRIV-06")?.limitation)
      .toBe(limitation);
    expect(completedJob.rows[0]?.target_url).toBeNull();
  });

  it.each([323_820, 1_048_576])("completes and reads a domain-v5 report with responseBytes=%i", async (responseBytes) => {
    const targetPath = DOMAIN_V5_PERFORMANCE_CONTRACT.targetPath;
    const job = await queueAndClaim("domain-v5");
    const limitation = "Resultado limitado a las rutas públicas declaradas del perfil domain-v5.";
    const checks: ScanCheck[] = [
      ...makeEligibleDomainV3Checks().map((check) => {
        const base = { ...check, targetPath, limitation };
        if (check.controlId === "DS-QUAL-02") {
          return {
            ...base,
            status: "pass" as const,
            summary: "Comprobación DS-QUAL-02: pass.",
            evidence: {
              ...DOMAIN_V5_PERFORMANCE_CONTRACT.complete.evidence,
              responseBytes,
            },
          };
        }
        if (check.controlId === "DS-HDR-01") {
          return { ...base, evidence: { ...check.evidence, finalScheme: "https" } };
        }
        if (check.controlId === "DS-PRIV-05") {
          return {
            ...base,
            status: "pass" as const,
            summary: "Antes de elegir, Chromium observó 0 cookies; 0 coincidían con cookies conocidas del catálogo y 0 carecían del atributo Secure.",
            evidence: {
              ...check.evidence,
              browserObservationComplete: true,
              browserCookieCount: 0,
              browserInsecureCookieCount: 0,
              browserCatalogMatchCount: 0,
            },
          };
        }
        if (check.controlId === "DS-PRIV-06") {
          return {
            ...base,
            status: "pass" as const,
            summary: "Antes de elegir, Chromium inició 0 solicitudes a terceros, incluidas 0 a rastreadores conocidos; se bloquearon 0 intentos y 0 solicitudes recibieron respuesta.",
            evidence: {
              ...check.evidence,
              browserObservationComplete: true,
              browserThirdPartyRequestCount: 0,
              browserKnownTrackingRequestCount: 0,
              browserBlockedTrackingRequestCount: 0,
              browserTrackingResponseCount: 0,
            },
          };
        }
        return base;
      }),
      {
        ...CHECK,
        controlId: "DS-PRIV-04",
        targetPath,
        method: "GET",
        status: "pass",
        summary: "Comprobación DS-PRIV-04: pass.",
        limitation,
        evidence: {
          inspected: true,
          privacyPolicyLinksFound: 1,
          policyLinksFound: 2,
          sitePrivacyPolicyFetched: true,
          policyPagesFetched: 2,
          policyPagesMissing: 0,
          policyPagesDenied: 0,
          policyRecipientsMentioned: true,
          policyPurposesMentioned: true,
          policyTextBlocked: false,
          policyProbeFailed: false,
          policyLanguageCatalogVersion: "public-policy-language-eea-v1",
        },
      },
    ];

    const reportId = await completeDirectly(job, [targetPath], checks, "pass");
    const report = await store.readPublicReport(reportId);
    expect(report).toMatchObject({ id: reportId, profileVersion: "domain-v5", verdict: "pass" });
    expect(report?.checks.find(({ controlId }) => controlId === "DS-QUAL-02")?.evidence)
      .toMatchObject({ responseBytes });
  });

  it("persists incomplete domain-v5 performance diagnostics with the summary produced by core", async () => {
    const targetPath = DOMAIN_V5_PERFORMANCE_CONTRACT.targetPath;
    const admission = await store.requestOnDemandScan(
      TEST_HOSTNAME,
      `https://${TEST_HOSTNAME}${targetPath}`,
    );
    expect(admission.kind).toBe("queued");
    const job = await store.claimNextScan(TEST_NOW, TEST_LEASE_MS);
    if (!job) throw new Error("expected_claimed_domain_v5_scan");
    expect(job.targetUrl).toBe(`https://${TEST_HOSTNAME}${targetPath}`);
    const limitation = "Resultado limitado a las rutas públicas declaradas del perfil domain-v5.";
    const diagnosticSummary = "Medición incompleta: Móvil: faltan LCP.";
    const performanceEvidence = {
      inspected: true,
      responseTimeMs: 800,
      responseBytes: 40_000,
      ...DOMAIN_V5_PERFORMANCE_CONTRACT.partial.evidence,
    };
    const checks: ScanCheck[] = [
      ...makeEligibleDomainV3Checks().map((check) => {
        const base = { ...check, limitation };
        if (check.controlId === "DS-QUAL-02") {
          return {
            ...base,
            status: "unknown" as const,
            summary: diagnosticSummary,
            evidence: performanceEvidence,
          };
        }
        if (check.controlId === "DS-PRIV-05") {
          return {
            ...base,
            summary: "Antes de elegir, Chromium observó 0 cookies; 0 coincidían con cookies conocidas del catálogo y 0 carecían del atributo Secure.",
            evidence: {
              ...check.evidence,
              browserObservationComplete: true,
              browserCookieCount: 0,
              browserInsecureCookieCount: 0,
              browserCatalogMatchCount: 0,
            },
          };
        }
        if (check.controlId === "DS-PRIV-06") {
          return {
            ...base,
            summary: "Antes de elegir, Chromium inició 0 solicitudes a terceros, incluidas 0 a rastreadores conocidos; se bloquearon 0 intentos y 0 solicitudes recibieron respuesta.",
            evidence: {
              ...check.evidence,
              browserObservationComplete: true,
              browserThirdPartyRequestCount: 0,
              browserKnownTrackingRequestCount: 0,
              browserBlockedTrackingRequestCount: 0,
              browserTrackingResponseCount: 0,
            },
          };
        }
        return base;
      }),
      {
        ...CHECK,
        controlId: "DS-PRIV-04",
        method: "GET",
        status: "pass",
        limitation,
        summary: "Comprobación DS-PRIV-04: pass.",
        evidence: {
          inspected: true,
          privacyPolicyLinksFound: 1,
          policyLinksFound: 1,
          sitePrivacyPolicyFetched: true,
          policyPagesFetched: 1,
          policyPagesMissing: 0,
          policyPagesDenied: 0,
          policyRecipientsMentioned: true,
          policyPurposesMentioned: true,
          policyTextBlocked: false,
          policyProbeFailed: false,
          policyLanguageCatalogVersion: "public-policy-language-eea-v1",
        },
      },
    ];
    const reportId = await completeDirectly(job, [targetPath], checks.map((check) => ({
      ...check,
      targetPath,
    })), "inconclusive");
    const report = await store.readPublicReport(reportId);
    const performance = report?.checks.find(({ controlId }) => controlId === "DS-QUAL-02");

    expect(performance).toMatchObject({
      status: DOMAIN_V5_PERFORMANCE_CONTRACT.partial.expectedStatus,
      summary: diagnosticSummary,
      evidence: DOMAIN_V5_PERFORMANCE_CONTRACT.partial.evidence,
    });
    for (const field of DOMAIN_V5_PERFORMANCE_CONTRACT.partial.expectedPresent) {
      expect(performance?.evidence).toHaveProperty(field);
    }
    for (const field of DOMAIN_V5_PERFORMANCE_CONTRACT.partial.expectedAbsent) {
      expect(performance?.evidence).not.toHaveProperty(field);
    }
  });

  it("persists a domain-v5 performance transport failure when profile diagnostics are also present", async () => {
    const targetPath = DOMAIN_V5_PERFORMANCE_CONTRACT.targetPath;
    const admission = await store.requestOnDemandScan(
      TEST_HOSTNAME,
      `https://${TEST_HOSTNAME}${targetPath}`,
    );
    expect(admission.kind).toBe("queued");
    const job = await store.claimNextScan(TEST_NOW, TEST_LEASE_MS);
    if (!job) throw new Error("expected_claimed_domain_v5_transport_scan");
    const limitation = "Resultado limitado a las rutas públicas declaradas del perfil domain-v5.";
    const probeErrorSummary = "El lector no pudo completar esta comprobación: se agotó el tiempo de espera.";
    const checks: ScanCheck[] = [
      ...makeEligibleDomainV3Checks().map((check) => {
        const base = { ...check, targetPath, limitation };
        if (check.controlId === "DS-QUAL-02") {
          return {
            ...base,
            status: "unknown" as const,
            summary: probeErrorSummary,
            evidence: {
              inspected: true,
              responseTimeMs: 800,
              responseBytes: 40_000,
              ...DOMAIN_V5_PERFORMANCE_CONTRACT.partial.evidence,
              probeErrorCode: "request_timeout",
            },
          };
        }
        return base;
      }),
      {
        ...CHECK,
        controlId: "DS-PRIV-04",
        method: "GET",
        targetPath,
        status: "pass",
        limitation,
        summary: "Comprobación DS-PRIV-04: pass.",
        evidence: {
          inspected: true,
          privacyPolicyLinksFound: 1,
          policyLinksFound: 1,
          sitePrivacyPolicyFetched: true,
          policyPagesFetched: 1,
          policyPagesMissing: 0,
          policyPagesDenied: 0,
          policyRecipientsMentioned: true,
          policyPurposesMentioned: true,
          policyTextBlocked: false,
          policyProbeFailed: false,
          policyLanguageCatalogVersion: "public-policy-language-eea-v1",
        },
      },
    ];

    const reportId = await completeDirectly(job, [targetPath], checks, "inconclusive");
    const report = await store.readPublicReport(reportId);
    expect(report?.verdict).toBe("inconclusive");
    expect(report?.checks.find(({ controlId }) => controlId === "DS-QUAL-02"))
      .toMatchObject({ status: "unknown", summary: probeErrorSummary });
  });

  it("rejects every invalid value in the shared domain-v5 performance contract corpus", async () => {
    const job = await queueAndClaim("domain-v5");
    const targetPath = DOMAIN_V5_PERFORMANCE_CONTRACT.targetPath;
    const limitation = "Resultado limitado a las rutas públicas declaradas del perfil domain-v5.";
    for (const invalidCase of DOMAIN_V5_PERFORMANCE_CONTRACT.invalid) {
      const checks: ScanCheck[] = [
        ...makeEligibleDomainV3Checks().map((check) => {
          const base = { ...check, targetPath, limitation };
          if (check.controlId === "DS-QUAL-02") {
            return {
              ...base,
              status: DOMAIN_V5_PERFORMANCE_CONTRACT.complete.submittedStatus as ScanCheck["status"],
              summary: "Comprobación DS-QUAL-02: pass.",
              evidence: {
                ...DOMAIN_V5_PERFORMANCE_CONTRACT.complete.evidence,
                ...invalidCase.evidence,
              },
            };
          }
          return base;
        }),
        {
          ...CHECK,
          controlId: "DS-PRIV-04",
          targetPath,
          method: "GET",
          status: "pass",
          summary: "Comprobación DS-PRIV-04: pass.",
          limitation,
          evidence: {
            inspected: true,
            privacyPolicyLinksFound: 1,
            policyLinksFound: 1,
            sitePrivacyPolicyFetched: true,
            policyPagesFetched: 1,
            policyPagesMissing: 0,
            policyPagesDenied: 0,
            policyRecipientsMentioned: true,
            policyPurposesMentioned: true,
            policyTextBlocked: false,
            policyProbeFailed: false,
            policyLanguageCatalogVersion: "public-policy-language-eea-v1",
          },
        },
      ];

      await expect(completeDirectly(job, [targetPath], checks, "pass"), invalidCase.id).rejects.toThrow();
    }

    const state = await pool.query<{ state: string }>(
      "SELECT state FROM ds_scan_jobs WHERE id = $1",
      [job.id],
    );
    expect(state.rows[0]?.state).toBe("running");
  });

  it("persists and publicly projects browser cookie and request evidence for domain-v4", async () => {
    const job = await queueAndClaim("domain-v4");
    const checks = makeEligibleDomainV3Checks().map((check) => {
      const base = {
        ...check,
        limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v4.",
      };
      if (check.controlId === "DS-PRIV-05") {
        return {
          ...base,
          status: "fail" as const,
          summary: "Antes de elegir, Chromium observó 1 cookie; 0 coincidían con cookies conocidas del catálogo y 1 carecían del atributo Secure.",
          limitation: "Cookies observadas por Chromium antes de elegir. La atribución a un servicio requiere coincidencia con el catálogo local y una solicitud del mismo flujo.",
          evidence: {
            ...check.evidence,
            browserObservationComplete: true,
            browserCookieCount: 1,
            browserInsecureCookieCount: 1,
            browserCatalogMatchCount: 0,
          },
        };
      }
      if (check.controlId === "DS-PRIV-06") {
        return {
          ...base,
          status: "fail" as const,
          summary: "Antes de elegir, Chromium inició 2 solicitudes a terceros, incluidas 1 a rastreadores conocidos; se bloquearon 1 intento y 1 solicitud recibieron respuesta.",
          limitation: "Una solicitud iniciada demuestra un intento; las bloqueadas por el auditor no demuestran transmisión de datos. El conteo de respuestas indica solicitudes que sí recibieron respuesta.",
          evidence: {
            ...check.evidence,
            browserObservationComplete: true,
            browserThirdPartyRequestCount: 2,
            browserKnownTrackingRequestCount: 1,
            browserBlockedTrackingRequestCount: 1,
            browserTrackingResponseCount: 1,
          },
        };
      }
      return base;
    });
    checks.push({
      ...CHECK,
      controlId: "DS-PRIV-04",
      method: "GET",
      status: "pass",
      summary: "Comprobación DS-PRIV-04: pass.",
      limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v4.",
      evidence: {
        inspected: true,
        privacyPolicyLinksFound: 1,
        policyLinksFound: 1,
        sitePrivacyPolicyFetched: true,
        policyPagesFetched: 1,
        policyPagesMissing: 0,
        policyPagesDenied: 0,
        policyRecipientsMentioned: true,
        policyPurposesMentioned: true,
        policyTextBlocked: false,
        policyProbeFailed: false,
        policyLanguageCatalogVersion: "public-policy-language-eea-v1",
      },
    });
    const reportId = await completeDirectly(job, ["/"], checks, "fail");
    const report = await store.readPublicReport(reportId);

    expect(report?.checks.find(({ controlId }) => controlId === "DS-PRIV-05"))
      .toMatchObject({
        status: "fail",
        summary: "Antes de elegir, Chromium observó 1 cookie; 0 coincidían con cookies conocidas del catálogo y 1 carecían del atributo Secure.",
        evidence: {
          browserObservationComplete: true,
          browserCookieCount: 1,
          browserInsecureCookieCount: 1,
          browserCatalogMatchCount: 0,
        },
      });
    expect(report?.checks.find(({ controlId }) => controlId === "DS-PRIV-06"))
      .toMatchObject({
        status: "fail",
        summary: "Antes de elegir, Chromium inició 2 solicitudes a terceros, incluidas 1 a rastreadores conocidos; se bloquearon 1 intento y 1 solicitud recibieron respuesta.",
        evidence: {
          browserObservationComplete: true,
          browserThirdPartyRequestCount: 2,
          browserKnownTrackingRequestCount: 1,
          browserBlockedTrackingRequestCount: 1,
          browserTrackingResponseCount: 1,
        },
      });
    const publicEvidence = await pool.query<{ evidence_json: Record<string, unknown> }>(
      "SELECT evidence_json FROM public.ds_public_check_results WHERE run_id = $1 AND control_id IN ('DS-PRIV-05', 'DS-PRIV-06') ORDER BY control_id",
      [reportId],
    );
    expect(publicEvidence.rows).toHaveLength(2);
    expect(JSON.stringify(publicEvidence.rows)).not.toContain("cookieName");
    expect(JSON.stringify(publicEvidence.rows)).not.toContain("cookieValue");
  });

  it("persists and publicly projects bounded page-probe diagnostics for domain-v4", async () => {
    const job = await queueAndClaim("domain-v4");
    const checks = [
      ...makeEligibleDomainV3Checks().map((check) => {
        const base = {
          ...check,
          limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v4.",
        };
        if (check.controlId === "DS-HDR-01") {
          return {
            ...base,
            status: "unknown" as const,
            summary: "El lector no pudo completar esta comprobación: no se pudo completar la conexión.",
            evidence: { finalScheme: "https", probeErrorCode: "connection_failed" },
          };
        }
        if (check.controlId === "DS-PRIV-05") {
          return {
            ...base,
            status: "unknown" as const,
            summary: "El lector no pudo completar esta comprobación: se agotó el tiempo de espera.",
            evidence: { ...check.evidence, probeErrorCode: "request_timeout" },
          };
        }
        return base;
      }),
      {
        ...CHECK,
        controlId: "DS-PRIV-04",
        method: "GET",
        status: "pass" as const,
        summary: "Comprobación DS-PRIV-04: pass.",
        limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v4.",
        evidence: {
          inspected: true,
          privacyPolicyLinksFound: 1,
          policyLinksFound: 1,
          sitePrivacyPolicyFetched: true,
          policyPagesFetched: 1,
          policyPagesMissing: 0,
          policyPagesDenied: 0,
          policyRecipientsMentioned: true,
          policyPurposesMentioned: true,
          policyTextBlocked: false,
          policyProbeFailed: false,
          policyLanguageCatalogVersion: "public-policy-language-eea-v1",
        },
      },
    ];

    const reportId = await completeDirectly(job, ["/"], checks, "inconclusive");
    const report = await store.readPublicReport(reportId);

    expect(report?.checks.find(({ controlId }) => controlId === "DS-HDR-01"))
      .toMatchObject({
        status: "unknown",
        summary: "El lector no pudo completar esta comprobación: no se pudo completar la conexión.",
        evidence: { probeErrorCode: "connection_failed" },
      });
    expect(report?.checks.find(({ controlId }) => controlId === "DS-PRIV-05"))
      .toMatchObject({
        status: "unknown",
        summary: "El lector no pudo completar esta comprobación: se agotó el tiempo de espera.",
        evidence: { probeErrorCode: "request_timeout" },
      });

    let triggerError: unknown;
    try {
      await pool.query(
        `INSERT INTO ds_check_results (
           run_id, control_id, status, required, severity, observed_at,
           target_path, method, summary, limitation, evidence_json
         )
         SELECT run_id, control_id, 'fail', required, severity, observed_at,
           target_path, method, 'Comprobación DS-HDR-01: fail.', limitation,
           '{"finalScheme":"https","hsts":false,"nosniff":true,"frameProtection":true,"referrerPolicy":true,"csp":true,"probeErrorCode":"connection_failed"}'::jsonb
         FROM ds_check_results WHERE run_id = $1 AND control_id = 'DS-HDR-01' LIMIT 1`,
        [reportId],
      );
    } catch (error) {
      triggerError = error;
    }
    expect(triggerError).toMatchObject({ message: "scan_evidence_invalid" });
    expect(getScanEvidenceRejectionDiagnostic(triggerError)).toEqual({
      stage: "result_assembly",
      code: "scan_evidence_invalid",
      checkFailure: {
        controlId: "DS-HDR-01",
        status: "fail",
        probeErrorCode: "connection_failed",
      },
    });

    const invalidJob = await queueAndClaim("domain-v4");
    const invalidChecks = checks.map((check) =>
      check.controlId === "DS-HDR-01"
        ? {
            ...check,
            summary: "El lector no pudo completar esta comprobación: la prueba no pudo completarse.",
            evidence: { finalScheme: "https", probeErrorCode: "unexpected_value" },
          }
        : check,
    );
    await expect(completeDirectly(invalidJob, ["/"], invalidChecks, "inconclusive"))
      .rejects.toThrow("scan_evidence_invalid");
  });

  it("stores bounded TLS probe diagnostics for an inconclusive domain-v3 check", async () => {
    const job = await queueAndClaim("domain-v3");
    const checks = [
      ...makeDomainV2Checks().map((check) => ({
        ...check,
        limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v3.",
      })),
      {
        ...makeDomainV2Checks()[1],
        controlId: "DS-TLS-02",
        method: "TLS",
        status: "unknown" as const,
        summary: "No se pudieron completar todas las pruebas de TLS. TLS 1.2: no se pudo completar la conexión. TLS 1.3: se agotó el tiempo de espera.",
        limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v3.",
        evidence: { tls12ProbeError: "connection_failed", tls13ProbeError: "request_timeout" },
      },
    ];

    const reportId = await completeDirectly(job, ["/"], checks, "inconclusive");
    const report = await store.readPublicReport(reportId);

    expect(report?.checks.find(({ controlId }) => controlId === "DS-TLS-02"))
      .toMatchObject({
        status: "unknown",
        summary: "No se pudieron completar todas las pruebas de TLS. TLS 1.2: no se pudo completar la conexión. TLS 1.3: se agotó el tiempo de espera.",
        evidence: { tls12ProbeError: "connection_failed", tls13ProbeError: "request_timeout" },
      });
  });

  it("rejects non-root scope for transport-v1", async () => {
    const job = await queueAndClaim("transport-v1");

    await expect(
      completeDirectly(job, ["/", "/precios"], makeTransportV1Checks()),
    ).rejects.toThrow("scan_scope_not_allowlisted");
  });

  it("rejects controls outside the transport-v1 profile", async () => {
    const job = await queueAndClaim("transport-v1");
    const unsupportedCheck: ScanCheck = {
      ...CHECK,
      controlId: "DS-PRIV-01",
      method: "GET",
      summary: "Comprobación DS-PRIV-01: unknown.",
      limitation: "Resultado limitado a las rutas públicas declaradas del perfil transport-v1.",
      evidence: { thirdPartyAttempts: 0, blockedRequests: 0 },
    };

    await expect(
      completeDirectly(job, ["/"], [
        ...makeTransportV1Checks(),
        unsupportedCheck,
      ]),
    ).rejects.toThrow("scan_check_scope_not_allowlisted");
  });

  it("allows reviewed route paths for every domain", async () => {
    const job = await queueAndClaim();

    await expect(
      completeDirectly(job, ["/", "/precios"], [safeDnsCheck()]),
    ).resolves.toBeDefined();
  });

  it("rejects raw evidence sent directly to the database function", async () => {
    const job = await queueAndClaim();

    await expect(
      completeDirectly(
        job,
        ["/"],
        [safeDnsCheck({ html: "<html>private page</html>" })],
      ),
    ).rejects.toThrow("scan_evidence_not_allowlisted");
  });

  it("rejects a method that is outside the control contract when bypassing the sanitizer", async () => {
    const job = await queueAndClaim();

    await expect(
      completeDirectly(job, ["/"], [{ ...safeDnsCheck(), method: "POST" }]),
    ).rejects.toThrow("scan_check_scope_not_allowlisted");
  });

  it("rejects an allowlisted evidence key with an invalid value when bypassing the sanitizer", async () => {
    const job = await queueAndClaim();

    await expect(
      completeDirectly(
        job,
        ["/"],
        [safeDnsCheck({ addressClass: "public", aRecordCount: -1 })],
      ),
    ).rejects.toThrow("scan_evidence_invalid");
  });

  it("accepts structured enum and count evidence allowed by the control contract", async () => {
    const job = await queueAndClaim();

    await expect(
      completeDirectly(
        job,
        ["/"],
        [
          safeDnsCheck({
            addressClass: "public",
            aRecordCount: 1,
            aaaaRecordCount: 0,
          }),
        ],
      ),
    ).resolves.toBeDefined();
  });

  it("rejects TLS expiry metadata sent directly to SQL because it is not allowlisted", async () => {
    const job = await queueAndClaim();
    const check: ScanCheck = {
      ...CHECK,
      controlId: "DS-TLS-01",
      summary: "Comprobación DS-TLS-01: unknown.",
      method: "TLS",
      evidence: {
        protocol: "TLSv1.3",
        certificateValid: true,
        hostnameMatches: true,
        expiresAt: "2027-04-05T06:07:08.000Z",
      },
    };

    await expect(completeDirectly(job, ["/"], [check])).rejects.toThrow(
      "scan_evidence_not_allowlisted",
    );
  });

  it("enforces the HTTP status range on direct SQL writes", async () => {
    const job = await queueAndClaim();
    const makeHttpCheck = (statusCode: number): ScanCheck => ({
      ...CHECK,
      controlId: "DS-HTTP-01",
      summary: "Comprobación DS-HTTP-01: unknown.",
      method: "GET",
      evidence: { statusCode },
    });

    await expect(
      completeDirectly(job, ["/"], [makeHttpCheck(599)]),
    ).resolves.toBeDefined();

    const invalidHostname = "invalid-status.example.net";
    await store.ensureDomain(invalidHostname, "on_demand", TEST_PROFILE);
    await store.ensureFreshScan({
      hostname: invalidHostname,
      profileVersion: TEST_PROFILE,
      trigger: "requested",
    });
    const claimedJob = await store.claimNextScan(TEST_NOW, TEST_LEASE_MS);
    if (!claimedJob) throw new Error("expected_claimed_scan");
    await expect(
      completeDirectly(claimedJob, ["/"], [makeHttpCheck(600)]),
    ).rejects.toThrow("scan_evidence_invalid");
  });

  it("rejects pass with missing minimum evidence for any required control", async () => {
    const job = await queueAndClaim();
    const checks = makePassingControls();

    for (const check of checks) {
      check.evidence = {};
    }

    await expect(
      completeDirectly(job, ["/"], checks, "pass"),
    ).rejects.toThrow();
  });

  it.each([
    [
      "DS-DNS-01",
      { addressClass: "private", aRecordCount: 1, aaaaRecordCount: 0 },
    ],
    [
      "DS-DNS-01",
      { addressClass: "reserved", aRecordCount: 1, aaaaRecordCount: 0 },
    ],
    [
      "DS-TLS-01",
      { protocol: "TLSv1.3", certificateValid: false, hostnameMatches: true },
    ],
    [
      "DS-TLS-01",
      { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: false },
    ],
    [
      "DS-TLS-02",
      {
        tls10Accepted: true,
        tls11Accepted: false,
        tls12Accepted: true,
        tls13Accepted: true,
      },
    ],
    [
      "DS-TLS-02",
      {
        tls10Accepted: false,
        tls11Accepted: true,
        tls12Accepted: true,
        tls13Accepted: true,
      },
    ],
    [
      "DS-HTTP-01",
      { statusCode: 500, redirectedToHttps: true, finalScheme: "https" },
    ],
    [
      "DS-HTTP-01",
      { statusCode: 200, redirectedToHttps: false, finalScheme: "https" },
    ],
    [
      "DS-HTTP-01",
      { statusCode: 200, redirectedToHttps: true, finalScheme: "http" },
    ],
    ["DS-PRIV-01", { thirdPartyAttempts: 1, blockedRequests: 1 }],
    [
      "DS-PRIV-02",
      {
        cookieCount: 1,
        insecureCookieCount: 1,
        thirdPartyCookieCount: 0,
        inspected: true,
      },
    ],
    [
      "DS-PRIV-02",
      {
        cookieCount: 1,
        insecureCookieCount: 0,
        thirdPartyCookieCount: 1,
        inspected: true,
      },
    ],
    ["DS-PRIV-03", { mixedContentCount: 1, insecureNavigationCount: 0 }],
    ["DS-PRIV-03", { mixedContentCount: 0, insecureNavigationCount: 1 }],
    [
      "DS-QUAL-01",
      { documentStatusCode: 500, failedEssentialResourceCount: 0 },
    ],
    [
      "DS-QUAL-01",
      { documentStatusCode: 200, failedEssentialResourceCount: 1 },
    ],
  ])(
    "rejects pass with contradictory %s evidence through direct SQL",
    async (controlId, evidence) => {
      const job = await queueAndClaim();
      const checks = makePassingControls();
      const targetCheck = checks.find((check) => check.controlId === controlId);
      if (!targetCheck) throw new Error("expected_control_in_fixture");
      targetCheck.evidence = evidence;

      await expect(
        completeDirectly(job, ["/"], checks, "pass"),
      ).rejects.toThrow();
    },
  );

  it("accepts a complete pass through direct SQL when every control has safe evidence", async () => {
    const job = await queueAndClaim();

    await expect(
      completeDirectly(job, ["/"], makePassingControls(), "pass"),
    ).resolves.toBeDefined();
  });

  it("recovers expired leases and fails after the retry limit", async () => {
    const first = await queueAndClaim();
    await pool.query(
      "UPDATE ds_scan_jobs SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1",
      [first.id],
    );
    expect(await store.recoverExpiredLeases(new Date(), MAX_ATTEMPTS)).toBe(1);

    const second = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    expect(second?.attempts).toBe(2);
    if (!second) throw new Error("expected_claimed_scan");

    await pool.query(
      "UPDATE ds_scan_jobs SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1",
      [second.id],
    );
    expect(await store.recoverExpiredLeases(new Date(), MAX_ATTEMPTS)).toBe(1);
    const result = await pool.query(
      "SELECT state, public_error_code FROM ds_scan_jobs WHERE id = $1",
      [first.id],
    );
    expect(result.rows[0]).toEqual({
      state: "failed",
      public_error_code: "worker_lease_expired",
    });
  });

  it("releases executor failures into bounded backoff and rejects stale leases", async () => {
    const first = await queueAndClaim();
    await expect(
      store.failScan(first.id, first.leaseToken, "executor_failed", MAX_ATTEMPTS),
    ).resolves.toBe("retrying");
    const queued = await pool.query(
      "SELECT state, lease_token, available_at, public_error_code FROM ds_scan_jobs WHERE id = $1",
      [first.id],
    );
    expect(queued.rows[0].state).toBe("queued");
    expect(queued.rows[0].lease_token).toBeNull();
    expect(new Date(queued.rows[0].available_at).getTime()).toBeGreaterThan(Date.now());
    expect(queued.rows[0].public_error_code).toBeNull();

    await expect(
      store.failScan(first.id, first.leaseToken, "executor_failed", MAX_ATTEMPTS),
    ).rejects.toThrow(ScanLeaseLostError);

    await pool.query("UPDATE ds_scan_jobs SET available_at = clock_timestamp() WHERE id = $1", [first.id]);
    const second = await store.claimNextScan(new Date(), TEST_LEASE_MS);
    if (!second) throw new Error("expected_retry_claim");
    await expect(
      store.failScan(second.id, second.leaseToken, "executor_failed", MAX_ATTEMPTS, {
        stage: "executor",
        code: "executor_application_failed",
        probeFailures: [{ operation: "dns", code: "dns_resolution_failed" }],
      }),
    ).resolves.toBe("failed");
    const failed = await pool.query(
      "SELECT state, public_error_code, failure_diagnostic FROM ds_scan_jobs WHERE id = $1",
      [first.id],
    );
    expect(failed.rows[0]).toEqual({
      state: "failed",
      public_error_code: "executor_failed",
      failure_diagnostic: {
        stage: "executor",
        code: "executor_application_failed",
        probeFailures: [{ operation: "dns", code: "dns_resolution_failed" }],
      },
    });
  });

  it("persists coordinator timeout diagnostics allowed by the migration", async () => {
    const job = await queueAndClaim();
    await expect(
      store.failScan(job.id, job.leaseToken, "executor_failed", 1, {
        stage: "executor",
        code: "runtime_execution_timeout",
      }),
    ).resolves.toBe("failed");
    const failed = await pool.query(
      "SELECT failure_diagnostic FROM ds_scan_jobs WHERE id = $1",
      [job.id],
    );
    expect(failed.rows[0].failure_diagnostic).toEqual({
      stage: "executor",
      code: "runtime_execution_timeout",
    });
  });

  it("persists an allowlisted rejected-check diagnosis and rejects arbitrary values", async () => {
    const job = await queueAndClaim();
    const diagnosis = {
      stage: "result_assembly" as const,
      code: "scan_evidence_invalid" as const,
      checkFailure: {
        controlId: "DS-QUAL-02",
        status: "fail" as const,
        probeErrorCode: "response_size_limit_exceeded" as const,
      },
    };
    await expect(
      store.failScan(job.id, job.leaseToken, "executor_failed", 1, diagnosis),
    ).resolves.toBe("failed");
    const failed = await pool.query(
      "SELECT failure_diagnostic FROM ds_scan_jobs WHERE id = $1",
      [job.id],
    );
    expect(failed.rows[0].failure_diagnostic).toEqual(diagnosis);

    const invalidJob = await queueAndClaim();
    await expect(pool.query(
      "SELECT ds_fail_scan($1, $2, $3, $4, $5::jsonb)",
      [invalidJob.id, invalidJob.leaseToken, "executor_failed", 1, JSON.stringify({
        ...diagnosis,
        checkFailure: { ...diagnosis.checkFailure, controlId: "secret/path" },
      })],
    )).rejects.toThrow("invalid_scan_failure_diagnostic");
  });

  it.each(SCAN_FAILURE_DIAGNOSTIC_STAGES)("persists the allowlisted runtime phase %s", async (stage) => {
    const job = await queueAndClaim();
    await expect(
      store.failScan(job.id, job.leaseToken, "executor_failed", 1, {
        stage,
        code: "executor_application_failed",
      }),
    ).resolves.toBe("failed");
    const failed = await pool.query(
      "SELECT failure_diagnostic FROM ds_scan_jobs WHERE id = $1",
      [job.id],
    );
    expect(failed.rows[0].failure_diagnostic).toEqual({
      stage,
      code: "executor_application_failed",
    });
  });

  it.each(SCAN_FAILURE_DIAGNOSTIC_CODES)("persists the allowlisted runtime failure code %s", async (code) => {
    const job = await queueAndClaim();
    await expect(
      store.failScan(job.id, job.leaseToken, "executor_failed", 1, {
        stage: "provider_document_catalog_record",
        code,
      }),
    ).resolves.toBe("failed");
    const failed = await pool.query(
      "SELECT failure_diagnostic FROM ds_scan_jobs WHERE id = $1",
      [job.id],
    );
    expect(failed.rows[0].failure_diagnostic).toEqual({
      stage: "provider_document_catalog_record",
      code,
    });
  });

  it("renews only a current unexpired lease", async () => {
    const job = await queueAndClaim();
    const renewRequestedAt = new Date();
    const earliestExpiry = renewRequestedAt.getTime() + TEST_LEASE_MS - 2_000;

    await expect(
      store.renewScanLease(
        job.id,
        job.leaseToken,
        renewRequestedAt,
        TEST_LEASE_MS,
      ),
    ).resolves.toBe(true);
    await expect(
      store.renewScanLease(
        job.id,
        "e2e2e2e2-e2e2-42e2-82e2-e2e2e2e2e2e2",
        renewRequestedAt,
        TEST_LEASE_MS,
      ),
    ).resolves.toBe(false);
    const result = await pool.query(
      "SELECT lease_until FROM ds_scan_jobs WHERE id = $1",
      [job.id],
    );
    expect(
      new Date(result.rows[0].lease_until).getTime(),
    ).toBeGreaterThanOrEqual(earliestExpiry);
  });

  it("commits a report atomically and rejects stale lease holders", async () => {
    const job = await queueAndClaim();
    const reportId = await complete(job);
    const counts = await pool.query(
      `SELECT
         (SELECT count(*) FROM ds_scan_runs WHERE id = $1)::integer AS runs,
         (SELECT count(*) FROM ds_check_results WHERE run_id = $1)::integer AS checks,
         (SELECT count(*) FROM ds_scan_metrics WHERE run_id = $1)::integer AS metrics`,
      [reportId],
    );

    expect(counts.rows[0]).toEqual({ runs: 1, checks: 1, metrics: 1 });
    await expect(complete(job)).rejects.toBeInstanceOf(ScanLeaseLostError);
    await expect(
      pool.query("UPDATE ds_scan_runs SET verdict = 'pass' WHERE id = $1", [
        reportId,
      ]),
    ).rejects.toThrow("Development Security reports are immutable");
  });

  it("rolls back a partially inserted report when a check violates uniqueness", async () => {
    const job = await queueAndClaim();
    const duplicateChecks = [CHECK, { ...CHECK }];

    await expect(complete(job, duplicateChecks)).rejects.toThrow();
    const afterFailure = await pool.query(
      `SELECT
         (SELECT count(*) FROM ds_scan_runs)::integer AS runs,
         (SELECT count(*) FROM ds_check_results)::integer AS checks,
         (SELECT count(*) FROM ds_scan_metrics)::integer AS metrics`,
    );
    expect(afterFailure.rows[0]).toEqual({ runs: 0, checks: 0, metrics: 0 });
    await expect(complete(job)).resolves.toBeTruthy();
  });

  it("retains reports for 90 days and purges older rows through the owner function", async () => {
    const oldStartedAt = new Date("2026-06-01T10:00:00.000Z");
    const oldCompletedAt = new Date(oldStartedAt.getTime() + 15_000);
    const job = await queueAndClaim();
    const runId = await complete(job, [CHECK], oldStartedAt, oldCompletedAt);
    const tooRecentCutoff = new Date(Date.now() - 89 * 24 * 60 * 60 * 1000);

    await expect(
      pool.query("SELECT ds_purge_expired_reports($1)", [tooRecentCutoff]),
    ).rejects.toThrow("report_retention_window_not_reached");

    const retentionCutoff = new Date(Date.now() - 91 * 24 * 60 * 60 * 1000);
    const purge = await pool.query<{ ds_purge_expired_reports: number }>(
      "SELECT ds_purge_expired_reports($1)",
      [retentionCutoff],
    );
    const remaining = await pool.query(
      `SELECT
         (SELECT count(*) FROM ds_scan_runs WHERE id = $1)::integer AS runs,
         (SELECT count(*) FROM ds_check_results WHERE run_id = $1)::integer AS checks,
         (SELECT count(*) FROM ds_scan_metrics WHERE run_id = $1)::integer AS metrics`,
      [runId],
    );

    expect(purge.rows[0].ds_purge_expired_reports).toBe(3);
    expect(remaining.rows[0]).toEqual({ runs: 0, checks: 0, metrics: 0 });
  });

  it("purges inactive public reports while preserving monitored and certified domains", async () => {
    const completedAt = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    const completeOldReport = async (
      hostname: string,
      enrollment: "monitored" | "on_demand",
      profileVersion: "domain-v1" | "domain-v3",
      checks: ScanCheck[],
      verdict: "pass" | "inconclusive",
    ): Promise<string> => {
      await store.ensureDomain(hostname, enrollment, profileVersion);
      await store.ensureFreshScan({ hostname, profileVersion, trigger: "requested" });
      const job = await store.claimNextScan(new Date(), TEST_LEASE_MS);
      if (!job) throw new Error("expected_claimed_inactivity_scan");
      return store.completeScan({
        jobId: job.id,
        leaseToken: job.leaseToken,
        hostname,
        profileVersion,
        scannerVersion: TEST_SCANNER,
        startedAt: new Date(completedAt.getTime() - 1_000),
        completedAt,
        verdict,
        scope: ["/"],
        checks,
        metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 0 },
      });
    };

    const inactiveReport = await completeOldReport(
      "inactive-public.example.net",
      "on_demand",
      "domain-v1",
      makeDomainV1Checks(),
      "inconclusive",
    );
    const monitoredReport = await completeOldReport(
      "monitored-public.example.net",
      "monitored",
      "domain-v1",
      makeDomainV1Checks(),
      "inconclusive",
    );
    const certifiedReport = await completeOldReport(
      "certified-public.example.net",
      "on_demand",
      "domain-v3",
      makeEligibleDomainV3Checks(),
      "pass",
    );
    const tooRecentCutoff = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000);
    await expect(
      pool.query("SELECT public.ds_purge_inactive_public_reports($1)", [tooRecentCutoff]),
    ).rejects.toThrow("public_report_inactivity_window_not_reached");

    const purge = await pool.query<{ ds_purge_inactive_public_reports: number }>(
      "SELECT public.ds_purge_inactive_public_reports($1)",
      [new Date(Date.now() - 30 * 24 * 60 * 60 * 1000 - 60_000)],
    );
    expect(purge.rows[0].ds_purge_inactive_public_reports).toBe(9);
    const remaining = await pool.query(
      `SELECT
         (SELECT count(*) FROM ds_scan_runs WHERE id = $1)::integer AS inactive_runs,
         (SELECT count(*) FROM ds_scan_runs WHERE id IN ($2, $3))::integer AS preserved_runs,
         (SELECT count(*) FROM ds_scan_jobs WHERE id IN (
           SELECT job_id FROM ds_scan_runs WHERE id IN ($2, $3)
         ))::integer AS preserved_jobs`,
      [inactiveReport, monitoredReport, certifiedReport],
    );
    expect(remaining.rows[0]).toEqual({ inactive_runs: 0, preserved_runs: 2, preserved_jobs: 2 });
  });

  async function queueAndClaim(
    profileVersion: string = TEST_PROFILE,
  ): Promise<ClaimedScanJob> {
    await store.ensureFreshScan({
      hostname: TEST_HOSTNAME,
      profileVersion,
      trigger: "requested",
    });
    const job = await store.claimNextScan(TEST_NOW, TEST_LEASE_MS);
    if (!job) throw new Error("expected_claimed_scan");
    return job;
  }

  async function complete(
    job: ClaimedScanJob,
    checks: readonly ScanCheck[] = [CHECK],
    startedAt: Date = TEST_START,
    completedAt: Date = TEST_NOW,
  ): Promise<string> {
    return store.completeScan({
      jobId: job.id,
      leaseToken: job.leaseToken,
      hostname: job.hostname,
      profileVersion: job.profileVersion,
      scannerVersion: TEST_SCANNER,
      startedAt,
      completedAt,
      verdict: "inconclusive",
      scope: ["/"],
      checks,
      metrics: {
        requestsCount: 0,
        bytesCount: 0,
        durationMs: 0,
        pagesCount: 0,
      },
    });
  }

  function completeDirectly(
    job: ClaimedScanJob,
    scope: readonly string[],
    checks: readonly ScanCheck[],
    verdict: "pass" | "fail" | "inconclusive" = "inconclusive",
  ): Promise<string> {
    const startedAt = new Date();
    const completedAt = new Date(startedAt.getTime() + 1);
    return pool
      .query<{ ds_complete_scan: string }>(
      `SELECT ds_complete_scan(
        $1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb
      )`,
      [
        job.id,
        job.leaseToken,
        completedAt,
        TEST_SCANNER,
        startedAt,
        verdict,
        JSON.stringify(scope),
        JSON.stringify(checks),
        JSON.stringify({
          requestsCount: 0,
          bytesCount: 0,
          durationMs: 1,
          pagesCount: 0,
        }),
      ],
      )
      .then((result) => {
        const reportId = result.rows[0]?.ds_complete_scan;
        if (!reportId) throw new Error("expected_completed_scan_report_id");
        return reportId;
      });
  }

  function makeTransportV1Checks(): ScanCheck[] {
    const limitation =
      "Resultado limitado a las rutas públicas declaradas del perfil transport-v1.";
    const makeCheck = (
      controlId: string,
      method: string,
      evidence: Record<string, unknown>,
    ): ScanCheck => ({
      ...CHECK,
      controlId,
      method,
      summary: `Comprobación ${controlId}: unknown.`,
      limitation,
      evidence,
    });
    return [
      makeCheck("DS-DNS-01", "DNS", {
        addressClass: "public",
        aRecordCount: 1,
        aaaaRecordCount: 0,
      }),
      makeCheck("DS-TLS-01", "TLS", {
        protocol: "TLSv1.3",
        certificateValid: true,
        hostnameMatches: true,
      }),
      ...(["HEAD", "GET"] as const).map((method) =>
        makeCheck("DS-HTTP-01", method, {
          statusCode: 200,
          redirectedToHttps: true,
          finalScheme: "https",
        }),
      ),
      makeCheck("DS-HDR-01", "GET", {
        finalScheme: "https",
        hsts: true,
        nosniff: true,
        frameProtection: true,
        referrerPolicy: true,
        csp: true,
      }),
    ];
  }

  function makeDomainV1Checks(): ScanCheck[] {
    const checks = makeTransportV1Checks().map((check) => ({
      ...check,
      limitation:
        "Resultado limitado a las rutas públicas declaradas del perfil domain-v1.",
    }));
    checks.push({
      ...CHECK,
      controlId: "DS-PRIV-05",
      method: "GET",
      status: "pass",
      summary: "Cookies en respuesta inicial: 0; coincidencias con la tabla local Analytics/Marketing: 0; sin atributo Secure: 0. No se interactuó con el banner de consentimiento.",
      limitation:
        "Resultado limitado a las rutas públicas declaradas del perfil domain-v1.",
      evidence: {
        inspected: true,
        cookieCount: 0,
        insecureCookieCount: 0,
        catalogMatchCount: 0,
        consentPromptDetected: true,
      },
    });
    return checks;
  }

  function makeDomainV2Checks(): ScanCheck[] {
    const checks = makeDomainV1Checks().map((check) => ({
      ...check,
      status: "pass" as const,
      summary: check.controlId === "DS-PRIV-05"
        ? check.summary
        : `Comprobación ${check.controlId}: pass.`,
      limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v2.",
    }));
    checks.push(
      {
        ...CHECK,
        controlId: "DS-PRIV-06",
        method: "GET",
        status: "pass",
        summary: "Comprobación DS-PRIV-06: pass.",
        limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v2.",
        evidence: { inspected: true, thirdPartyResourceReferences: 2, knownTrackingResourceReferences: 0 },
      },
      {
        ...CHECK,
        controlId: "DS-QUAL-02",
        method: "GET",
        status: "pass",
        summary: "Comprobación DS-QUAL-02: pass.",
        limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v2.",
        evidence: { inspected: true, responseTimeMs: 800, responseBytes: 40_000 },
      },
    );
    return checks;
  }

  function makeEligibleDomainV3Checks(): ScanCheck[] {
    return [
      ...makeDomainV2Checks(),
      {
        ...CHECK,
        controlId: "DS-TLS-02",
        method: "TLS",
        status: "pass",
        summary: "Comprobación DS-TLS-02: pass.",
        limitation: "Resultado limitado a las rutas públicas declaradas del perfil domain-v3.",
        evidence: { tls10Accepted: false, tls11Accepted: false, tls12Accepted: true, tls13Accepted: true },
      },
    ];
  }

  function safeDnsCheck(evidence: Record<string, unknown> = {}): ScanCheck {
    return {
      ...CHECK,
      summary: "Comprobación DS-DNS-01: unknown.",
      limitation:
        "Resultado limitado a las rutas públicas declaradas del perfil controls-v1.",
      evidence,
    };
  }

  function makePassingControls(): ScanCheck[] {
    const evidenceByControl: Record<string, Record<string, unknown>> = {
      "DS-DNS-01": {
        addressClass: "public",
        aRecordCount: 1,
        aaaaRecordCount: 0,
      },
      "DS-TLS-01": {
        protocol: "TLSv1.3",
        certificateValid: true,
        hostnameMatches: true,
      },
      "DS-TLS-02": {
        tls10Accepted: false,
        tls11Accepted: false,
        tls12Accepted: true,
        tls13Accepted: true,
      },
      "DS-HTTP-01": {
        statusCode: 200,
        redirectedToHttps: true,
        finalScheme: "https",
      },
      "DS-HDR-01": {
        hsts: true,
        nosniff: true,
        frameProtection: true,
        referrerPolicy: true,
        csp: true,
      },
      "DS-PRIV-01": { thirdPartyAttempts: 0, blockedRequests: 0 },
      "DS-PRIV-02": {
        cookieCount: 0,
        insecureCookieCount: 0,
        thirdPartyCookieCount: 0,
        inspected: true,
      },
      "DS-PRIV-03": { mixedContentCount: 0, insecureNavigationCount: 0 },
      "DS-QUAL-01": {
        documentStatusCode: 200,
        failedEssentialResourceCount: 0,
      },
    };
    const methodByControl: Record<string, string> = {
      "DS-DNS-01": "DNS",
      "DS-TLS-01": "TLS",
      "DS-TLS-02": "TLS",
    };
    return Object.entries(evidenceByControl).map(([controlId, evidence]) => ({
      ...CHECK,
      controlId,
      status: "pass",
      summary: `Comprobación ${controlId}: pass.`,
      method: methodByControl[controlId] ?? "GET",
      evidence,
    }));
  }

  const CHECK: ScanCheck = {
    controlId: "DS-DNS-01",
    status: "unknown",
    required: true,
    severity: "high",
    observedAt: TEST_NOW,
    targetPath: "/",
    method: "DNS",
    summary: "Comprobación DS-DNS-01: unknown.",
    limitation:
      "Resultado limitado a las rutas públicas declaradas del perfil controls-v1.",
    evidence: {},
  };
});
