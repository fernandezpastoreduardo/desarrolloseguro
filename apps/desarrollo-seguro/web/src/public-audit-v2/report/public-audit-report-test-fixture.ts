import {
  calculatePublicAuditRubricV2,
  calculatePublicAuditRubricV1,
  parsePublicAuditPublicReportV2,
  type PublicAuditPublishedReportV2,
} from "@desarrolloseguro/core";

const stages = ["target_resolution", "navigation", "capture", "consent", "deterministic_checks", "luna_analysis", "persistence"] as const;
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174204";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174205";
const FINDING_ID = "123e4567-e89b-42d3-a456-426614174201";
const EVIDENCE_ID = "123e4567-e89b-42d3-a456-426614174202";
const ATTRIBUTION_EVIDENCE_ID = "123e4567-e89b-42d3-a456-426614174203";
const timestamp = "2026-12-10T12:00:00.000Z";
const startedAt = "2026-12-10T11:58:00.000Z";

export function publicAuditReportFixture(
  mode: "complete" | "incomplete" = "complete",
): Record<string, unknown> {
  const essentialObservationStatus = mode === "complete" ? "complete" : "incomplete";
  const hasFinding = mode === "complete";
  const findings = hasFinding ? [{
    findingId: FINDING_ID,
    findingCode: "analytics_before_choice",
    classification: "privacy",
    phase: "before_consent",
    status: "accredited",
    severity: "moderate",
    certainty: "confirmed",
    evidenceRefs: [EVIDENCE_ID],
    sourceRefs: ["auditor-measurement"],
    legalBasisRefs: [],
  }] : [];
  const factGroups = hasFinding ? [{
    factGroupRef: "tracking-before-consent",
    findingIds: [FINDING_ID],
    evidenceRefs: [EVIDENCE_ID],
  }] : [];
  const rubric = calculatePublicAuditRubricV1({
    essentialObservationStatus,
    findings: findings as never,
    factGroups,
    evidenceRefs: [EVIDENCE_ID],
    sourceRefs: ["auditor-measurement"],
  });
  const stageState = mode === "complete" ? "complete" : "incomplete";
  const causeCode = mode === "complete" ? undefined : "evidence_sanitization_failed";
  const diagnostics = mode === "complete" ? [] : [{
    stage: "capture",
    code: "evidence_sanitization_failed",
    effect: "essential_observation_failed",
    controlId: "DS-PRIV-01",
  }];
  return {
    policyVersion: "public-audit-published-report-v1",
    reportId: REPORT_ID,
    runId: REPORT_ID,
    hostname: "example.org",
    finalHostname: "www.example.org",
    profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-audit-rules-v1",
    rubricVersion: rubric.rubricVersion,
    presentationCatalogVersion: "public-audit-published-copy-v1",
    summaryCode: mode === "complete" ? "accredited_findings" : "audit_incomplete",
    status: mode,
    startedAt,
    completedAt: timestamp,
    redirectChain: [{ fromHostname: "example.org", toHostname: "www.example.org", statusCode: 301 }],
    timeline: stages.map((stage, index) => {
      const state = stage === "capture" ? stageState : "complete";
      return {
        stage,
        state,
        ...(state !== "complete" && causeCode ? { causeCode } : {}),
        ...(index === 0 ? { startedAt: timestamp, completedAt: timestamp } : {}),
      };
    }),
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: hasFinding ? [{
      controlId: "DS-PRIV-01",
      phase: "before_consent",
      observedAt: timestamp,
      status: "observed",
      outcome: "fail",
      causeCode: null,
      evidenceRefs: [EVIDENCE_ID],
    }] : [],
    findings,
    factGroups,
    score: rubric.score === null
      ? { policyVersion: "public-audit-score-v1", rubricVersion: rubric.rubricVersion, state: "not_evaluable", value: null, reasonCodes: ["essential_observation_incomplete"], severityCaps: rubric.severityCaps }
      : { policyVersion: "public-audit-score-v1", rubricVersion: rubric.rubricVersion, state: "scored", value: rubric.score, reasonCodes: [], severityCaps: rubric.severityCaps },
    rubric,
    sources: [{
      sourceRef: "auditor-measurement",
      version: "auditor-measurement-v1",
      kind: "auditor_measurement",
      issuer: "Desarrollo Seguro",
      title: "Registro de observación de red",
      url: "https://desarrolloseguro.org/metodologia.html",
      jurisdiction: "GLOBAL",
      language: "es",
      revision: "1",
      license: "Proprietary",
      retrievedAt: timestamp,
      reviewedAt: timestamp,
    }],
    evidence: [{
      evidenceRef: EVIDENCE_ID,
      type: "network",
      phase: "before_consent",
      observedAt: timestamp,
      hostname: "analytics.example.net",
      resourceType: "script",
      scheme: "https",
      method: "GET",
      outcome: "completed",
      statusCode: 200,
      dataCategory: "network_metadata",
    }, ...(hasFinding ? [{
      evidenceRef: ATTRIBUTION_EVIDENCE_ID,
      type: "entity_attribution",
      phase: "before_consent",
      observedAt: timestamp,
      hostname: "analytics.example.net",
      attribute: "organization",
      value: "Example Analytics Ltd",
      sourceRefs: ["auditor-measurement"],
    }] : [])],
    recipientObservationStatus: hasFinding ? "observed" : "unknown",
    dataFlows: hasFinding ? [{
      phase: "before_consent",
      dataCategory: "network_metadata",
      destinationHostname: "analytics.example.net",
      evidenceRefs: [EVIDENCE_ID],
      certainty: "confirmed",
      recipient: {
        organization: {
          name: "Example Analytics Ltd",
          evidenceRefs: [ATTRIBUTION_EVIDENCE_ID],
          sourceRefs: ["auditor-measurement"],
        },
      },
    }] : [],
    legalConsequences: [],
    coverage: {
      observedControlCount: hasFinding ? 1 : 0,
      unobserved: mode === "incomplete" ? [{ controlId: "DS-PRIV-01", stage: "capture", causeCode: "evidence_sanitization_failed" }] : [],
      essentialObservationStatus,
    },
    diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics, limitations: [] },
    limitations: ["no_real_submission"],
  };
}

export type PublicAuditReportV2FixtureMode = "complete" | "incomplete" | "grave-cap" | "critical-cap" | "unknown-destination" | "browser-state" | "legitimate-interest";

/** Hecho inicial F0 con el texto aprobado (dictamen #6, pieza A). */
export const LEGITIMATE_INTEREST_FIXTURE = {
  phase: "F0",
  blockTitle: "Opciones de interés legítimo activas tras rechazar el consentimiento",
  text: "En el estado inicial del mecanismo de consentimiento se han observado una o más opciones de interés legítimo activadas por defecto. Este estado no acredita por sí solo la ejecución efectiva de los tratamientos asociados.",
} as const;

const COOKIE_ANALYTICS_EVIDENCE_ID = "123e4567-e89b-42d3-a456-426614174211";

/** Browser state rows (names, domains, attributes, recognition; never values) published before any choice. */
function browserStateEvidence(): Array<Record<string, unknown>> {
  const common = { phase: "before_consent", observedAt: timestamp };
  return [
    { ...common, evidenceRef: "123e4567-e89b-42d3-a456-426614174210", type: "cookie", hostname: "example.org", name: "sesion_publica", secure: true, httpOnly: true, sameSite: "lax", session: true, setBy: "http_response", firstParty: true, recognition: null },
    { ...common, evidenceRef: COOKIE_ANALYTICS_EVIDENCE_ID, type: "cookie", hostname: "google-analytics.com", name: "_ga", secure: false, httpOnly: false, sameSite: "unspecified", session: false, setBy: "script", firstParty: false, recognition: { origin: "curated", providerId: "google-analytics", category: "analytics" } },
    { ...common, evidenceRef: "123e4567-e89b-42d3-a456-426614174212", type: "cookie", hostname: "example.org", name: "_seed_track", secure: false, httpOnly: false, sameSite: "none", session: false, setBy: "unknown", firstParty: true, recognition: { origin: "seed", providerId: null, category: "unclassified_tracker" } },
    { ...common, evidenceRef: "123e4567-e89b-42d3-a456-426614174213", type: "web_storage", hostname: "example.org", storageKind: "local_storage", keyName: "clave no reconocida #1", recognition: null },
    { ...common, evidenceRef: "123e4567-e89b-42d3-a456-426614174214", type: "web_storage", hostname: "hotjar.com", storageKind: "indexed_db", keyName: "hjSession", recognition: { origin: "curated", providerId: "hotjar", category: "heatmap" } },
    { ...common, evidenceRef: "123e4567-e89b-42d3-a456-426614174215", type: "third_party_request", hostname: "google-analytics.com", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true, recognition: { origin: "curated", providerId: "google-analytics", category: "analytics" } },
    { ...common, evidenceRef: "123e4567-e89b-42d3-a456-426614174216", type: "third_party_request", hostname: "cdn.example.net", resourceType: "image", statusCode: null, outcome: "blocked", hasIdentifierParam: false, recognition: null },
  ];
}

/** Shared, parser-validated public DTO fixture for view and portal integration tests. */
export function publicAuditReportV2Fixture(mode: PublicAuditReportV2FixtureMode = "complete"): PublicAuditPublishedReportV2 {
  const isIncomplete = mode === "incomplete" || mode === "unknown-destination";
  const base = publicAuditReportFixture(isIncomplete ? "incomplete" : "complete");
  const findings = structuredClone(base.findings) as Array<Record<string, unknown>>;
  if (mode === "grave-cap" && findings[0]) findings[0].severity = "grave";
  if (mode === "critical-cap" && findings[0]) findings[0].severity = "critical";
  const browserState = mode === "browser-state";
  const evidence = browserState ? [...(base.evidence as unknown[]), ...browserStateEvidence()] : base.evidence;
  const v1FactGroups = base.factGroups as Array<Record<string, unknown>>;
  const factGroups = v1FactGroups.map((group) => ({ ...group, causalRuleRef: "privacy.analytics-before-choice.v1" }));
  const evidenceRefs = (evidence as Array<{ evidenceRef: string }>).map(({ evidenceRef }) => evidenceRef);
  const sourceRefs = (base.sources as Array<{ sourceRef: string }>).map(({ sourceRef }) => sourceRef);
  const rubric = calculatePublicAuditRubricV2({
    essentialObservationStatus: isIncomplete ? "incomplete" : "complete",
    findings: findings as never,
    factGroups: v1FactGroups.map(({ causalRuleRef: _causalRuleRef, ...group }) => group) as never,
    evidenceRefs,
    sourceRefs,
  });
  const finalHostname = mode === "unknown-destination" ? null : "www.example.org";
  const navigationEvents = createNavigationEvents(finalHostname);
  const severityCaps = rubric.severityCaps;
  const reportInput = {
    ...base,
    evidence,
    reportId: REPORT_ID,
    runId: RUN_ID,
    findings,
    modelAdvisories: [],
    ...(mode === "legitimate-interest" ? { legitimateInterestOptions: LEGITIMATE_INTEREST_FIXTURE } : {}),
    factGroups,
    rubricVersion: rubric.rubricVersion,
    rubric,
    profileVersion: "public-audit-v1",
    policyVersion: "public-audit-published-report-v2",
    timeline: (base.timeline as Array<Record<string, unknown>>).map((stage) => stage.state === "complete"
      ? stage : { ...stage, diagnosticCode: "assessment_incomplete" }),
    coverage: {
      ...(base.coverage as Record<string, unknown>),
      unobserved: ((base.coverage as { unobserved: Array<Record<string, unknown>> }).unobserved)
        .map((item) => ({ ...item, diagnosticCode: "assessment_incomplete" })),
    },
    finalHostname,
    finalScheme: finalHostname === null ? null : "https",
    causalGroupingVersion: "public-audit-fact-grouping-v1",
    navigationEventsVersion: "public-audit-navigation-events-v1",
    navigationEvents,
    deterministicMeasurements: createDeterministicMeasurements(isIncomplete),
    score: rubric.score === null
      ? {
          policyVersion: "public-audit-score-v2", rubricVersion: rubric.rubricVersion,
          state: "not_evaluable", value: null, reasonCodes: ["essential_observation_incomplete"], severityCaps,
        }
      : {
          policyVersion: "public-audit-score-v2", rubricVersion: rubric.rubricVersion,
          state: "scored", value: rubric.score, reasonCodes: [], severityCaps,
        },
    ...(finalHostname === null ? { redirectChain: [] } : {}),
    ...(mode === "unknown-destination" ? {
      status: "incomplete",
      summaryCode: "audit_incomplete",
      timeline: (base.timeline as Array<Record<string, unknown>>).map((stage) => stage.stage === "navigation"
        ? { ...stage, state: "incomplete", causeCode: "redirect_origin_not_allowlisted", diagnosticCode: "assessment_incomplete" }
        : stage.state === "complete" ? stage : { ...stage, diagnosticCode: "assessment_incomplete" }),
      coverage: {
        ...(base.coverage as { unobserved: Array<Record<string, unknown>> }),
        essentialObservationStatus: "incomplete",
        unobserved: [
          ...(base.coverage as { unobserved: Array<Record<string, unknown>> }).unobserved
            .map((item) => ({ ...item, diagnosticCode: "assessment_incomplete" })),
          { controlId: "DS-HTTP-01", stage: "navigation", causeCode: "redirect_origin_not_allowlisted", diagnosticCode: "assessment_incomplete" },
        ],
      },
      diagnostics: {
        ...(base.diagnostics as { policyVersion: string; diagnostics: Array<Record<string, unknown>>; limitations: unknown[] }),
        diagnostics: [...(base.diagnostics as { diagnostics: Array<Record<string, unknown>> }).diagnostics,
          { stage: "navigation", code: "redirect_origin_not_allowlisted", effect: "coverage_gap", controlId: "DS-HTTP-01" }],
      },
    } : {}),
  };
  return parsePublicAuditPublicReportV2(reportInput);
}

function createNavigationEvents(finalHostname: string | null) {
  const requests = [
    { navigationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", branch: "reject" },
    { navigationId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", branch: "accept_withdraw" },
  ].map(({ navigationId, branch }) => ({
    navigationId,
    branch,
    phase: "before_consent",
    checkpoint: "initial",
    requestedDocumentHostname: "example.org",
    requestedDocumentStatusCode: finalHostname === null ? 200 : 301,
    requestedDocumentObservedAt: timestamp,
    requestedDocumentScheme: "https",
    finalHostname,
    finalScheme: finalHostname === null ? null : "https",
  }));
  const redirects = finalHostname === null ? [] : requests.map(({ navigationId, branch }) => ({
    navigationId,
    branch,
    phase: "before_consent",
    checkpoint: "initial",
    sequence: 1,
    observedAt: timestamp,
    fromHostname: "example.org",
    fromScheme: "https",
    toHostname: finalHostname,
    toScheme: "https",
    statusCode: 301,
    destinationStatusCode: 200,
    destinationObservedAt: timestamp,
  }));
  return { navigationEventsVersion: "public-audit-navigation-events-v1", requestedNavigations: requests, redirectChain: redirects, documentNavigations: [] };
}

function createDeterministicMeasurements(incomplete: boolean) {
  const evidenceRef = "measurement-dns-example-org";
  return {
    policyVersion: "public-audit-deterministic-measurements-v1",
    requestId: REQUEST_ID,
    evidence: incomplete ? [] : [{
      evidenceRef,
      kind: "dns",
      phase: "before_consent",
      observedAt: timestamp,
      branch: "reject",
      checkpoint: "initial",
      hostname: "example.org",
      status: "resolved",
      aRecordCount: 1,
      aaaaRecordCount: 0,
      addressClass: "all_public",
      authorization: "authorized",
    }],
    observations: [{
      policyVersion: "public-audit-deterministic-observation-v1",
      observationRef: "measurement-dns-observation",
      controlId: "DS-DNS-01",
      phase: "before_consent",
      status: incomplete ? "unknown" : "observed",
      outcome: incomplete ? "inconclusive" : "observed",
      causeCode: incomplete ? "capture_observation_incomplete" : null,
      observedAt: incomplete ? null : timestamp,
      evidenceRefs: incomplete ? [] : [evidenceRef],
    }],
  };
}
