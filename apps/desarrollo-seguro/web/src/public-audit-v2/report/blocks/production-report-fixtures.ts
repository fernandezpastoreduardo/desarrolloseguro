import { calculatePublicAuditRubricV2, parsePublicAuditPublicReportV2, type PublicAuditPublishedReportV2 } from "@desarrolloseguro/core";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { MEASURED_CONSENT_NOTICE } from "../../test-support/legal-report-fixture.js";

/** Formas vistas en informes reales, validadas por el parser público (LOTE4B). */
type Json = Record<string, unknown>;

/**
 * Informe sin hallazgos con la observación esencial completa: análisis asistido omitido, aceptar y retirar no
 * ejecutados, sin terceros, sin observaciones de controles y con el resumen antiguo «incompleta».
 */
export function reportAsSeenInProduction(): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture("complete") as unknown as Json;
  const evidence = (base.evidence as Array<Json>).filter((row) => row.type === "network");
  const rubric = calculatePublicAuditRubricV2({
    essentialObservationStatus: "complete", findings: [], factGroups: [],
    evidenceRefs: evidence.map((row) => row.evidenceRef as string), sourceRefs: ["auditor-measurement"],
  });
  const rest: Json = { ...base };
  delete rest.legalConsequences;
  return parsePublicAuditPublicReportV2({
    ...rest,
    evidence,
    findings: [],
    factGroups: [],
    observations: [],
    rubric,
    score: { policyVersion: "public-audit-score-v2", rubricVersion: rubric.rubricVersion, state: "scored", value: 100, reasonCodes: [], severityCaps: [] },
    status: "incomplete",
    summaryCode: "audit_incomplete",
    timeline: (base.timeline as Array<Json>).map((stage) => stage.stage === "luna_analysis"
      ? { ...stage, state: "skipped", causeCode: "capture_observation_incomplete", diagnosticCode: "assessment_incomplete" }
      : stage),
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "unavailable", withdrawn: "unavailable" },
    recipientObservationStatus: "unknown",
    dataFlows: [],
    coverage: { observedControlCount: 0, unobserved: [], essentialObservationStatus: "complete" },
    diagnostics: {
      policyVersion: "public-audit-diagnostics-v1", diagnostics: [{ stage: "luna_analysis", code: "assessment_incomplete", effect: "stage_failed" }],
      limitations: [{ code: "accept_withdraw_not_executed_in_version", scope: "run" }],
    },
    limitations: ["no_real_submission", "accept_withdraw_not_executed_in_version"],
  });
}

/** Nota V3 sin cifra por observación esencial incompleta: no trae `dimensions`. */
export function reportWithScoreV3NotEvaluated(): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture("incomplete");
  return parsePublicAuditPublicReportV2({
    ...base,
    scoreV3: {
      score: null, unavailableReason: "essential_observation_incomplete", appliedCap: null, coverage: 0,
      completeness: "partial", provisional: false, resolvedChecks: 0, totalChecks: 5, appliedCapFindingRef: null,
    },
  });
}

const BEFORE_ID = "123e4567-e89b-42d3-a456-426614174301";
const AFTER_ID = "123e4567-e89b-42d3-a456-426614174302";

/** Guarda antes de preguntar y sigue guardando tras el rechazo: dos hallazgos graves, cada uno resta 50. */
export function reportWithStorageBeforeAndAfterReject(): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture("complete") as unknown as Json;
  const evidence = base.evidence as Array<Json>;
  const evidenceRef = (evidence.find((row) => row.type === "network") as Json).evidenceRef as string;
  const finding = (findingId: string, findingCode: string, phase: string) => ({
    findingId, findingCode, classification: "legal", phase, status: "accredited", severity: "grave", certainty: "confirmed",
    evidenceRefs: [evidenceRef], sourceRefs: ["auditor-measurement"], legalBasisRefs: ["auditor-measurement"],
  });
  const findings = [
    finding(BEFORE_ID, "tracking_storage_before_choice", "before_consent"),
    finding(AFTER_ID, "tracking_storage_persists_after_reject", "rejected"),
  ];
  const groups = [
    { factGroupRef: "before-choice", findingIds: [BEFORE_ID], evidenceRefs: [evidenceRef] },
    { factGroupRef: "after-reject", findingIds: [AFTER_ID], evidenceRefs: [evidenceRef] },
  ];
  const rubric = calculatePublicAuditRubricV2({
    essentialObservationStatus: "complete", findings: findings as never, factGroups: groups,
    evidenceRefs: evidence.map((row) => row.evidenceRef as string), sourceRefs: ["auditor-measurement"],
  });
  const rest: Json = { ...base };
  delete rest.legalConsequences;
  return parsePublicAuditPublicReportV2({
    ...rest,
    consentNotice: MEASURED_CONSENT_NOTICE,
    findings,
    observations: [],
    coverage: { ...(base.coverage as Json), observedControlCount: 0 },
    factGroups: groups.map((group) => ({ ...group, causalRuleRef: `tracker_storage_${group.factGroupRef.replace("-", "_")}_v1` })),
    rubric,
    score: { policyVersion: "public-audit-score-v2", rubricVersion: rubric.rubricVersion, state: "scored", value: rubric.score, reasonCodes: [], severityCaps: rubric.severityCaps },
    summaryCode: "confirmed_legal_violation",
    scoreV3: {
      score: 50, unavailableReason: null, appliedCap: null, coverage: 100, completeness: "complete", provisional: false,
      resolvedChecks: 5, totalChecks: 5, appliedCapFindingRef: null,
      dimensions: { privacy: { status: "scored", score: 100 }, legal: { status: "scored", score: 0 }, performance: { status: "scored", score: 80 } },
    },
  });
}

/** Búsqueda del control de rechazo concluida sin localizarlo (INC56): sin aviso o con aviso sin esa opción. */
export function reportWithoutRejectControl(
  code: "consent_notice_not_located" | "consent_reject_option_not_located",
): PublicAuditPublishedReportV2 {
  const base = reportAsSeenInProduction();
  return parsePublicAuditPublicReportV2({
    ...base,
    consentStates: { ...base.consentStates, rejected: "unavailable" },
    diagnostics: {
      ...base.diagnostics,
      limitations: [...base.diagnostics.limitations, { code, scope: "control", controlId: "DS-CONSENT-01" }],
    },
    limitations: [...base.limitations, code],
  });
}
