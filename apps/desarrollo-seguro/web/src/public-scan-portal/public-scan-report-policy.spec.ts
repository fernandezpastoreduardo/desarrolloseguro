import { describe, expect, it } from "vitest";
import { PUBLIC_REPORT } from "./public-scan-portal.fixtures.js";
import {
  isDomainStatus,
  isPublicReport,
  isPublicReportHistory,
} from "./public-scan-report-policy.js";

function scoredReport() {
  const ethicsAssessment = {
    ...PUBLIC_REPORT.ethicsAssessment,
    score: 100,
    assessedCriteria: 8,
    maturity: "broad",
    criteria: PUBLIC_REPORT.ethicsAssessment.criteria.map((criterion) => ({ ...criterion, status: "pass" })),
  };
  const privacyAssessment = {
    policyVersion: "privacy-v1",
    score: 80,
    assessedCriteria: 3,
    unknownCriteria: 0,
    notApplicableCriteria: 2,
    totalCriteria: 5,
    evidence: { cookieNames: [], providers: [], domains: [] },
    criteria: [
      { id: "preference-before-tracking", label: "Antes de elegir", status: "evaluated", weight: 30, deduction: 6, awarded: 24, confirmedFindings: 1, unknownFindings: 0 },
      { id: "contextual-excess", label: "Exceso", status: "not_applicable", weight: 10, deduction: null, awarded: null, confirmedFindings: 0, unknownFindings: 0 },
      { id: "choice-parity", label: "Opciones", status: "evaluated", weight: 20, deduction: 8, awarded: 12, confirmedFindings: 1, unknownFindings: 0 },
      { id: "rejection-persistence", label: "Rechazo", status: "evaluated", weight: 20, deduction: 0, awarded: 20, confirmedFindings: 0, unknownFindings: 0 },
      { id: "vendor-controls", label: "Proveedores", status: "not_applicable", weight: 20, deduction: null, awarded: null, confirmedFindings: 0, unknownFindings: 0 },
    ],
  };
  return {
    ...PUBLIC_REPORT,
    verdict: "inconclusive",
    ethicsAssessment,
    privacyAssessment,
    globalAssessment: {
      ...PUBLIC_REPORT.globalAssessment,
      status: "scored",
      score: 90,
      legalViolationAccredited: false,
      ethicsCoverage: { assessedCriteria: 8, totalCriteria: 8 },
      privacyCoverage: { assessedCriteria: 3, unknownCriteria: 0, notApplicableCriteria: 2, totalCriteria: 5 },
    },
  };
}

function accreditedFinding() {
  return {
    ruleId: "lssi-cookie-no-prior-consent-v1",
    ruleVersion: "1.0.0",
    status: "accredited",
    title: "Cookie no esencial antes del consentimiento",
    description: "Se observó una cookie de analítica antes de que se eligiera una opción.",
    jurisdiction: "ES",
    articles: ["22.2", "38.4.g", "39.1.c", "43.1"].map((article) => ({
      law: "LSSI",
      article,
      url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758",
    })),
    infringementClass: "minor",
    sanction: { type: "statutory_maximum", currency: "EUR", maximum: 30000 },
    authority: "Agencia Española de Protección de Datos",
    evidence: [{
      flow: "initial",
      phase: "before_choice",
      capturedAtMs: 1,
      cookieName: "_ga",
      cookieDomain: "example.com",
      provider: "Google Analytics",
      purpose: "Analítica de uso.",
      attributionRuleId: "google-analytics-cookie-ga-v1",
      correlatedRequestHosts: ["www.googletagmanager.com"],
    }],
    evidenceComplete: true,
  };
}

describe("public scan report policy", () => {
  it("preserves report, domain-status, and history validation through the module boundary", () => {
    expect(isPublicReport(PUBLIC_REPORT)).toBe(true);
    expect(isPublicReport({ ...PUBLIC_REPORT, id: "invalid" })).toBe(false);
    expect(isPublicReport({ ...PUBLIC_REPORT, scope: ["//outside.example/"] })).toBe(false);
    expect(isPublicReport({ ...PUBLIC_REPORT, verdict: "fail" })).toBe(false);

    const status = {
      hostname: "example.com",
      enrollment: "on_demand",
      state: "fresh",
      failureCode: null,
      activeJobId: null,
      lastReport: PUBLIC_REPORT,
      checkedAt: "2026-11-03T08:01:00.000Z",
    };
    expect(isDomainStatus(status)).toBe(true);
    expect(isDomainStatus({ ...status, lastReport: { ...PUBLIC_REPORT, id: "invalid" } })).toBe(false);

    const failedStatus = {
      ...status,
      state: "failed",
      failureCode: "executor_failed",
      failureDiagnostic: {
        stage: "result_assembly",
        code: "scan_evidence_invalid",
        checkFailure: {
          controlId: "DS-QUAL-02",
          status: "fail",
          probeErrorCode: "response_size_limit_exceeded",
        },
      },
      lastReport: null,
    };
    expect(isDomainStatus(failedStatus)).toBe(true);
    expect(isDomainStatus({ ...failedStatus, failureDiagnostic: { ...failedStatus.failureDiagnostic, message: "private error" } })).toBe(true);

    const historyEntry = {
      id: PUBLIC_REPORT.id,
      hostname: PUBLIC_REPORT.hostname,
      profileVersion: PUBLIC_REPORT.profileVersion,
      completedAt: PUBLIC_REPORT.completedAt,
      expiresAt: PUBLIC_REPORT.expiresAt,
      verdict: PUBLIC_REPORT.verdict,
      globalAssessment: PUBLIC_REPORT.globalAssessment,
      score: null,
      assessedCriteria: 1,
      totalCriteria: 8,
      certificationState: null,
    };
    expect(isPublicReportHistory([historyEntry])).toBe(true);
    expect(isPublicReportHistory(Array.from({ length: 13 }, () => historyEntry))).toBe(false);
  });

  it("preserves the scored global assessment consistency gate", () => {
    const report = scoredReport();
    expect(isPublicReport(report)).toBe(true);
    expect(isPublicReport({
      ...report,
      globalAssessment: { ...report.globalAssessment, score: 89 },
    })).toBe(false);
    expect(isPublicReport({
      ...report,
      globalAssessment: { ...report.globalAssessment, status: "review", score: null },
    })).toBe(false);
  });

  it("accepts an Ethics-only provisional score while preserving historical v2 reports", () => {
    const report = {
      ...PUBLIC_REPORT,
      privacyAssessment: null,
      ethicsAssessment: {
        ...PUBLIC_REPORT.ethicsAssessment,
        score: 44,
        assessedCriteria: 7,
        criteria: PUBLIC_REPORT.ethicsAssessment.criteria.map((criterion, index) => ({
          ...criterion,
          status: index === 7 ? "unknown" : index < 4 ? "pass" : "fail",
        })),
      },
      globalAssessment: {
        ...PUBLIC_REPORT.globalAssessment,
        policyVersion: "mvp-global-v3",
        status: "review",
        score: 44,
        ethicsCoverage: { assessedCriteria: 7, totalCriteria: 8 },
        privacyCoverage: null,
      },
    };

    expect(isPublicReport(report)).toBe(true);
    expect(isPublicReport({
      ...report,
      globalAssessment: { ...report.globalAssessment, score: 45 },
    })).toBe(false);
    expect(isPublicReport(PUBLIC_REPORT)).toBe(true);
  });

  it("accepts the public output shape without sanction data (AMT2)", () => {
    const report = scoredReport();
    const full = accreditedFinding();
    const publicFinding = {
      ruleId: full.ruleId,
      ruleVersion: full.ruleVersion,
      status: full.status,
      title: full.title,
      description: full.description,
      jurisdiction: full.jurisdiction,
      articles: [{ law: "LSSI", article: "22.2", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" }],
      authority: full.authority,
      evidence: full.evidence,
      evidenceComplete: full.evidenceComplete,
    };
    const legalReport = {
      ...report,
      verdict: "fail",
      checks: report.checks.map((check) => ({ ...check, status: "fail" })),
      legalCookieFindings: [publicFinding],
      globalAssessment: { ...report.globalAssessment, score: 0, legalViolationAccredited: true },
    };
    expect(isPublicReport(legalReport)).toBe(true);
    expect(isPublicReport({
      ...legalReport,
      legalCookieFindings: [accreditedFinding()],
    })).toBe(true);
    expect(isPublicReport({
      ...legalReport,
      legalCookieFindings: [{ ...publicFinding, sanction: accreditedFinding().sanction }],
    })).toBe(false);
  });


  it("requires accredited legal findings to match a zero global score", () => {
    const report = scoredReport();
    const legalReport = {
      ...report,
      verdict: "fail",
      checks: report.checks.map((check) => ({ ...check, status: "fail" })),
      legalCookieFindings: [accreditedFinding()],
      globalAssessment: {
        ...report.globalAssessment,
        score: 0,
        legalViolationAccredited: true,
      },
    };
    expect(isPublicReport(legalReport)).toBe(true);
    expect(isPublicReport({
      ...legalReport,
      globalAssessment: { ...legalReport.globalAssessment, score: 1 },
    })).toBe(false);
    expect(isPublicReport({
      ...legalReport,
      globalAssessment: { ...legalReport.globalAssessment, legalViolationAccredited: false },
    })).toBe(false);
  });
});
