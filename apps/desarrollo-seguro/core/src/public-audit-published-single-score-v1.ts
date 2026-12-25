/**
 * Forma publicada de la nota única (spec `public-audit-v2-single-score.md` §6) y su lector. El productor y el lector usan
 * las mismas funciones: el lector rechaza cualquier informe cuya cifra, dimensiones o restas no se reproduzcan.
 */
import { performanceDimensionV3 } from "./public-audit-performance-dimension-v3.js";
import type { PublicAuditPerformanceMeasurementV1 } from "./public-audit-performance-measurement-v1.js";
import { PRIVACY_LEGAL_CONTROLS_V3, PRIVACY_LEGAL_CONTROL_IDS_V3, type PrivacyLegalControlIdV3 } from "./public-audit-privacy-legal-controls-v3.js";
import type { PublicAuditRubricGroupResultV2 } from "./public-audit-rubric-v2.js";
import {
  PUBLIC_AUDIT_SINGLE_SCORE_CONTROLS_V1,
  PUBLIC_AUDIT_SINGLE_SCORE_METHODOLOGY,
  PUBLIC_AUDIT_SINGLE_SCORE_POLICY_VERSION,
  PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION,
  assessPublicAuditSingleScoreV1,
  type PublicAuditSingleScoreAppliedCapV1,
  type PublicAuditSingleScoreControlV1,
  type PublicAuditSingleScoreInputV1,
  type PublicAuditSingleScoreResultV1,
  type PublicAuditSingleScoreUnavailableReasonV1,
} from "./public-audit-single-score-v1.js";

/** Rúbrica de un informe nuevo: solo los grupos y sus penalizaciones. Sin nota ni topes propios. */
export type PublicAuditRubricResultV4 = {
  rubricVersion: typeof PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION;
  groups: PublicAuditRubricGroupResultV2[];
};

/** La única cifra global de un informe nuevo, en `report.score`. */
export type PublicAuditPublishedSingleScoreV1 = {
  policyVersion: typeof PUBLIC_AUDIT_SINGLE_SCORE_POLICY_VERSION;
  rubricVersion: typeof PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION;
  methodology: typeof PUBLIC_AUDIT_SINGLE_SCORE_METHODOLOGY;
  state: "scored" | "not_evaluable";
  value: number | null;
  reasonCodes: PublicAuditSingleScoreUnavailableReasonV1[];
  appliedCap: PublicAuditSingleScoreAppliedCapV1 | null;
  coverage: number;
  provisional: boolean;
  resolvedChecks: number;
  totalChecks: number;
  dimensions: PublicAuditSingleScoreResultV1["dimensions"];
  controls: PublicAuditSingleScoreControlV1[];
};

export function publishPublicAuditSingleScoreV1(input: PublicAuditSingleScoreInputV1): PublicAuditPublishedSingleScoreV1 {
  const result = assessPublicAuditSingleScoreV1(input);
  return {
    policyVersion: PUBLIC_AUDIT_SINGLE_SCORE_POLICY_VERSION,
    rubricVersion: PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION,
    methodology: PUBLIC_AUDIT_SINGLE_SCORE_METHODOLOGY,
    state: result.score === null ? "not_evaluable" : "scored",
    value: result.score,
    reasonCodes: result.reasonCode === null ? [] : [result.reasonCode],
    appliedCap: result.appliedCap,
    coverage: result.coverage,
    provisional: result.provisional,
    resolvedChecks: result.resolvedChecks,
    totalChecks: result.totalChecks,
    dimensions: result.dimensions,
    controls: input.controls.map((control) => ({ ...control })),
  };
}

type RuleGroup = {
  readonly factGroupRef: string;
  readonly causalRuleRef: string;
  readonly evidenceRefs: readonly string[];
};

/**
 * Resta de cada control de Privacidad y Legal con grupos acreditados (ausente en el mapa: no hay hallazgo acreditado).
 * El mismo hecho —las mismas filas de evidencia— resta una sola vez dentro de una dimensión (dictamen 31), salvo L2:
 * no respetar un rechazo resta aparte de las cookies previas (decisión del usuario, 2026-12-25).
 */
export function publicAuditSingleScoreRuleDeductionsV1(
  factGroups: readonly RuleGroup[],
  rubricGroups: readonly Pick<PublicAuditRubricGroupResultV2, "factGroupRef" | "severity" | "consequencePenalty" | "distributionPenalty">[],
): Map<PrivacyLegalControlIdV3, number> {
  const scored = new Map(rubricGroups.filter(({ severity }) => severity !== "none")
    .map((group) => [group.factGroupRef, group.consequencePenalty + group.distributionPenalty]));
  const counted = new Map<string, number>();
  const deductions = new Map<PrivacyLegalControlIdV3, number>();
  for (const id of PRIVACY_LEGAL_CONTROL_IDS_V3) {
    for (const group of factGroups) {
      const penalty = scored.get(group.factGroupRef);
      if (group.causalRuleRef !== PRIVACY_LEGAL_CONTROLS_V3[id].ruleRef || penalty === undefined) continue;
      const refs = [...new Set(group.evidenceRefs)].sort().join("\u0000");
      const scope = id === "L2" ? id : PUBLIC_AUDIT_SINGLE_SCORE_CONTROLS_V1[id];
      const fact = `${scope}\u0000${refs === "" ? group.factGroupRef : refs}`;
      const previous = counted.get(fact) ?? 0;
      deductions.set(id, (deductions.get(id) ?? 0) + Math.max(0, penalty - previous));
      counted.set(fact, Math.max(previous, penalty));
    }
  }
  return deductions;
}

/**
 * Sin rechazo gratuito: el aviso ofrece pagar y no ofrece rechazar. Punto de entrada de la oferta del primer paso
 * (`mac/pago`): cuando se publique, se lee aquí; no hay otro detector.
 */
export function publicAuditSingleScoreRejectionRequiresPaymentV1(
  notice: { readonly options: readonly string[] } | undefined,
): boolean {
  return notice !== undefined && notice.options.includes("pay") && !notice.options.includes("reject");
}

export type PublicAuditSingleScoreReportContextV1 = {
  readonly consentNotice?: { readonly options: readonly string[] };
  readonly essentialObservation: "complete" | "incomplete" | "failed";
  readonly consentStageStatus: string | undefined;
  readonly factGroups: readonly (RuleGroup & { readonly findingIds: readonly string[] })[];
  readonly rubricGroups: readonly PublicAuditRubricGroupResultV2[];
  readonly findings: readonly { readonly findingId: string; readonly status: string; readonly findingCode?: string }[];
  readonly performanceMeasurements?: readonly PublicAuditPerformanceMeasurementV1[];
};

const INVALID = "public_audit_published_single_score_invalid";

export function parsePublicAuditPublishedSingleScoreV1(
  input: unknown,
  context: PublicAuditSingleScoreReportContextV1,
): PublicAuditPublishedSingleScoreV1 {
  if (!isRecord(input) || !Array.isArray(input.controls) || input.controls.some((control) => !isRecord(control) ||
      Object.keys(control).some((key) => !["controlId", "status", "deduction", "observation"].includes(key)))) invalid();
  const controls = input.controls as PublicAuditSingleScoreControlV1[];
  const cap = input.appliedCap;
  if (cap !== null && (!isRecord(cap) || typeof cap.findingRef !== "string" || typeof cap.reason !== "string")) invalid();
  const appliedCap = cap as PublicAuditSingleScoreAppliedCapV1 | null;
  const expected = publishPublicAuditSingleScoreV1({
    essentialObservation: context.essentialObservation,
    consentResolved: context.consentStageStatus === "applicable" || context.consentStageStatus === "not_applicable",
    rejectionRequiresPayment: publicAuditSingleScoreRejectionRequiresPaymentV1(context.consentNotice),
    controls,
    caps: appliedCap === null ? [] : [{ reason: appliedCap.reason, findingRef: appliedCap.findingRef }],
  });
  if (!sameJson(input, expected)) invalid();
  validateDeductions(controls, context);
  if (appliedCap !== null) validateCap(appliedCap, context);
  return expected;
}

function validateDeductions(
  controls: readonly PublicAuditSingleScoreControlV1[],
  context: PublicAuditSingleScoreReportContextV1,
): void {
  const failedObservation = context.essentialObservation === "failed";
  const deductions = publicAuditSingleScoreRuleDeductionsV1(context.factGroups, context.rubricGroups);
  const performance = context.performanceMeasurements === undefined
    ? undefined
    : performanceDimensionV3(context.performanceMeasurements);
  for (const control of controls) {
    if (failedObservation) {
      if (control.status !== "not_evaluated") invalid();
      continue;
    }
    if (Object.hasOwn(PRIVACY_LEGAL_CONTROLS_V3, control.controlId)) {
      const deduction = deductions.get(control.controlId as PrivacyLegalControlIdV3);
      if (deduction === undefined ? control.status === "failed" : control.status !== "failed" || control.deduction !== deduction) {
        invalid();
      }
    }
    if (control.controlId === "R1" && (control.status === "passed" || control.status === "failed") &&
        (performance?.status !== "scored" || performance.score !== 100 - control.deduction)) invalid();
  }
}

/** El tope apunta a un hallazgo acreditado: de L1 para los topes de almacenamiento, de certificado para el TLS. */
function validateCap(cap: PublicAuditSingleScoreAppliedCapV1, context: PublicAuditSingleScoreReportContextV1): void {
  const finding = context.findings.find(({ findingId }) => findingId === cap.findingRef);
  if (finding === undefined || finding.status !== "accredited") invalid();
  if (cap.reason === "tls_certificate_expired") {
    if (finding.findingCode !== "tls_certificate_expired") invalid();
    return;
  }
  if (cap.reason === "informative_breach_accredited") return;
  if (!context.factGroups.some((group) => group.causalRuleRef === PRIVACY_LEGAL_CONTROLS_V3.L1.ruleRef &&
      group.findingIds.includes(cap.findingRef))) invalid();
}

function sameJson(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left)) {
    return Array.isArray(right) && left.length === right.length && left.every((item, index) => sameJson(item, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => Object.hasOwn(right, key) && sameJson(left[key], right[key]));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(): never {
  throw new Error(INVALID);
}
