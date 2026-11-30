import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assessProcessorTransparency,
  canonicalizeForSignature,
  createInternalAuditSampleRef,
  INTERNAL_AUDIT_CRITERIA,
  runInternalAudit,
  toInternalAuditPublicSummary,
  type InternalAuditSignal,
} from "@desarrolloseguro/core";
import { PostgresScanStore, type ScanCheck } from "@desarrolloseguro/persistence";
import { ProcessorAuditorClient } from "./processor-auditor-client.js";
import { ProcessorAuditorScanExecutor } from "./processor-auditor-scan-executor.js";
import { ScanJobProcessor } from "./scan-job-processor.js";
import { startProcessorAuditor } from "./processor-auditor-server.js";

const TEST_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const TEST_POSTGRES_ISOLATED = process.env.DS_TEST_POSTGRES_ISOLATED;
const HOSTNAME = "grumphya.com";
const OBSERVED_AT = new Date().toISOString();
const OBSERVED_AT_MS = Date.parse(OBSERVED_AT);
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const REQUEST = {
  policyVersion: "beta-d-0.1",
  hostname: HOSTNAME,
  environment: "production",
  auditor: "desarrollo-seguro",
  scopes: ["infrastructure", "application", "authentication", "quality", "privacy", "ethics", "ai"],
  evidenceRetentionDays: 7,
} as const;
const RESOURCES = [
  { resource: "infrastructure_snapshot", path: "/audit/infrastructure" },
  { resource: "deployment_attestation", path: "/audit/deployment" },
  { resource: "dependency_inventory", path: "/audit/dependencies" },
  { resource: "synthetic_browser_flow", path: "/audit/auth" },
  { resource: "performance_observation", path: "/audit/quality" },
  { resource: "privacy_observation", path: "/audit/privacy" },
  { resource: "ai_observation", path: "/audit/ai" },
] as const;
const REASONS: Record<keyof typeof INTERNAL_AUDIT_CRITERIA, string> = {
  "infrastructure.tls": "infrastructure_transport_verified",
  "infrastructure.headers": "security_headers_verified",
  "infrastructure.network": "network_surface_allowlisted",
  "application.dependencies": "dependency_risk_not_observed",
  "application.secrets": "secrets_not_in_image",
  "authentication.authorization": "authorization_flow_passed",
  "quality.e2e": "report_flow_loaded",
  "quality.accessibility": "accessibility_critical_violations",
  "performance.page_load": "response_time",
  "privacy.cookies": "essential_storage_only_before_consent",
  "privacy.third_parties": "third_party_request_count",
  "privacy.consent": "consent_state_respected",
  "ethics.transparency": "privacy_notice_present",
  "ai.disclosure": "ai_disclosure_present",
};
const RESOURCE_CRITERIA: Record<string, readonly (keyof typeof INTERNAL_AUDIT_CRITERIA)[]> = {
  infrastructure_snapshot: ["infrastructure.tls", "infrastructure.headers", "infrastructure.network"],
  deployment_attestation: ["application.secrets"],
  dependency_inventory: ["application.dependencies"],
  synthetic_browser_flow: ["authentication.authorization"],
  performance_observation: ["quality.e2e", "quality.accessibility", "performance.page_load"],
  privacy_observation: ["privacy.cookies", "privacy.third_parties", "privacy.consent", "ethics.transparency"],
  ai_observation: ["ai.disclosure"],
};

const describePostgres = isSafeTestTarget() ? describe : describe.skip;

describePostgres.sequential("internal audit socket to PostgreSQL report", () => {
  let pool: Pool;
  let store: PostgresScanStore;
  let socketDirectory: string | undefined;
  let auditor: Awaited<ReturnType<typeof startProcessorAuditor>> | undefined;

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) return;
    pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
    store = new PostgresScanStore(pool);
    if (!await store.healthCheck()) throw new Error("isolated_postgres_unavailable");
  });

  beforeEach(async () => {
    await clearTestData();
    await store.ensureDomain(HOSTNAME, "monitored", "domain-v3");
  });

  afterEach(async () => {
    await auditor?.close();
    auditor = undefined;
    if (socketDirectory) await rm(socketDirectory, { recursive: true, force: true });
    socketDirectory = undefined;
  });

  afterAll(async () => {
    await clearTestData();
    await pool?.end();
  });

  it("runs the signed seven-resource audit through the real socket and persists its 14-criterion report", async () => {
    const queued = await store.ensureFreshScan({
      hostname: HOSTNAME,
      profileVersion: "domain-v3",
      trigger: "requested",
    });
    expect(queued.kind).toBe("queued");

    socketDirectory = await mkdtemp(join(tmpdir(), "a-"));
    const socketPath = join(socketDirectory, "s");
    const uid = process.getuid?.() ?? 0;
    const gid = process.getgid?.() ?? 0;
    let expectedSummary: ReturnType<typeof toInternalAuditPublicSummary> | undefined;
    let runnerOutcome: Awaited<ReturnType<typeof runInternalAudit>> | undefined;
    auditor = await startProcessorAuditor(
      {},
      { socketPath, socketUid: uid, socketGid: gid },
      async () => assessProcessorTransparency({ status: "auditor_error" }),
      async () => {
        runnerOutcome = await runInternalAudit(buildRunnerInput());
        if (runnerOutcome.status === "completed") expectedSummary = toInternalAuditPublicSummary(runnerOutcome.report);
        return runnerOutcome;
      },
    );

    const telemetry: unknown[] = [];
    const wrappedExecutor = new ProcessorAuditorScanExecutor(
      { execute: async () => buildScanResult() },
      new ProcessorAuditorClient({ socketPath, expectedSocketUid: uid, expectedSocketGid: gid }),
      "fixture-release",
      (event) => telemetry.push(event),
    );
    const processor = new ScanJobProcessor(store, wrappedExecutor);
    await expect(processor.processNext()).resolves.toBe("completed");

    expect(runnerOutcome?.status).toBe("completed");
    if (runnerOutcome?.status !== "completed") return;
    expect(runnerOutcome.completedOperations).toBe(7);
    expect(runnerOutcome.totalOperations).toBe(7);
    expect(expectedSummary?.criteria).toHaveLength(14);

    const snapshot = await store.readPublicDomainSnapshot(HOSTNAME);
    const reportId = snapshot?.lastReport?.id;
    expect(reportId).toBeTruthy();
    const report = await store.readPublicReport(reportId ?? "");
    expect(report?.internalAuditSummary).toEqual(expectedSummary);
    expect(report?.internalAuditSummary?.criteria).toHaveLength(14);
    expect(report?.internalAuditSummary?.criteria.map(({ id, status }) => ({ id, status })))
      .toEqual(expectedSummary?.criteria.map(({ id, status }) => ({ id, status })));
    expect(report?.internalAuditDiagnostic).toEqual({
      policyVersion: "internal-audit-diagnostic-v1",
      status: "completed",
      stage: "complete",
      completedOperations: 7,
      totalOperations: 7,
      summaryStatus: "review",
    });
    expect(telemetry).toContainEqual(expect.objectContaining({
      type: "internal_audit_diagnostic",
      diagnostic: expect.objectContaining({ status: "completed", completedOperations: 7, totalOperations: 7 }),
    }));
  });

  async function clearTestData(): Promise<void> {
    if (!pool) return;
    await pool.query(`TRUNCATE ds_scan_metrics, ds_check_results, ds_scan_runs, ds_scan_jobs, ds_domains CASCADE`);
  }
});

function buildRunnerInput() {
  const signals = Object.keys(INTERNAL_AUDIT_CRITERIA).map((criterionId) => ({
    criterionId: criterionId as keyof typeof INTERNAL_AUDIT_CRITERIA,
    status: "unknown" as const,
    reasonCode: REASONS[criterionId as keyof typeof INTERNAL_AUDIT_CRITERIA],
    value: null,
    unit: criterionId === "quality.accessibility" ? "count" as const
      : criterionId === "performance.page_load" ? "milliseconds" as const : "boolean" as const,
    ...(criterionId === "quality.accessibility" ? { limit: 0 }
      : criterionId === "performance.page_load" ? { limit: 2_500 } : {}),
  } satisfies InternalAuditSignal));
  const signalsByCriterion = new Map(signals.map((signal) => [signal.criterionId, signal]));
  const envelopeForResource = (resource: string) => {
    const resourceSignals = RESOURCE_CRITERIA[resource]?.map((criterionId) => signalsByCriterion.get(criterionId));
    if (!resourceSignals?.length || resourceSignals.some((signal) => !signal)) {
      throw new Error("integration_fixture_signal_set_invalid");
    }
    const resolvedSignals = resourceSignals as InternalAuditSignal[];
    return {
      observedAt: OBSERVED_AT,
      sampleRef: createInternalAuditSampleRef(resolvedSignals),
      signals: resolvedSignals,
    };
  };
  return {
    request: REQUEST,
    auditRef: `sha256:${"a".repeat(64)}`,
    observedAt: OBSERVED_AT,
    operations: RESOURCES.map(({ resource, path }) => ({ resource, method: "GET", hostname: HOSTNAME, path })),
    fetcher: async (url: string) => ({
      ok: true,
      status: 200,
      headers: { get: (name: string) => name.toLowerCase() === "content-type" ? "application/json" : null },
      json: async () => signAuditEvidence(envelopeForResource(RESOURCES.find(({ path }) => path === new URL(url).pathname)?.resource ?? "")),
    }),
    auth: {
      technicalJwt: () => "test-technical-jwt",
      releaseAttestationPublicKeys: new Map([["fixture-release", publicKey]]),
      clock: () => new Date(OBSERVED_AT_MS + 1_000),
    },
  };
}

function signAuditEvidence(evidence: unknown): unknown {
  const unsigned = {
    schemaVersion: "beta-d-0.2",
    observedAt: OBSERVED_AT,
    validUntil: new Date(OBSERVED_AT_MS + 30 * 60_000).toISOString(),
    environment: "production",
    deploymentDigest: `sha256:${"b".repeat(64)}`,
    cardinality: 1,
    evidence,
  };
  const signature = sign(null, Buffer.from(canonicalizeForSignature(unsigned)), privateKey).toString("base64url");
  return { ...unsigned, attestation: { alg: "EdDSA", kid: "fixture-release", signature } };
}

function buildScanResult() {
  const now = new Date();
  return {
    scannerVersion: "internal-audit-postgres-fixture",
    startedAt: new Date(now.getTime() - 1_000),
    completedAt: now,
    verdict: "pass" as const,
    scope: ["/"],
    checks: makeEligibleDomainV3Checks(now),
    metrics: { requestsCount: 0, bytesCount: 0, durationMs: 1, pagesCount: 1 },
  };
}

function makeEligibleDomainV3Checks(observedAt: Date): ScanCheck[] {
  const check = (controlId: string, method: string, evidence: Record<string, unknown>): ScanCheck => ({
    controlId,
    status: "pass",
    required: true,
    severity: "medium",
    observedAt,
    targetPath: "/",
    method,
    summary: `Comprobación ${controlId}: pass.`,
    limitation: "Fixture local de recorrido interno de auditoría.",
    evidence,
  });
  return [
    check("DS-DNS-01", "DNS", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
    check("DS-TLS-01", "TLS", { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true }),
    check("DS-HTTP-01", "HEAD", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
    check("DS-HTTP-01", "GET", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
    check("DS-HDR-01", "GET", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true }),
    check("DS-PRIV-05", "GET", { inspected: true, cookieCount: 0, insecureCookieCount: 0, catalogMatchCount: 0, consentPromptDetected: true }),
    check("DS-PRIV-06", "GET", { inspected: true, thirdPartyResourceReferences: 0, knownTrackingResourceReferences: 0 }),
    check("DS-QUAL-02", "GET", { inspected: true, responseTimeMs: 800, responseBytes: 40_000 }),
    check("DS-TLS-02", "TLS", { tls10Accepted: false, tls11Accepted: false, tls12Accepted: true, tls13Accepted: true }),
  ];
}

function isSafeTestTarget(): boolean {
  if (TEST_POSTGRES_ISOLATED !== "1" || !TEST_DATABASE_URL) return false;
  try {
    const url = new URL(TEST_DATABASE_URL);
    const databaseName = decodeURIComponent(url.pathname.slice(1));
    return (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
      ["localhost", "127.0.0.1", "::1"].includes(url.hostname) &&
      databaseName.startsWith("development_security_test_") && url.search === "" && url.hash === "";
  } catch {
    return false;
  }
}
