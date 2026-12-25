/**
 * Constructor de la lista de controles de la nota única (spec `public-audit-v2-single-score.md` §2 y §5). Traduce lo que
 * se observó a «superado», «fallado», «no evaluado» o «no aplica», con su resta, y reúne los topes acreditados. No calcula
 * ninguna nota: eso es `assessPublicAuditSingleScoreV1` (core), que recibe directamente lo que devuelve este módulo.
 */
import { clarityP5WithoutDoubleV1 } from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import {
  beforeChoiceCoveredKeysV1,
  beforeChoiceVerdictsV1,
  type PublicAuditPublishedBeforeChoiceV1,
} from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import type { PublicAuditClarityP5VerdictV1 } from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import type { PublicAuditFindingV1 } from "@desarrolloseguro/core";
import type { PublicAuditPublishedConsentChoiceV2 } from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import type { PublicAuditPublishedConsentNoticeV2 } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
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
import {
  publicAuditSingleScoreConsentCapsV1,
  publicAuditSingleScoreFirstLayerVerdictV1,
  type PublicAuditSingleScoreSubstituteScopeV1,
  type PublicAuditSingleScoreSubstituteResultV1,
  publicAuditSingleScoreNoticeAbsentV1,
  publicAuditSingleScoreRejectionRequiresPaymentV1,
  publicAuditSingleScoreRuleDeductionsV1,
} from "@desarrolloseguro/core/public-audit-published-single-score-v1";

export type PublicAuditSingleScoreRubricGroup = {
  readonly factGroupRef: string;
  readonly severity: "none" | "low" | "moderate" | "grave" | "critical";
  readonly consequencePenalty: number;
  readonly distributionPenalty: number;
  readonly findingIds: readonly string[];
};

export type PublicAuditSingleScoreControlsInput = {
  readonly essentialObservation: "complete" | "incomplete" | "failed";
  readonly factGroups: readonly {
    readonly factGroupRef: string;
    readonly causalRuleRef: string;
    readonly evidenceRefs: readonly string[];
  }[];
  readonly rubricGroups: readonly PublicAuditSingleScoreRubricGroup[];
  readonly findings: readonly PublicAuditFindingV1[];
  /** Controles P1–P4 y L1–L3 medidos (`measurePrivacyLegalControlsV3`). */
  readonly measured: Readonly<Record<PrivacyLegalControlIdV3, boolean>>;
  /** Hecho «aviso de consentimiento visible al entrar». Ausente: no se midió; L3 y la opción de rechazo sin evaluar. */
  readonly consentNotice?: PublicAuditSingleScoreConsentNotice;
  /** Elección leída en el aviso y su segunda carga (REJ2). */
  readonly consentChoice?: PublicAuditPublishedConsentChoiceV2;
  /** El rechazo se aplicó y se leyó. Sin ello los controles posteriores no se evalúan. */
  readonly afterRejectObserved: boolean;
  readonly consentStage?: PublicAuditPublishedConsentStageV2;
  readonly nonExemptCookiesBeforeChoice: boolean | null;
  /** Se observaron tecnologías antes de elegir que no se publican como hallazgo (dictamen 44). */
  readonly installedBeforeChoiceWithheld?: boolean;
  /** En una carga las tecnologías precedieron al aviso y en la otra no (dictamen 45). */
  readonly noticeOrderDiscordantBefore?: boolean;
  /** Entradas explícitas de los topes (dictamen 44). */
  readonly noticeVisualEvidencePerLoad: boolean;
  readonly concordantRejections: number;
  /** Entradas de L4: el resultado de elegir «Solo funcionales/técnicas» (REJ2) y si ya resta en L2. */
  readonly substituteLoads: readonly [PublicAuditSingleScoreSubstituteResultV1, PublicAuditSingleScoreSubstituteResultV1];
  readonly substituteCountedInL2: boolean;
  readonly rejectBehindConfigure: boolean;
  readonly substituteExclusionExplained: boolean;
  readonly substituteExclusionScope: PublicAuditSingleScoreSubstituteScopeV1;
  /** Control P5 (dictamen 49), decidido por la misma regla que aplica el lector. */
  readonly clarity: PublicAuditClarityP5VerdictV1;
  /** Controles P6 y P7: lo publicado de las cargas y la evidencia con la que se descarta restar dos veces. */
  readonly beforeChoice?: { readonly published?: PublicAuditPublishedBeforeChoiceV1; readonly evidence: readonly unknown[] };
  readonly performanceMeasurements?: readonly PublicAuditPerformanceMeasurementV1[];
  /** Resultado de la dimensión de seguridad. Ausente (bandera apagada o sin medición): C1 a C6 no evaluados. */
  readonly security?: Pick<SecurityDimensionResultV1, "evaluation" | "controls" | "tlsCap">;
  /** Hallazgos de certificado que cumplen las condiciones del tope (dictamen 24 §1.3). */
  readonly tlsCapEligibleFindingIds: readonly string[];
};

/** Subconjunto de `PublicAuditPublishedConsentNoticeV2` que usan los controles. */
export type PublicAuditSingleScoreConsentNotice = Pick<PublicAuditPublishedConsentNoticeV2, "visible" | "loadsAgree" | "trackingOrder"> &
  { readonly options: Readonly<PublicAuditPublishedConsentNoticeV2["options"]> } &
  Pick<PublicAuditPublishedConsentNoticeV2, "firstLayer">;

type Verdict = Pick<PublicAuditSingleScoreControlV1, "status" | "deduction" | "observation">;

const PASSED: Verdict = { status: "passed", deduction: 0 };
const NOT_EVALUATED: Verdict = { status: "not_evaluated", deduction: 0 };
const NOT_APPLICABLE: Verdict = { status: "not_applicable", deduction: 0 };
/** Controles que solo existen si hay una opción de rechazar. */
const AFTER_REJECT: ReadonlySet<PrivacyLegalControlIdV3> = new Set(["P2", "P3", "P4", "L2"]);

export function buildPublicAuditSingleScoreControls(
  input: PublicAuditSingleScoreControlsInput,
): PublicAuditSingleScoreInputV1 {
  const failedObservation = input.essentialObservation === "failed";
  const deductions = publicAuditSingleScoreRuleDeductionsV1(input.factGroups, input.rubricGroups, input);
  const covered = beforeChoiceCoveredKeysV1(input.factGroups, input.rubricGroups, input.beforeChoice?.evidence ?? []);
  const verdicts = failedObservation ? new Map<PublicAuditSingleScoreControlIdV1, Verdict>() : new Map<PublicAuditSingleScoreControlIdV1, Verdict>([
    ...PRIVACY_LEGAL_CONTROL_IDS_V3.map((id) => [id, privacyLegalVerdict(id, input, deductions.get(id))] as const),
    ["L4", publicAuditSingleScoreFirstLayerVerdictV1({
      ...input, consentStageStatus: input.consentStage?.status, l2Failed: deductions.has("L2"),
    })],
    ["P5", clarityP5WithoutDoubleV1(input.clarity, covered)],
    ...Object.entries(beforeChoiceVerdictsV1(input.beforeChoice?.published, covered)) as
      [PublicAuditSingleScoreControlIdV1, Verdict][],
    ...securityVerdicts(input),
    ["R1", performanceVerdict(input.performanceMeasurements)],
  ]);
  return {
    essentialObservation: input.essentialObservation,
    consentResolved: input.consentStage?.status === "applicable" || input.consentStage?.status === "not_applicable" ||
      verdicts.get("L3")?.status === "failed",
    controls: PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1.map((controlId) =>
      ({ controlId, ...(verdicts.get(controlId) ?? NOT_EVALUATED) })),
    caps: failedObservation ? [] : [
      ...publicAuditSingleScoreConsentCapsV1(input.factGroups.map((group) => ({
        ...group, findingIds: input.rubricGroups.find((row) => row.factGroupRef === group.factGroupRef)?.findingIds ?? [],
      })), deductions, input),
      ...tlsCaps(input),
    ],
  };
}

function privacyLegalVerdict(
  id: PrivacyLegalControlIdV3,
  input: PublicAuditSingleScoreControlsInput,
  deduction: number | undefined,
): Verdict {
  if (id === "L2" && input.consentNotice?.firstLayer?.onlyNecessaryContradicted === true) {
    return { status: "not_evaluated", deduction: 0, observation: "only_necessary_contradicted" };
  }
  if (deduction !== undefined) {
    return id === "L1" && input.consentNotice?.visible === "yes"
      ? { status: "failed", deduction, observation: input.consentNotice.trackingOrder === "tracking_before_notice"
        ? "installed_before_notice_appeared" : "installed_before_choice_notice_visible" }
      : { status: "failed", deduction };
  }
  const definition = PRIVACY_LEGAL_CONTROLS_V3[id];
  const groups = groupsOfRule(input, definition.ruleRef);
  if (id === "L2" && publicAuditSingleScoreRejectionRequiresPaymentV1(input.consentNotice)) {
    return { ...NOT_EVALUATED, observation: "consent_conditioned_to_paid_alternative" };
  }
  // Con un botón sustituto pulsado, L2 no se da por «no aplica» (dictamen 46).
  if (id === "L2" && input.consentChoice !== undefined && input.consentChoice.choice !== "reject") {
    return { ...NOT_EVALUATED, observation: "equivalent_option_selected" };
  }
  if (AFTER_REJECT.has(id) && !input.afterRejectObserved) return withoutRejection(input);
  if (id === "L1" && installedBeforeChoice(input)) {
    // Hubo instalación previa y no se acredita: nunca «superado».
    return input.consentNotice?.visible === "yes" && input.noticeOrderDiscordantBefore === true
      ? { ...NOT_EVALUATED, observation: "installed_before_notice_order_discordant" }
      : NOT_EVALUATED;
  }
  if (id === "L3") return noNoticeVerdict(input);
  if (id === "L1" && trackingAbsenceUnknown(input)) return NOT_EVALUATED;
  if (!input.measured[id]) return NOT_EVALUATED;
  if (groups.length === 0) return PASSED;
  // Un candidato no es un «superado»; en los controles de apoyo (P2, P4) cuenta como evaluado y se marca (dictamen 37, punto 1).
  return definition.penalizes ? NOT_EVALUATED : { ...PASSED, observation: "candidate" };
}

/**
 * Sin rechazo observado: «no aplica» si se buscó bien y no hay opción de rechazar (sin aviso o aviso sin rechazo);
 * «no evaluado» si la búsqueda no fue concluyente, si rechazar exige pagar o si había rechazo y no se pudo aplicar.
 */
function withoutRejection(input: PublicAuditSingleScoreControlsInput): Verdict {
  const notice = input.consentNotice;
  if (publicAuditSingleScoreRejectionRequiresPaymentV1(notice)) return NOT_EVALUATED;
  // La etapa «no aplica» ya es una búsqueda completa sin nada que rechazar, salvo que el aviso ofrezca rechazar o pagar.
  if (input.consentStage?.status === "not_applicable" &&
      !(notice?.options.includes("reject") || notice?.options.includes("pay"))) return NOT_APPLICABLE;
  if (notice === undefined || !notice.loadsAgree || notice.visible === "undetermined") return NOT_EVALUATED;
  if (notice.visible === "no") return NOT_APPLICABLE;
  if (notice.options.length === 0 || notice.options.includes("reject") || notice.options.includes("pay")) return NOT_EVALUATED;
  return NOT_APPLICABLE;
}

/**
 * L3 sin hallazgo acreditado: superado con aviso visible, o con su ausencia en dos cargas y sin cookies no exentas. Con
 * ausencia y cookies no exentas decide la regla de ausencia (su hallazgo). Sin determinar, no evaluado.
 */
function noNoticeVerdict(input: PublicAuditSingleScoreControlsInput): Verdict {
  const notice = input.consentNotice;
  if (notice?.visible === "yes") return PASSED;
  if (publicAuditSingleScoreNoticeAbsentV1(notice) && input.nonExemptCookiesBeforeChoice === false &&
      !installedBeforeChoice(input)) return PASSED;
  return NOT_EVALUATED;
}

/** Sin señal de cookies, solo las dos cargas completas sin seguimiento (`no_tracking_cookies`) establecen la ausencia. */
function trackingAbsenceUnknown(input: PublicAuditSingleScoreControlsInput): boolean {
  return input.consentNotice !== undefined && input.consentNotice.trackingOrder !== "no_tracking_cookies" &&
    input.nonExemptCookiesBeforeChoice === null;
}

function installedBeforeChoice(input: PublicAuditSingleScoreControlsInput): boolean {
  return input.installedBeforeChoiceWithheld === true || input.nonExemptCookiesBeforeChoice === true ||
    groupsOfRule(input, PRIVACY_LEGAL_CONTROLS_V3.L1.ruleRef).length > 0;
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
