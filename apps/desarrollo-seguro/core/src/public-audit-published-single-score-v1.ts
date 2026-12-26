/**
 * Forma publicada de la nota única (spec `public-audit-v2-single-score.md` §6) y su lector. El productor y el lector usan
 * las mismas funciones: el lector rechaza cualquier informe cuya cifra, dimensiones o restas no se reproduzcan.
 */
import {
  publicAuditConsentChoiceRejectionReproducedV2,
  publicAuditConsentChoiceTechnicalBreachV2,
  type PublicAuditPublishedConsentChoiceV2,
} from "./public-audit-published-consent-choice-v2.js";
import { performanceDimensionV3 } from "./public-audit-performance-dimension-v3.js";
import type { PublicAuditPerformanceMeasurementV1 } from "./public-audit-performance-measurement-v1.js";
import { PRIVACY_LEGAL_CONTROLS_V3, PRIVACY_LEGAL_CONTROL_IDS_V3, type PrivacyLegalControlIdV3 } from "./public-audit-privacy-legal-controls-v3.js";
import type { PublicAuditBeforeChoiceVerdictsV1 } from "./public-audit-before-choice-published-v1.js";
import type { PublicAuditClarityP5VerdictV1 } from "./public-audit-clarity-before-choice-v1.js";
import type { PublicAuditRubricGroupResultV2 } from "./public-audit-rubric-v2.js";
import {
  PUBLIC_AUDIT_SINGLE_SCORE_CONTROLS_V1,
  PUBLIC_AUDIT_SINGLE_SCORE_IDENTITIES,
  PUBLIC_AUDIT_SINGLE_SCORE_POLICY_VERSION_WITHOUT_L4,
  PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION_V4,
  publicAuditSingleScoreRubricVersionOf,
  type PublicAuditSingleScoreRubricVersion,
  assessPublicAuditSingleScoreV1,
  PUBLIC_AUDIT_SINGLE_SCORE_CAPS_V1,
  type PublicAuditSingleScoreAppliedCapV1,
  type PublicAuditSingleScoreCapV1,
  type PublicAuditSingleScoreControlV1,
  type PublicAuditSingleScoreInputV1,
  type PublicAuditSingleScoreResultV1,
  type PublicAuditSingleScoreUnavailableReasonV1,
} from "./public-audit-single-score-v1.js";

/** Rúbrica de un informe nuevo: solo los grupos y sus penalizaciones. Sin nota ni topes propios. */
export type PublicAuditRubricResultV4 = {
  rubricVersion: PublicAuditSingleScoreRubricVersion;
  groups: PublicAuditRubricGroupResultV2[];
};

/** La única cifra global de un informe nuevo, en `report.score`. */
export type PublicAuditPublishedSingleScoreV1 = {
  policyVersion: (typeof PUBLIC_AUDIT_SINGLE_SCORE_IDENTITIES)[PublicAuditSingleScoreRubricVersion]["policyVersion"] |
    typeof PUBLIC_AUDIT_SINGLE_SCORE_POLICY_VERSION_WITHOUT_L4;
  rubricVersion: PublicAuditSingleScoreRubricVersion;
  methodology: (typeof PUBLIC_AUDIT_SINGLE_SCORE_IDENTITIES)[PublicAuditSingleScoreRubricVersion]["methodology"];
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
  consentInputs: PublicAuditSingleScoreConsentInputsV1;
};

export function publishPublicAuditSingleScoreV1(
  input: PublicAuditSingleScoreInputV1,
  consentInputs: PublicAuditSingleScoreConsentInputsV1,
): PublicAuditPublishedSingleScoreV1 {
  const result = assessPublicAuditSingleScoreV1(input);
  const rubricVersion = publicAuditSingleScoreRubricVersionOf(input.controls);
  const { policyVersion, methodology } = PUBLIC_AUDIT_SINGLE_SCORE_IDENTITIES[rubricVersion];
  return {
    policyVersion: rubricVersion === PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION_V4 && !input.controls.some(({ controlId }) => controlId === "L4")
      ? PUBLIC_AUDIT_SINGLE_SCORE_POLICY_VERSION_WITHOUT_L4 : policyVersion,
    rubricVersion,
    methodology,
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
    consentInputs: { ...consentInputs },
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
 * Sin aviso (dictamen 45, A), las cookies previas (L1) y la ausencia de aviso (L3) son el mismo hecho: una sola resta
 * de 50 en L3 y L1 falla sin restar.
 */
export function publicAuditSingleScoreRuleDeductionsV1(
  factGroups: readonly RuleGroup[],
  rubricGroups: readonly Pick<PublicAuditRubricGroupResultV2, "factGroupRef" | "severity" | "consequencePenalty" | "distributionPenalty">[],
  facts: PublicAuditSingleScoreConsentFactsV1,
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
  if (publicAuditSingleScoreNoticeAbsentV1(facts.consentNotice) && deductions.has("L1")) {
    deductions.set("L1", 0);
    deductions.set("L3", NO_NOTICE_DEDUCTION);
  }
  // «Solo técnicas» con las cuatro condiciones (dictamen 46): lectura posterior a la elección, sin hallazgo ni tope.
  if (publicAuditConsentChoiceTechnicalBreachV2(facts.consentChoice)) deductions.set("L2", TECHNICAL_ONLY_DEDUCTION);
  // El aviso contradice su «solo necesarias»: lo observado tras pulsarlo no concluye sobre el rechazo.
  if (facts.consentNotice?.firstLayer?.onlyNecessaryContradicted === true) deductions.delete("L2");
  return deductions;
}

/** La resta única de «cookies no exentas sin aviso» (dictamen 37 §1 y dictamen 43, A). */
const NO_NOTICE_DEDUCTION = 50;
const TECHNICAL_ONLY_DEDUCTION = 50;

export type PublicAuditSingleScoreNoticeFactV1 = {
  readonly visible: "yes" | "no" | "undetermined";
  readonly loadsAgree: boolean;
  readonly options: readonly string[];
  readonly trackingOrder: string;
  /** Botones que el informe lista del primer paso. */
  readonly buttons?: readonly { readonly option: string }[];
  /** Lectura de la primera capa (control L4). Ausente: no se midió. */
  readonly firstLayer?: {
    readonly readComplete: boolean;
    readonly rejection: "clear" | "functional_only" | "technical_only" | "necessary_only" | "unclear" | "none";
    readonly acknowledgeOnly: boolean;
    readonly substitute?: string;
    readonly onlyNecessaryContradicted?: true;
  };
};

/** Resultado de elegir el sustituto («Solo necesarias/funcionales/técnicas») en una carga. Lo aporta la prueba de rechazo (REJ2). */
export const PUBLIC_AUDIT_SINGLE_SCORE_SUBSTITUTE_RESULTS_V1 = ["tracking_continued", "nothing_remained", "inconclusive", "not_exercised"] as const;
export type PublicAuditSingleScoreSubstituteResultV1 = (typeof PUBLIC_AUDIT_SINGLE_SCORE_SUBSTITUTE_RESULTS_V1)[number];
/** Qué excluye el botón según la configuración del CMP que carga la web o su política (dictamen 48). */
export const PUBLIC_AUDIT_SINGLE_SCORE_SUBSTITUTE_SCOPES_V1 = ["all_non_necessary", "includes_optional", "unknown"] as const;
export type PublicAuditSingleScoreSubstituteScopeV1 = (typeof PUBLIC_AUDIT_SINGLE_SCORE_SUBSTITUTE_SCOPES_V1)[number];
type SubstituteLoads = readonly [PublicAuditSingleScoreSubstituteResultV1, PublicAuditSingleScoreSubstituteResultV1];

/** Entradas que deciden restas y topes del consentimiento (dictamen 44): se publican y se activan solas. */
export type PublicAuditSingleScoreConsentInputsV1 = {
  /** Hay evidencia visual en cada carga de que no había aviso. Hoy no existe. */
  readonly noticeVisualEvidencePerLoad: boolean;
  /** Rechazos aplicados y leídos que concuerdan: 2 solo si la segunda carga reprodujo la persistencia. */
  readonly concordantRejections: number;
  /** Las cinco siguientes solo existen con el control L4 (política «score-v4»). */
  readonly substituteLoads?: SubstituteLoads;
  /** La observación del sustituto ya resta en L2: L4 la indica sin sumar. */
  readonly substituteCountedInL2?: boolean;
  /** Se comprobó que el rechazo solo está tras «Configurar». Hoy nadie abre el panel. */
  readonly rejectBehindConfigure?: boolean;
  /** El aviso, leído entero, explica que el sustituto excluye todo lo no necesario. Hoy no hay detector. */
  readonly substituteExclusionExplained?: boolean;
  /** Hoy nadie consulta el CMP ni la política para esto: `unknown`. */
  readonly substituteExclusionScope?: PublicAuditSingleScoreSubstituteScopeV1;
};

export type PublicAuditSingleScoreFirstLayerFactsV1 = {
  readonly consentNotice?: PublicAuditSingleScoreNoticeFactV1 | undefined;
  readonly consentStageStatus: string | undefined;
  readonly concordantRejections: number;
  readonly substituteLoads: SubstituteLoads;
  readonly substituteCountedInL2: boolean;
  readonly rejectBehindConfigure: boolean;
  readonly substituteExclusionExplained: boolean;
  readonly substituteExclusionScope: PublicAuditSingleScoreSubstituteScopeV1;
  readonly l2Failed: boolean;
};

/**
 * Lo que L4 toma de `consentChoice`: las dos cargas del sustituto, si ya resta en L2 y qué excluye el botón. Solo vale si
 * se pulsó el mismo tipo de botón que nombra la primera capa.
 */
export function publicAuditSingleScoreSubstituteInputsV1(
  choice: PublicAuditPublishedConsentChoiceV2 | undefined,
  notice: PublicAuditSingleScoreNoticeFactV1 | undefined,
): {
  substituteLoads: SubstituteLoads; substituteCountedInL2: boolean;
  substituteExclusionExplained: boolean; substituteExclusionScope: PublicAuditSingleScoreSubstituteScopeV1;
} {
  const matches = choice !== undefined && choice.loads !== null && choice.choice === notice?.firstLayer?.rejection;
  const scope = !matches ? "unknown" : choice.excludedScope === "includes_optional" ? "includes_optional"
    : choice.excludedScope === "all_by_cmp_config" || choice.excludedScope === "all_by_policy" ? "all_non_necessary" : "unknown";
  return {
    substituteLoads: matches ? choice.loads! : ["not_exercised", "not_exercised"],
    substituteCountedInL2: publicAuditConsentChoiceTechnicalBreachV2(choice),
    substituteExclusionExplained: matches && choice.nonNecessaryExcluded === true,
    substituteExclusionScope: scope,
  };
}

type FirstLayerVerdict = Pick<PublicAuditSingleScoreControlV1, "status" | "deduction" | "observation">;
/** Resta de L4 (dictamen 47). Único punto que la fija; sin tope. */
const FIRST_LAYER_DEDUCTION = 25;

/**
 * L4: el aviso ofrece aceptar y, en la misma capa, un rechazo claro y equivalente (dictamen 47). Un sustituto («Solo
 * necesarias/funcionales/técnicas») ni aprueba ni suspende por su nombre (dictamen 48): solo resta si consta que pretende
 * excluir todo lo no necesario y, al elegirlo en dos cargas, el seguimiento persiste. Si el aviso lo explicaba claramente,
 * no aplica (la persistencia va por L2). «No evaluada»: no se ejecutó; «No concluyente»: se ejecutó y no permite concluir.
 */
export function publicAuditSingleScoreFirstLayerVerdictV1(facts: PublicAuditSingleScoreFirstLayerFactsV1): FirstLayerVerdict {
  const notEvaluated: FirstLayerVerdict = { status: "not_evaluated", deduction: 0 };
  const notApplicable: FirstLayerVerdict = { status: "not_applicable", deduction: 0 };
  const passed: FirstLayerVerdict = { status: "passed", deduction: 0 };
  const notice = facts.consentNotice;
  if (notice === undefined || !notice.loadsAgree || notice.visible === "undetermined") return notEvaluated;
  if (notice.visible === "no") return notApplicable;
  const layer = notice.firstLayer;
  if (layer === undefined) return notEvaluated;
  if (!layer.readComplete) return { ...notEvaluated, observation: "first_layer_not_read" };
  if (publicAuditSingleScoreRejectionRequiresPaymentV1(notice)) return notApplicable;
  if (!notice.options.includes("accept")) {
    // Sin «aceptar»: informativo o sin consentimiento que pedir. Sin nada reconocido no se sabe qué ofrecía.
    return notice.options.length > 0 || layer.acknowledgeOnly || facts.consentStageStatus === "not_applicable"
      ? notApplicable : notEvaluated;
  }
  // El informe no puede listar «Rechazar» y restar porque falte: si las dos lecturas no encajan, no se concluye.
  if (layer.rejection !== "clear" &&
      (notice.options.includes("reject") || notice.buttons?.some(({ option }) => option === "reject") === true)) {
    return { ...notEvaluated, observation: "first_layer_unclear" };
  }
  if (layer.rejection === "clear") {
    return layer.onlyNecessaryContradicted === true
      ? { ...notEvaluated, observation: "only_necessary_contradicted" } : passed;
  }
  if (layer.rejection === "unclear") return { ...notEvaluated, observation: "first_layer_unclear" };
  if (layer.rejection === "none") {
    // Solo se pulsan rechazos de la primera capa: si se aplicó uno que aquí no se ve, la lectura no es fiable.
    if (facts.concordantRejections > 0 && !facts.rejectBehindConfigure) {
      return { ...notEvaluated, observation: "first_layer_unclear" };
    }
    return { status: "failed", deduction: FIRST_LAYER_DEDUCTION,
      ...(facts.rejectBehindConfigure ? { observation: "reject_only_behind_configure" as const } : {}) };
  }
  if (facts.substituteExclusionExplained || facts.substituteExclusionScope === "includes_optional") return notApplicable;
  const kind = layer.rejection === "functional_only" ? "functional" as const
    : layer.rejection === "technical_only" ? "technical" as const : "necessary" as const;
  const [first, second] = facts.substituteLoads;
  if (first === "not_exercised" && second === "not_exercised") {
    return { ...notEvaluated, observation: `substitute_${kind}_not_exercised` };
  }
  if (facts.substituteLoads.some((load) => load === "not_exercised" || load === "inconclusive")) {
    return { ...notEvaluated, observation: "substitute_inconclusive" };
  }
  if (first !== second) return { ...notEvaluated, observation: "substitute_discordant" };
  // Sin constancia de qué excluye no resta ni aprueba (criterio C de la central).
  if (facts.substituteExclusionScope !== "all_non_necessary") return { ...notEvaluated, observation: "substitute_scope_unknown" };
  if (first === "nothing_remained") return passed;
  return facts.substituteCountedInL2 && facts.l2Failed
    ? { status: "failed", deduction: 0, observation: "substitute_counted_in_l2" }
    : { status: "failed", deduction: FIRST_LAYER_DEDUCTION, observation: `substitute_${kind}_continued_tracking` };
}

export type PublicAuditSingleScoreConsentFactsV1 = PublicAuditSingleScoreConsentInputsV1 & {
  readonly consentNotice?: PublicAuditSingleScoreNoticeFactV1 | undefined;
  readonly consentChoice?: PublicAuditPublishedConsentChoiceV2 | undefined;
};

/** Aviso «no» en dos cargas limpias concordantes. */
export function publicAuditSingleScoreNoticeAbsentV1(notice: PublicAuditSingleScoreNoticeFactV1 | undefined): boolean {
  return notice !== undefined && notice.visible === "no" && notice.loadsAgree;
}

/**
 * Las tecnologías instaladas antes de elegir son un hallazgo acreditado: sin aviso, o con aviso visible y el mismo orden
 * en las dos cargas, antes o después de mostrarse (dictamen 45). Con orden distinto solo queda el hecho observado.
 */
export function publicAuditSingleScoreBeforeChoiceAccreditedV1(
  notice: PublicAuditSingleScoreNoticeFactV1 | undefined,
): boolean {
  return publicAuditSingleScoreNoticeAbsentV1(notice) ||
    (notice !== undefined && notice.visible === "yes" && notice.loadsAgree &&
      (notice.trackingOrder === "tracking_after_notice" || notice.trackingOrder === "tracking_before_notice"));
}

/** Concordancia que exige el tope por no respetar el rechazo (dictamen 44, D). */
const REJECTIONS_FOR_CAP = 2;

/**
 * Topes del consentimiento (dictamen 45): 39 sin aviso y con cookies no exentas, solo con evidencia visual (imagen) por
 * carga; sin ella, ninguno. 50 si no se respeta el rechazo en dos ocasiones concordantes. Con aviso visible no hay tope.
 */
export function publicAuditSingleScoreConsentCapsV1(
  factGroups: readonly (RuleGroup & { readonly findingIds: readonly string[] })[],
  deductions: ReadonlyMap<PrivacyLegalControlIdV3, number>,
  facts: PublicAuditSingleScoreConsentFactsV1,
): PublicAuditSingleScoreCapV1[] {
  const caps: PublicAuditSingleScoreCapV1[] = [];
  const add = (reason: PublicAuditSingleScoreCapV1["reason"], id: PrivacyLegalControlIdV3) => {
    const findingRef = factGroups.filter((group) => group.causalRuleRef === PRIVACY_LEGAL_CONTROLS_V3[id].ruleRef)
      .flatMap((group) => group.findingIds).sort()[0];
    if (findingRef !== undefined) caps.push({ reason, findingRef });
  };
  if (facts.noticeVisualEvidencePerLoad && publicAuditSingleScoreNoticeAbsentV1(facts.consentNotice) && deductions.has("L1")) {
    add("no_notice_non_exempt_cookies", "L1");
  }
  if (deductions.has("L2") && facts.concordantRejections >= REJECTIONS_FOR_CAP) add("rejection_not_respected_accredited", "L2");
  return caps;
}

/**
 * Sin rechazo gratuito: el aviso ofrece pagar y no ofrece rechazar. Deja sin evaluar los controles posteriores al
 * rechazo (L2 y P2–P4), no la dimensión. Punto de entrada de la oferta del primer paso (`mac/pago`): cuando se
 * publique, se lee aquí; no hay otro detector.
 */
export function publicAuditSingleScoreRejectionRequiresPaymentV1(
  notice: { readonly options: readonly string[] } | undefined,
): boolean {
  return notice !== undefined && notice.options.includes("pay") && !notice.options.includes("reject");
}

export type PublicAuditSingleScoreReportContextV1 = {
  /** Rúbrica escrita en el informe: la lista de controles tiene que ser la suya. */
  readonly rubricVersion: PublicAuditSingleScoreRubricVersion;
  /** Estado y resta de P5 reproducidos desde el informe; ausente en la V4. */
  readonly clarity?: PublicAuditClarityP5VerdictV1;
  /** P6 y P7 reproducidos desde el informe; ausente en la V4. */
  readonly beforeChoice?: PublicAuditBeforeChoiceVerdictsV1;
  readonly consentNotice?: PublicAuditSingleScoreNoticeFactV1;
  readonly consentChoice?: PublicAuditPublishedConsentChoiceV2;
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
  if (publicAuditSingleScoreRubricVersionOf(controls) !== context.rubricVersion) invalid();
  const cap = input.appliedCap;
  if (cap !== null && (!isRecord(cap) || typeof cap.findingRef !== "string" || typeof cap.reason !== "string")) invalid();
  const appliedCap = cap as PublicAuditSingleScoreAppliedCapV1 | null;
  const raw = input.consentInputs;
  if (!isRecord(raw) || typeof raw.noticeVisualEvidencePerLoad !== "boolean" ||
      !Number.isInteger(raw.concordantRejections) || (raw.concordantRejections as number) < 0) invalid();
  const withFirstLayer = controls.some(({ controlId }) => controlId === "L4");
  if (withFirstLayer && !isFirstLayerInputs(raw)) invalid();
  const consentInputs: PublicAuditSingleScoreConsentInputsV1 = {
    noticeVisualEvidencePerLoad: raw.noticeVisualEvidencePerLoad as boolean,
    concordantRejections: raw.concordantRejections as number,
    ...(withFirstLayer ? {
      substituteLoads: [...(raw.substituteLoads as SubstituteLoads)] as unknown as SubstituteLoads,
      substituteCountedInL2: raw.substituteCountedInL2 as boolean,
      rejectBehindConfigure: raw.rejectBehindConfigure as boolean,
      substituteExclusionExplained: raw.substituteExclusionExplained as boolean,
      substituteExclusionScope: raw.substituteExclusionScope as PublicAuditSingleScoreSubstituteScopeV1,
    } : {}),
  };
  const facts = { ...consentInputs, consentNotice: context.consentNotice, consentChoice: context.consentChoice };
  // Dos rechazos concordantes solo con la segunda carga publicada que los reprodujo, y al revés.
  if ((consentInputs.concordantRejections >= 2) !== publicAuditConsentChoiceRejectionReproducedV2(context.consentChoice)) invalid();
  const expected = publishPublicAuditSingleScoreV1({
    essentialObservation: context.essentialObservation,
    consentResolved: context.consentStageStatus === "applicable" || context.consentStageStatus === "not_applicable" ||
      controls.some(({ controlId, status }) => controlId === "L3" && status === "failed"),
    controls,
    caps: appliedCap === null ? [] : [{ reason: appliedCap.reason, findingRef: appliedCap.findingRef }],
  }, consentInputs);
  if (!sameJson(input, expected)) invalid();
  validateDeductions(controls, context, facts);
  if (appliedCap !== null) validateCap(appliedCap, context, facts);
  validateConsentCaps(appliedCap, context, facts);
  return expected;
}

function isFirstLayerInputs(raw: Record<string, unknown>): boolean {
  const loads = raw.substituteLoads;
  return Array.isArray(loads) && loads.length === 2 &&
    loads.every((load) => (PUBLIC_AUDIT_SINGLE_SCORE_SUBSTITUTE_RESULTS_V1 as readonly unknown[]).includes(load)) &&
    typeof raw.substituteCountedInL2 === "boolean" && typeof raw.rejectBehindConfigure === "boolean" &&
    typeof raw.substituteExclusionExplained === "boolean" &&
    (PUBLIC_AUDIT_SINGLE_SCORE_SUBSTITUTE_SCOPES_V1 as readonly unknown[]).includes(raw.substituteExclusionScope);
}

function validateFirstLayer(
  control: PublicAuditSingleScoreControlV1,
  context: PublicAuditSingleScoreReportContextV1,
  facts: PublicAuditSingleScoreConsentFactsV1,
  l2Failed: boolean,
): void {
  const substitute = publicAuditSingleScoreSubstituteInputsV1(context.consentChoice, context.consentNotice);
  // Las entradas publicadas son las que se derivan de `consentChoice`, no otras.
  if (!sameJson(facts.substituteLoads, substitute.substituteLoads) ||
      facts.substituteCountedInL2 !== substitute.substituteCountedInL2 ||
      facts.substituteExclusionExplained !== substitute.substituteExclusionExplained ||
      facts.substituteExclusionScope !== substitute.substituteExclusionScope) invalid();
  const expected = publicAuditSingleScoreFirstLayerVerdictV1({
    consentNotice: context.consentNotice, consentStageStatus: context.consentStageStatus,
    concordantRejections: facts.concordantRejections, substituteLoads: facts.substituteLoads!,
    substituteCountedInL2: facts.substituteCountedInL2!, rejectBehindConfigure: facts.rejectBehindConfigure!,
    substituteExclusionExplained: facts.substituteExclusionExplained!,
    substituteExclusionScope: facts.substituteExclusionScope!, l2Failed,
  });
  if (!sameJson(control, { controlId: "L4", ...expected })) invalid();
}

function validateDeductions(
  controls: readonly PublicAuditSingleScoreControlV1[],
  context: PublicAuditSingleScoreReportContextV1,
  facts: PublicAuditSingleScoreConsentFactsV1,
): void {
  const failedObservation = context.essentialObservation === "failed";
  const deductions = publicAuditSingleScoreRuleDeductionsV1(context.factGroups, context.rubricGroups, facts);
  // Fuera de los casos A y B las cookies previas no son un hallazgo acreditado (dictamen 44).
  if (!publicAuditSingleScoreBeforeChoiceAccreditedV1(context.consentNotice) && deductions.has("L1")) invalid();
  const performance = context.performanceMeasurements === undefined
    ? undefined
    : performanceDimensionV3(context.performanceMeasurements);
  for (const control of controls) {
    if (failedObservation) {
      if (control.status !== "not_evaluated") invalid();
      continue;
    }
    if (control.controlId === "L4") validateFirstLayer(control, context, facts, deductions.has("L2"));
    if (Object.hasOwn(PRIVACY_LEGAL_CONTROLS_V3, control.controlId)) {
      const deduction = deductions.get(control.controlId as PrivacyLegalControlIdV3);
      if (deduction === undefined ? control.status === "failed" : control.status !== "failed" || control.deduction !== deduction) {
        invalid();
      }
    }
    if (control.controlId === "P5" &&
        (control.status !== context.clarity?.status || control.deduction !== context.clarity.deduction ||
          control.observation !== context.clarity.observation)) invalid();
    if ((control.controlId === "P6" || control.controlId === "P7") &&
        (control.status !== context.beforeChoice?.[control.controlId].status ||
          control.deduction !== context.beforeChoice[control.controlId].deduction ||
          control.observation !== context.beforeChoice[control.controlId].observation)) invalid();
    if (control.controlId === "R1" && (control.status === "passed" || control.status === "failed") &&
        (performance?.status !== "scored" || performance.score !== 100 - control.deduction)) invalid();
  }
}

/** El tope apunta a un hallazgo acreditado: de L1 para los topes de almacenamiento, de certificado para el TLS. */
function validateCap(
  cap: PublicAuditSingleScoreAppliedCapV1,
  context: PublicAuditSingleScoreReportContextV1,
  facts: PublicAuditSingleScoreConsentFactsV1,
): void {
  const finding = context.findings.find(({ findingId }) => findingId === cap.findingRef);
  if (finding === undefined || finding.status !== "accredited") invalid();
  if (cap.reason === "tls_certificate_expired") {
    if (finding.findingCode !== "tls_certificate_expired") invalid();
    return;
  }
  if (cap.reason === "informative_breach_accredited") return;
  if (!consentCapsOf(context, facts).some(({ reason, findingRef }) => reason === cap.reason && findingRef === cap.findingRef)) {
    invalid();
  }
}

function consentCapsOf(
  context: PublicAuditSingleScoreReportContextV1,
  facts: PublicAuditSingleScoreConsentFactsV1,
): PublicAuditSingleScoreCapV1[] {
  if (context.essentialObservation === "failed") return [];
  return publicAuditSingleScoreConsentCapsV1(context.factGroups,
    publicAuditSingleScoreRuleDeductionsV1(context.factGroups, context.rubricGroups, facts), facts);
}

/** Ningún informe supera el tope que sus entradas activan (dictámenes 43, G, y 44). */
function validateConsentCaps(
  applied: PublicAuditSingleScoreAppliedCapV1 | null,
  context: PublicAuditSingleScoreReportContextV1,
  facts: PublicAuditSingleScoreConsentFactsV1,
): void {
  for (const { reason } of consentCapsOf(context, facts)) {
    if (applied === null || applied.maximum > PUBLIC_AUDIT_SINGLE_SCORE_CAPS_V1[reason]) invalid();
  }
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
