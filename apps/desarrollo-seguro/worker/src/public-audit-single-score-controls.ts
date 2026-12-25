/**
 * Constructor de la lista de controles de la nota única (spec `public-audit-v2-single-score.md` §2 y §5). Traduce lo que
 * se observó a «superado», «fallado», «no evaluado» o «no aplica», con su resta, y reúne los topes acreditados. No calcula
 * ninguna nota: eso es `assessPublicAuditSingleScoreV1` (core), que recibe directamente lo que devuelve este módulo.
 */
import type { PublicAuditFindingV1 } from "@desarrolloseguro/core";
import { performanceDimensionV3 } from "@desarrolloseguro/core/public-audit-performance-dimension-v3";
import type { PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core/public-audit-performance-measurement-v1";
import {
  PRIVACY_LEGAL_CONTROLS_V3,
  PRIVACY_LEGAL_CONTROL_IDS_V3,
  type PrivacyLegalControlIdV3,
} from "@desarrolloseguro/core/public-audit-privacy-legal-controls-v3";
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import type { SecurityDimensionResultV1 } from "@desarrolloseguro/core/public-audit-security-dimension-v1";
import {
  PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1,
  type PublicAuditSingleScoreCapV1,
  type PublicAuditSingleScoreControlIdV1,
  type PublicAuditSingleScoreControlV1,
  type PublicAuditSingleScoreInputV1,
} from "@desarrolloseguro/core/public-audit-single-score-v1";
import { l1CapReasonV3 } from "./public-audit-l1-cap-verification-v3.js";

export type PublicAuditSingleScoreRubricGroup = {
  readonly factGroupRef: string;
  readonly severity: "none" | "low" | "moderate" | "grave" | "critical";
  readonly consequencePenalty: number;
  readonly distributionPenalty: number;
  readonly findingIds: readonly string[];
};

export type PublicAuditSingleScoreControlsInput = {
  readonly essentialObservation: "complete" | "incomplete" | "failed";
  readonly factGroups: readonly { readonly factGroupRef: string; readonly causalRuleRef: string }[];
  readonly rubricGroups: readonly PublicAuditSingleScoreRubricGroup[];
  readonly findings: readonly PublicAuditFindingV1[];
  /** Controles P1–P4 y L1–L3 medidos (`measurePrivacyLegalControlsV3`). */
  readonly measured: Readonly<Record<PrivacyLegalControlIdV3, boolean>>;
  /** El rechazo se aplicó y se leyó. Sin ello los controles posteriores no se evalúan. */
  readonly afterRejectObserved: boolean;
  readonly consentStage?: PublicAuditPublishedConsentStageV2;
  readonly nonExemptCookiesBeforeChoice: boolean | null;
  readonly performanceMeasurements?: readonly PublicAuditPerformanceMeasurementV1[];
  /** Resultado de la dimensión de seguridad. Ausente (bandera apagada o sin medición): C1 a C6 no evaluados. */
  readonly security?: Pick<SecurityDimensionResultV1, "evaluation" | "controls" | "tlsCap">;
  /** Hallazgos de certificado que cumplen las condiciones del tope (dictamen 24 §1.3). */
  readonly tlsCapEligibleFindingIds: readonly string[];
};

type Verdict = Pick<PublicAuditSingleScoreControlV1, "status" | "deduction">;

const PASSED: Verdict = { status: "passed", deduction: 0 };
const NOT_EVALUATED: Verdict = { status: "not_evaluated", deduction: 0 };
const NOT_APPLICABLE: Verdict = { status: "not_applicable", deduction: 0 };
/** Sin rechazo posible (etapa «no aplica») estos controles no pueden existir. */
const AFTER_REJECT: ReadonlySet<PrivacyLegalControlIdV3> = new Set(["P2", "P3", "P4", "L2"]);

export function buildPublicAuditSingleScoreControls(
  input: PublicAuditSingleScoreControlsInput,
): PublicAuditSingleScoreInputV1 {
  const failedObservation = input.essentialObservation === "failed";
  const verdicts = failedObservation ? new Map<PublicAuditSingleScoreControlIdV1, Verdict>() : new Map<PublicAuditSingleScoreControlIdV1, Verdict>([
    ...PRIVACY_LEGAL_CONTROL_IDS_V3.map((id) => [id, privacyLegalVerdict(id, input)] as const),
    ...securityVerdicts(input),
    ["R1", performanceVerdict(input.performanceMeasurements)],
  ]);
  return {
    essentialObservation: input.essentialObservation,
    consentResolved: input.consentStage?.status === "applicable" || input.consentStage?.status === "not_applicable",
    controls: PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1.map((controlId) =>
      ({ controlId, ...(verdicts.get(controlId) ?? NOT_EVALUATED) })),
    caps: failedObservation ? [] : [...storageCaps(input), ...tlsCaps(input)],
  };
}

function privacyLegalVerdict(id: PrivacyLegalControlIdV3, input: PublicAuditSingleScoreControlsInput): Verdict {
  const definition = PRIVACY_LEGAL_CONTROLS_V3[id];
  const groups = groupsOfRule(input, definition.ruleRef);
  const accredited = groups.filter(({ severity }) => severity !== "none");
  if (accredited.length > 0) {
    const deduction = accredited.reduce((sum, group) => sum + group.consequencePenalty + group.distributionPenalty, 0);
    return { status: "failed", deduction };
  }
  if (AFTER_REJECT.has(id) && input.consentStage?.status === "not_applicable") return NOT_APPLICABLE;
  if (AFTER_REJECT.has(id) && !input.afterRejectObserved) return NOT_EVALUATED;
  // L3: con cookies no exentas, solo se supera si hay un mecanismo visible acreditado.
  const measured = id === "L3"
    ? input.nonExemptCookiesBeforeChoice === false || input.consentStage?.motive === "consent_control_located"
    : input.measured[id];
  if (!measured) return NOT_EVALUATED;
  // Un candidato no es un «superado»; en los controles de apoyo (P2, P4) cuenta como evaluado (dictamen 37, punto 1).
  return definition.penalizes && groups.length > 0 ? NOT_EVALUATED : PASSED;
}

function groupsOfRule(
  input: PublicAuditSingleScoreControlsInput,
  ruleRef: string,
): readonly PublicAuditSingleScoreRubricGroup[] {
  const refs = new Set(input.factGroups.filter((group) => group.causalRuleRef === ruleRef).map((group) => group.factGroupRef));
  return input.rubricGroups.filter((group) => refs.has(group.factGroupRef));
}

function securityVerdicts(input: PublicAuditSingleScoreControlsInput): (readonly [PublicAuditSingleScoreControlIdV1, Verdict])[] {
  return (input.security?.controls ?? []).map((row) => {
    switch (row.status) {
      case "accredited": return [row.control, { status: "failed", deduction: row.penalty }] as const;
      case "measured_no_finding": return [row.control, PASSED] as const;
      case "not_applicable": return [row.control, NOT_APPLICABLE] as const;
      default: return [row.control, NOT_EVALUATED] as const;
    }
  });
}

/** Una sola resta: 100 menos la media redondeada de móvil y escritorio. */
function performanceVerdict(rows: readonly PublicAuditPerformanceMeasurementV1[] | undefined): Verdict {
  if (rows === undefined) return NOT_EVALUATED;
  const dimension = performanceDimensionV3(rows);
  if (dimension.status !== "scored") return NOT_EVALUATED;
  return dimension.score === 100 ? PASSED : { status: "failed", deduction: 100 - dimension.score };
}

/** Tope 39 o 50 de L1: hallazgo acreditado grave o crítico y etapa de consentimiento resuelta (`l1CapReasonV3`). */
function storageCaps(input: PublicAuditSingleScoreControlsInput): PublicAuditSingleScoreCapV1[] {
  const reason = l1CapReasonV3(input.consentStage, input.nonExemptCookiesBeforeChoice);
  if (reason === null) return [];
  return groupsOfRule(input, PRIVACY_LEGAL_CONTROLS_V3.L1.ruleRef)
    .filter(({ severity }) => severity === "grave" || severity === "critical")
    .map((group) => {
      const findingRef = [...group.findingIds].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))[0];
      if (findingRef === undefined) throw new Error("public_audit_single_score_cap_finding_missing");
      return { reason, findingRef };
    });
}

/** Tope TLS: hallazgo elegible y, si la dimensión de seguridad se evaluó, con exposición efectiva (dictamen 34 E3). */
function tlsCaps(input: PublicAuditSingleScoreControlsInput): PublicAuditSingleScoreCapV1[] {
  const evaluated = input.security?.evaluation === "scored" || input.security?.evaluation === "not_applicable";
  if (evaluated && input.security?.tlsCap?.applies !== true) return [];
  const eligible = new Set(input.tlsCapEligibleFindingIds);
  return input.findings
    .filter((finding) => finding.status === "accredited" && finding.findingCode === "tls_certificate_expired" &&
      (finding.severity === "grave" || finding.severity === "critical") && eligible.has(finding.findingId))
    .map((finding) => ({ reason: "tls_certificate_expired" as const, findingRef: finding.findingId }));
}
