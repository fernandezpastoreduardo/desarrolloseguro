import { countNotEvaluatedControls, selectDimensionMissing } from "./dimension-missing-presenter.js";
import { CURRENT_PUBLIC_AUDIT_RUBRIC_VERSION } from "./current-rubric.js";
import { resolveTransparencyCardState } from "./transparency-presenter.js";
import { selectAccessibilityCardResult, selectTransparencyCardResult } from "./unscored-card-result.js";
import { resolvePublicAuditFindingCopyV1, resolvePublicAuditSummaryCopyV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import { NO_SCORE_COVERAGE_TEXT } from "@desarrolloseguro/core/public-audit-rubric-v4-copy";
import type { PublicAuditPublishedScoreV4V2 } from "@desarrolloseguro/core/public-audit-published-score-v4-v2";
import {
  buildPublicAuditProvisionalHttpNoteTextV1,
  evaluatePublicAuditProvisionalHttpNoteForReportV1,
} from "@desarrolloseguro/core/public-audit-provisional-http-note-v1";
import { SCORE_V3_COPY, isScoreCapValue, scoreCapSentence, type ScoreCapValue } from "../../copy/score-v3-copy.js";
import { FINDING_SEVERITY_LABEL, formatAuditDateParts, getCauseLabel, getStageLabel } from "../public-audit-report-copy.js";
import { legalFindingCardId } from "./legal-finding-card-id.js";
import { technicalFindingCardId } from "./technical-finding-card-id.js";
import { getScoreReasonLabel } from "../public-audit-report-score-reason.js";
import type { PublicAuditReport } from "../report-block.js";
import { resolveAccessibilityCardState, type AccessibilityCardState, type PublishedDimensions } from "./dimension-summary-model.js";
import { selectDeclaredData, type DeclaredDataModel } from "./declared-data/declared-data-presenter.js";
import { selectKeyPoints, type KeyPointsModel } from "./key-points-presenter.js";
import { selectTwoStorageFactsNote } from "./two-storage-facts.js";
import { capSentence50For } from "./cap-sentence.js";
import { quoteRejectButton, rejectionShowsPresenceOnly } from "./after-reject-wording.js";
import { resolveSecurityCardState, selectSingleScore, type SecurityCardState } from "./security-dimension-model.js";
import { selectDimensionGrouping, type DimensionGrouping } from "./dimension-grouping-presenter.js";
import { selectBlockingObservations, type BlockingObservation } from "./blocking-observations.js";
import { hasInconclusiveBeforeChoice, withoutInconclusiveBeforeChoice } from "./inconclusive-before-choice.js";
import { NO_NOTICE_INCONCLUSIVE_LABEL } from "../../copy/no-notice-copy.js";

export type VerdictScore =
  | {
    readonly kind: "scored";
    readonly value: number;
    /** `previous`: informe sin `scoreV3`, calculado con una versión anterior de la metodología (dictamen 16, D4). */
    readonly methodology: "current" | "previous";
    /** Solo con `scoreV3`: la nota se calculó con las comprobaciones evaluables (dictamen 16, D6). */
    readonly provisional: boolean;
  }
  | { readonly kind: "unavailable"; readonly reason: string; readonly stage: string | null; readonly cause: string | null; readonly blocking: readonly BlockingObservation[] };

export type VerdictCap = { readonly key: string; readonly label: string; readonly groupTitles: readonly string[] };

/** Tarjeta del informe a la que lleva el control del tope: hallazgo legal acreditado o hecho técnico acreditado. */
export type CapFindingTarget = { readonly kind: "legal" | "technical"; readonly cardId: string };

export type VerdictModel = {
  readonly hostname: string;
  /** Fecha y hora (UTC) de la observación, por separado para la frase de alcance. */
  readonly observedAt: { readonly date: string; readonly time: string };
  readonly status: PublicAuditReport["status"];
  /** Resumen por nivel; `null` con `confirmed_legal_violation`: no va junto a la nota (dictamen 16, D3; T6-1e). */
  readonly summary: { readonly title: string; readonly description: string } | null;
  /** Explicación de las dos restas por almacenamiento; `null` si no hay ambos hechos o no hay cifra. */
  readonly twoStorageFactsNote: string | null;
  /** Primera pantalla: qué parte falta para la nota (RS-2 o la frase completa); solo con cifra visible. */
  readonly missingHeadline: readonly string[];
  /** En «Notas por partes», por qué cada parte «No evaluada» lo está y no se ha dicho ya arriba. */
  readonly missingReasons: readonly string[];
  readonly score: VerdictScore;
  /** Dictamen 43 §2: informe antiguo sin medición del aviso; sin cifra global y con «Metodología anterior». */
  readonly inconclusiveBeforeChoice: boolean;
  readonly counts: { readonly legal: number; readonly pending: number; readonly unmeasured: number | null };
  readonly caps: readonly VerdictCap[];
  /** Tope de nota (39 o 50) que se explica con el literal D3; `null` si no hay tope. */
  readonly capValue: ScoreCapValue | null;
  /** Frase del tope con el botón registrado y solo lo acreditado; `null` si no hay tope. */
  readonly capSentence: string | null;
  readonly homePageObserved: boolean;
  /** D1: «N de M comprobaciones resueltas.»; solo con `scoreV3` y nota numérica. */
  readonly coverage: { readonly resolved: number; readonly total: number } | null;
  /** Tarjeta que origina el tope, solo si el informe la pinta; `null` si no hay control que mostrar. */
  readonly capFindingTarget: CapFindingTarget | null;
  /** Literal de nota provisional por HTTP sin cifrar en informe incompleto (T1); `null` si no aplica. */
  readonly provisionalHttpNote: string | null;
  /** T1 (dictamen 25): con aviso provisional la cifra no se muestra; el estado y la cobertura sí. */
  readonly scoreHidden: boolean;
  /** `false` cuando el aviso aplica: la nota no entra en rankings, comparativas ni medias (T1). */
  readonly rankingEligible: boolean;
  /** Nota única: hay un indicio en un control de apoyo que se muestra y no resta; `null` en el resto. */
  readonly candidateNote: string | null;
  /** Nota única: título y texto del hallazgo con el aviso ya visible (dictamen 44, B). */
  readonly firstLayerNote: { readonly title: string | null; readonly text: string } | null;
  readonly installedBeforeChoiceNote: { readonly title: string | null; readonly text: string } | null;
  /** Datos que la web declara recoger (Transparencia): hueco propio, no depende de la cifra ni del tope de hechos. */
  readonly declaredData: DeclaredDataModel | null;
  /** «Lo que debes saber»: hechos cortos tras los jurídicos; `null` si no hay nada o la cifra está oculta por el aviso provisional. */
  readonly keyPoints: KeyPointsModel | null;
  /** Notas por parte (T5c) si el informe las publica y la cifra no está oculta; `null` en el resto de casos. */
  readonly dimensions: PublishedDimensions | null;
  /** Qué filas de «Notas por partes» puntúan; `null` sin notas publicadas. */
  readonly grouping: DimensionGrouping | null;
  /** Dictamen 39, p. 7: aviso de informe V3 sin la dimensión `scoreV3.dimensions.security`; `null` en el resto. */
  readonly rubricNotice: string | null;
  /** Tarjeta «Seguridad»; `null` si el informe no la trae o la cifra global está oculta. */
  readonly security: SecurityCardState | null;
  /** Tarjeta «Accesibilidad» (ACC1); `undefined` sin mediciones en el informe (fila estática). */
  readonly accessibility: AccessibilityCardState | undefined;
  readonly transparency: AccessibilityCardState | undefined;
  /** Qué salió en las filas de peso cero, para su tarjeta. */
  readonly unscoredResults: Readonly<Partial<Record<"accessibility" | "transparency", readonly string[]>>>;
};

/** Lo que se dice arriba y lo que queda en «Notas por partes»: cada frase sale una sola vez. */
function selectMissingSentences(report: PublicAuditReport, headlineShown: boolean): Pick<VerdictModel, "missingHeadline" | "missingReasons"> {
  const missing = selectDimensionMissing(selectSingleScore(report));
  const missingHeadline = headlineShown ? missing.map(({ headline }) => headline) : [];
  return { missingHeadline, missingReasons: missing.map(({ reason }) => reason).filter((reason) => !missingHeadline.includes(reason)) };
}

function selectUnavailable(report: PublicAuditReport, reason: string): VerdictScore {
  const gap = report.coverage.unobserved[0];
  const failedStage = report.timeline.find((item) => item.state === "failed" || item.state === "incomplete");
  const stage = gap?.stage ?? failedStage?.stage;
  const cause = gap?.causeCode ?? failedStage?.causeCode;
  return {
    kind: "unavailable",
    reason,
    stage: stage ? getStageLabel(stage) : null,
    cause: cause ? getCauseLabel(cause) : null,
    blocking: selectBlockingObservations(report),
  };
}

function selectScore(report: PublicAuditReport): VerdictScore {
  const status = report.coverage.essentialObservationStatus;
  const single = selectSingleScore(report);
  if (single !== undefined) {
    if (single.value !== null) return { kind: "scored", value: single.value, methodology: "current", provisional: single.provisional };
    return selectUnavailable(report,
      single.reasonCodes[0] === "coverage_below_minimum" ? NO_SCORE_COVERAGE_TEXT : SCORE_V3_COPY.noScoreFallback);
  }
  const scoreV4 = selectScoreV4(report);
  if (scoreV4 !== undefined) {
    if (scoreV4.score !== null) {
      return { kind: "scored", value: scoreV4.score, methodology: "current", provisional: scoreV4.provisional };
    }
    // P3: sin cobertura mínima, el literal del dictamen 40; el resto usa el respaldo D5.
    const reason = scoreV4.unavailableReason === "coverage_below_minimum" ? NO_SCORE_COVERAGE_TEXT : SCORE_V3_COPY.noScoreFallback;
    return selectUnavailable(report, reason);
  }
  const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
  if (scoreV3 !== undefined) {
    if (scoreV3.score !== null) {
      return { kind: "scored", value: scoreV3.score, methodology: "current", provisional: scoreV3.provisional };
    }
    // `no_evaluable_dimensions` no tiene texto propio aprobado: se usa el respaldo D5 del dictamen 16.
    const reason = scoreV3.unavailableReason === "essential_observation_incomplete"
      ? getScoreReasonLabel("essential_observation_incomplete", status)
      : SCORE_V3_COPY.noScoreFallback;
    return selectUnavailable(report, reason);
  }
  const { value, state } = report.score as Extract<PublicAuditReport["score"], { severityCaps: unknown }>;
  if (state === "scored" && typeof value === "number" && status === "complete") {
    return { kind: "scored", value, methodology: "previous", provisional: false };
  }
  return selectUnavailable(report, getScoreReasonLabel(report.score.reasonCodes[0], status));
}

function assertCapValue(value: number): ScoreCapValue {
  if (!isScoreCapValue(value)) throw new Error(`Tope de nota no previsto por la metodología: ${value}.`);
  return value;
}

function selectCapSentence(report: PublicAuditReport, capValue: ScoreCapValue | null): string | null {
  if (capValue === null) return null;
  if (capValue !== 50) return scoreCapSentence(capValue);
  const ref = selectCapFindingRef(report);
  return quoteRejectButton(capSentence50For({
    reason: selectSingleScore(report)?.appliedCap?.reason,
    findingCode: report.findings.find(({ findingId }) => findingId === ref)?.findingCode,
    presenceOnly: rejectionShowsPresenceOnly(report),
  }), report);
}

function selectCapFindingRef(report: PublicAuditReport): string | null {
  const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
  return selectSingleScore(report)?.appliedCap?.findingRef ?? selectScoreV4(report)?.appliedCapFindingRef ??
    scoreV3?.appliedCapFindingRef ?? null;
}

/** La portada no se observó: decir que solo se analizó ella afirmaría un análisis que no hubo. */
function homePageObserved(report: PublicAuditReport): boolean {
  return report.coverage.essentialObservationStatus !== "failed" &&
    !report.coverage.unobserved.some(({ stage }) => stage === "navigation") &&
    !report.timeline.some(({ stage, state }) => stage === "navigation" && state === "failed");
}

/** Bloque V4 publicado (DIC40D), o `undefined` si el informe no lo trae. */
function selectScoreV4(report: PublicAuditReport): PublicAuditPublishedScoreV4V2 | undefined {
  return "scoreV4" in report ? report.scoreV4 : undefined;
}

function selectCapValue(report: PublicAuditReport, score: VerdictScore): ScoreCapValue | null {
  const single = selectSingleScore(report);
  if (single !== undefined) return score.kind === "scored" && single.appliedCap !== null ? assertCapValue(single.appliedCap.maximum) : null;
  const scoreV4 = selectScoreV4(report);
  if (scoreV4 !== undefined) return score.kind === "scored" && scoreV4.appliedCap !== null ? assertCapValue(scoreV4.appliedCap) : null;
  const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
  if (scoreV3 !== undefined) return score.kind === "scored" && scoreV3.appliedCap !== null ? assertCapValue(scoreV3.appliedCap) : null;
  if (report.policyVersion !== "public-audit-published-report-v2" || !("severityCaps" in report.score) || report.score.severityCaps.length === 0) return null;
  return assertCapValue(Math.min(...report.score.severityCaps.map(({ maximum }) => maximum)));
}

function selectCoverage(report: PublicAuditReport, score: VerdictScore): VerdictModel["coverage"] {
  const single = selectSingleScore(report);
  if (single !== undefined) return score.kind === "scored" ? { resolved: single.resolvedChecks, total: single.totalChecks } : null;
  const scoreV4 = selectScoreV4(report);
  if (scoreV4 !== undefined) return score.kind === "scored" ? { resolved: scoreV4.resolvedChecks, total: scoreV4.totalChecks } : null;
  const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
  if (scoreV3 === undefined || score.kind !== "scored") return null;
  return { resolved: scoreV3.resolvedChecks, total: scoreV3.totalChecks };
}

/**
 * El control del tope solo existe si el hallazgo referido se pinta como tarjeta: legal acreditado, o técnico acreditado
 * (dentro del plegable de hechos técnicos). Un hallazgo pendiente o inexistente no es destino.
 */
function selectCapFindingTarget(report: PublicAuditReport, capValue: ScoreCapValue | null): CapFindingTarget | null {
  const ref = selectCapFindingRef(report);
  if (capValue === null || ref === null) return null;
  const finding = report.findings.find(({ findingId, status }) => findingId === ref && status === "accredited");
  if (finding === undefined) return null;
  return finding.classification === "legal"
    ? { kind: "legal", cardId: legalFindingCardId(ref) }
    : { kind: "technical", cardId: technicalFindingCardId(ref) };
}

/** Lista de límites por severidad: solo informes V2 sin `scoreV3` (con `scoreV3` el límite es `appliedCap`). */
function selectCaps(report: PublicAuditReport): readonly VerdictCap[] {
  if (report.policyVersion !== "public-audit-published-report-v2" || report.scoreV3 !== undefined || selectScoreV4(report) !== undefined ||
      !("severityCaps" in report.score)) return [];
  return report.score.severityCaps.map((cap): VerdictCap => {
    const group = report.rubric.groups.find(({ factGroupRef }) => factGroupRef === cap.factGroupRef);
    const findings = (group?.findingIds ?? []).flatMap((findingId) => report.findings.find((finding) => finding.findingId === findingId) ?? []);
    return {
      key: cap.factGroupRef,
      label: `${FINDING_SEVERITY_LABEL} ${cap.severity === "critical" ? "crítica" : "grave"}: máximo ${cap.maximum}/100.`,
      groupTitles: findings.map((finding) => resolvePublicAuditFindingCopyV1(finding.findingCode, finding.acceptedVersions).title),
    };
  });
}

/**
 * Aviso de metodología sustituida: solo en informes con `scoreV3` cuya `rubricVersion` escrita no es la vigente
 * (`CURRENT_PUBLIC_AUDIT_RUBRIC_VERSION`). Un informe generado con la metodología en vigor nunca lo muestra.
 */
function selectRubricNotice(report: PublicAuditReport): string | null {
  const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
  if (scoreV3 === undefined) return null;
  return report.rubricVersion === CURRENT_PUBLIC_AUDIT_RUBRIC_VERSION ? null : SCORE_V3_COPY.rubricWithoutSecurityText;
}

/**
 * Un solo criterio de observación esencial, el mismo que Cobertura: los informes guardados como «incompleta» solo por el
 * análisis asistido omitido, con las observaciones esenciales completas, no dicen que falte alguna.
 */
function selectSummary(report: PublicAuditReport): VerdictModel["summary"] {
  // «accredited_findings» solo decía «Hallazgos acreditados / hechos respaldados»: lo sustituye «Lo que debes saber».
  if (report.summaryCode === "confirmed_legal_violation" || report.summaryCode === "accredited_findings") return null;
  const code = report.summaryCode === "audit_incomplete" && report.coverage.essentialObservationStatus === "complete"
    ? "audit_complete"
    : report.summaryCode;
  return resolvePublicAuditSummaryCopyV1(code);
}

const NOT_EVALUATED_DIMENSIONS: PublishedDimensions = {
  privacy: { status: "not_evaluated" }, legal: { status: "not_evaluated" }, performance: { status: "not_evaluated" },
};

/** Con nota V3 sin cifra no hay `dimensions`: las tres partes calculadas constan como «No evaluada», no «Próximamente». */
function selectDimensions(report: PublicAuditReport): PublishedDimensions | null {
  const single = selectSingleScore(report);
  if (single !== undefined) {
    const { privacy, legal, performance } = single.dimensions;
    return { privacy, legal, performance };
  }
  const scoreV3 = "scoreV3" in report ? report.scoreV3 : undefined;
  if (scoreV3 === undefined) return null;
  return scoreV3.dimensions ?? (scoreV3.score === null ? NOT_EVALUATED_DIMENSIONS : null);
}

/** La nota de Cumplimiento legal resta el hallazgo que queda «No concluyente»: no se muestra. */
function selectPresentedDimensions(report: PublicAuditReport, inconclusive: boolean): VerdictModel["dimensions"] {
  const dimensions = selectDimensions(report);
  return inconclusive && dimensions !== null ? { ...dimensions, legal: { status: "not_evaluated" } } : dimensions;
}

/** Sin otros hechos, «no hemos acreditado ningún problema» contradiría la comprobación que quedó sin concluir. */
function selectPresentedKeyPoints(report: PublicAuditReport, inconclusive: boolean, firstLayerShown: boolean): VerdictModel["keyPoints"] {
  const selected = selectKeyPoints(report, firstLayerShown);
  const keyPoints = inconclusive ? { ...selected, nothing: null } : selected;
  const empty = keyPoints.points.length === 0 && keyPoints.nothing === null;
  return empty ? null : keyPoints;
}

/**
 * «Comprobaciones sin medir» suma los controles esenciales no observados y los controles de la nota sin evaluar. Un 0 no se muestra (`null`) si el informe tiene
 * otra cosa sin medir o sin ejecutar: la misma página la nombra.
 */
function selectUnmeasuredCount(report: PublicAuditReport): number | null {
  const count = report.coverage.unobserved.length + countNotEvaluatedControls(selectSingleScore(report));
  if (count > 0) return count;
  const transparency = "transparencyMeasurement" in report ? report.transparencyMeasurement : undefined;
  const accessibility = "accessibilityMeasurements" in report ? report.accessibilityMeasurements : undefined;
  const elsewhere = report.limitations.includes("accept_withdraw_not_executed_in_version") ||
    transparency?.signals.some(({ state }) => state === "not_measured") === true ||
    accessibility?.some(({ status }) => status !== "measured") === true;
  return elsewhere ? null : 0;
}

/** Las dos filas de peso cero: su estado y las líneas que acompañan a «No puntúa en esta versión». */
function selectUnscoredCards(report: PublicAuditReport): Pick<VerdictModel, "accessibility" | "transparency" | "unscoredResults"> {
  const rows = "accessibilityMeasurements" in report ? report.accessibilityMeasurements : undefined;
  const transparency = resolveTransparencyCardState(report);
  return {
    accessibility: resolveAccessibilityCardState(rows),
    transparency,
    unscoredResults: { accessibility: selectAccessibilityCardResult(rows), transparency: selectTransparencyCardResult(transparency) },
  };
}

/** Presentador puro de la cabecera y el veredicto: todo sale del DTO publicado, nada se inventa. */
export function selectVerdict(report: PublicAuditReport): VerdictModel {
  const modelAdvisories = "modelAdvisories" in report ? report.modelAdvisories.length : 0;
  const inconclusive = hasInconclusiveBeforeChoice(report);
  const presented = withoutInconclusiveBeforeChoice(report);
  const score: VerdictScore = inconclusive
    ? { kind: "unavailable", reason: NO_NOTICE_INCONCLUSIVE_LABEL, stage: null, cause: null, blocking: [] }
    : selectScore(report);
  const capValue = inconclusive ? null : selectCapValue(report, score);
  // DIC40D (P5): con bloque scoreV4 la cifra se muestra también con HTTP incompleto; el texto sin cifra no aplica.
  const scoreV4 = selectScoreV4(report);
  const single = selectSingleScore(report);
  const provisionalHttpNoteApplies = scoreV4 === undefined && evaluatePublicAuditProvisionalHttpNoteForReportV1(report);
  return {
    hostname: report.hostname,
    observedAt: formatAuditDateParts(report.completedAt),
    status: report.status,
    summary: selectSummary(report),
    score,
    inconclusiveBeforeChoice: inconclusive,
    counts: {
      legal: presented.findings.filter(({ status, classification }) => status === "accredited" && classification === "legal").length,
      pending: presented.findings.filter(({ status }) => status === "candidate").length + modelAdvisories,
      unmeasured: selectUnmeasuredCount(report),
    },
    caps: inconclusive ? [] : selectCaps(report),
    capValue,
    capSentence: selectCapSentence(report, capValue),
    homePageObserved: homePageObserved(report),
    coverage: selectCoverage(report, score),
    capFindingTarget: selectCapFindingTarget(report, capValue),
    provisionalHttpNote: buildPublicAuditProvisionalHttpNoteTextV1(provisionalHttpNoteApplies),
    scoreHidden: provisionalHttpNoteApplies,
    // P6: con V4, solo una nota con cifra y no provisional entra en rankings, listados o medias.
    rankingEligible: inconclusive ? false : single !== undefined
      ? single.value !== null && !single.provisional
      : scoreV4 === undefined ? !provisionalHttpNoteApplies : scoreV4.score !== null && !scoreV4.provisional,
    candidateNote: single?.controls.some(({ observation }) => observation === "candidate") === true
      ? SCORE_V3_COPY.candidateNotDeducted
      : null,
    installedBeforeChoiceNote: selectInstalledBeforeChoiceNote(single),
    firstLayerNote: selectFirstLayerNote(report, single),
    dimensions: provisionalHttpNoteApplies ? null : selectPresentedDimensions(report, inconclusive),
    twoStorageFactsNote: score.kind === "scored" ? selectTwoStorageFactsNote(report) : null,
    grouping: provisionalHttpNoteApplies ? null : selectDimensionGrouping(report),
    ...selectMissingSentences(report, score.kind === "scored" && !provisionalHttpNoteApplies),
    rubricNotice: inconclusive ? null : selectRubricNotice(report),
    security: provisionalHttpNoteApplies ? null : resolveSecurityCardState(report),
    ...selectUnscoredCards(report),
    declaredData: selectDeclaredData(report),
    keyPoints: provisionalHttpNoteApplies ? null
      : selectPresentedKeyPoints(presented, inconclusive, selectFirstLayerNote(report, single) !== null),
  };
}

/** El literal del hecho de L1 según el orden respecto al aviso (dictámenes 44 y 45); la web no lo decide. */
function selectInstalledBeforeChoiceNote(
  single: ReturnType<typeof selectSingleScore>,
): VerdictModel["installedBeforeChoiceNote"] {
  switch (single?.controls.find(({ controlId }) => controlId === "L1")?.observation) {
    case "installed_before_choice_notice_visible":
      return { title: SCORE_V3_COPY.installedBeforeChoiceTitle, text: SCORE_V3_COPY.installedBeforeChoiceText };
    case "installed_before_notice_appeared":
      return { title: SCORE_V3_COPY.installedBeforeNoticeTitle, text: SCORE_V3_COPY.installedBeforeNoticeText };
    case "installed_before_notice_order_discordant":
      return { title: null, text: SCORE_V3_COPY.noticeOrderDiscordantText };
    default:
      return null;
  }
}

/** Texto del control L4: el hallazgo (dictamen 47) o el sustituto sin probar; la web no lo decide. */
function selectFirstLayerNote(
  report: PublicAuditReport,
  single: ReturnType<typeof selectSingleScore>,
): VerdictModel["firstLayerNote"] {
  const control = single?.controls.find(({ controlId }) => controlId === "L4");
  const button = "consentNotice" in report ? report.consentNotice?.firstLayer?.substitute : undefined;
  const title = SCORE_V3_COPY.firstLayerTitle;
  switch (control?.observation) {
    case "substitute_necessary_not_exercised":
    case "substitute_functional_not_exercised":
    case "substitute_technical_not_exercised":
      return button === undefined ? null : { title: null, text: SCORE_V3_COPY.firstLayerSubstituteUntestedText(button) };
  }
  if (control?.status !== "failed") return null;
  switch (control.observation) {
    case "reject_only_behind_configure":
      return { title, text: SCORE_V3_COPY.firstLayerBehindConfigureText };
    case "substitute_necessary_continued_tracking":
    case "substitute_functional_continued_tracking":
    case "substitute_technical_continued_tracking":
    case "substitute_counted_in_l2":
      return button === undefined ? null : { title, text: SCORE_V3_COPY.firstLayerSubstitutePersistsText(button) };
    default:
      return { title, text: SCORE_V3_COPY.firstLayerText };
  }
}
