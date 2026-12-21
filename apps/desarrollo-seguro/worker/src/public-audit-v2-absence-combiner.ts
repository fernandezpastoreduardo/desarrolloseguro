import type { PublicAuditLunaVisionAggregateReasonCodeV1, PublicAuditLunaVisionStateV1 } from "@desarrolloseguro/core";
import {
  aggregatePublicAuditLunaVisualV2,
  type PublicAuditLunaVisualInputV2,
} from "./public-audit-v2-luna-visual-aggregate.js";
import {
  evaluatePublicAuditV2AbsenceEvidence,
  PublicAuditV2AbsenceEvidenceError,
  type PublicAuditV2AbsenceConditionCode,
  type PublicAuditV2AbsenceEvidenceFactsV2,
} from "./public-audit-v2-absence-evidence.js";
import {
  buildPublicAuditV2ScoreCapsV2,
  type PublicAuditV2ScoreCapV2,
} from "./public-audit-v2-absence-score-caps.js";
import type { PublicAuditV2NoticeState } from "./public-audit-v2-notice-result.js";
import { PUBLIC_AUDIT_V2_NOTICE_STATES } from "./public-audit-v2-notice-result.js";

/**
 * Combinador puro de la ausencia de aviso (spec `public-audit-v2-luna-vision.md`, sección 6: tabla D × V, y regla de
 * contradicciones; spec `public-audit-v2-no-notice-cookies.md`, secciones 2, 4 y 5). Recibe el resultado determinista
 * (T1), el análisis visual de Luna ya agregado (sección 5.2), los hechos de evidencia y la regla A. No llama a Luna,
 * no captura y no toca la puntuación global.
 */

export type PublicAuditV2AbsenceCombinationInputV2 = {
  /** D: resultado del detector negativo de aviso (T1). */
  deterministic: PublicAuditV2NoticeState;
  /** R: la regla A acredita seguimiento antes de elegir. */
  trackingStorageBeforeChoice: boolean;
  /** Hechos E1 a E7 medidos por el auditor, incluido el recuento E4. */
  facts: PublicAuditV2AbsenceEvidenceFactsV2;
  /** V: entrada visual de Luna sin agregar. */
  visual: PublicAuditLunaVisualInputV2;
};

export type PublicAuditV2AbsenceStatusV2 =
  | "accredited_absence"
  | "no_non_exempt_installation"
  | "incomplete"
  | "present"
  | "indeterminate"
  | "not_run";

/** Motivos del combinador. Además de los motivos visuales, `deterministic_contradiction` (sección 6). */
export type PublicAuditV2AbsenceReasonV2 =
  | PublicAuditLunaVisionAggregateReasonCodeV1
  | "deterministic_contradiction"
  | "deterministic_not_evaluable";

export type PublicAuditV2AbsenceCombinationV2 = {
  status: PublicAuditV2AbsenceStatusV2;
  /** Estado visual agregado (`not_run` si no se llamó a Luna). */
  visualState: PublicAuditLunaVisionStateV1 | "not_run";
  /** Motivo del estado combinado; `null` solo si Luna no se ejecutó. */
  reason: PublicAuditV2AbsenceReasonV2 | null;
  /** Condiciones E1, E2, E5, E6, E7 no cumplidas (solo se evalúan cuando V es `absent`). */
  unmetConditions: readonly PublicAuditV2AbsenceConditionCode[];
  /** Topes aplicables de esta regla y de la regla A. Su mínimo se aplica con `applyPublicAuditV2ScoreCaps`. */
  caps: readonly PublicAuditV2ScoreCapV2[];
};

type CombinedStep = {
  status: PublicAuditV2AbsenceStatusV2;
  reason: PublicAuditV2AbsenceReasonV2 | null;
  unmetConditions: readonly PublicAuditV2AbsenceConditionCode[];
};

export function combinePublicAuditV2Absence(input: PublicAuditV2AbsenceCombinationInputV2): PublicAuditV2AbsenceCombinationV2 {
  if (!PUBLIC_AUDIT_V2_NOTICE_STATES.includes(input.deterministic)) {
    throw new PublicAuditV2AbsenceEvidenceError("absence_deterministic_state");
  }
  if (typeof input.trackingStorageBeforeChoice !== "boolean") {
    throw new PublicAuditV2AbsenceEvidenceError("absence_tracking_storage_flag");
  }

  const visual = aggregatePublicAuditLunaVisualV2(input.visual);
  const visualState = visual.state;
  const step = visual.state === "not_run"
    ? { status: "not_run" as const, reason: null, unmetConditions: [] }
    : combineStates(input.deterministic, visual.state, visual.reason, input.facts);

  return {
    status: step.status,
    visualState,
    reason: step.reason,
    unmetConditions: step.unmetConditions,
    caps: buildPublicAuditV2ScoreCapsV2({
      accreditedAbsence: step.status === "accredited_absence",
      trackingStorageBeforeChoice: input.trackingStorageBeforeChoice,
    }),
  };
}

/** Tabla de la sección 6 de la spec de Luna. `visual` nunca es `not_run` aquí. */
function combineStates(
  deterministic: PublicAuditV2NoticeState,
  visualState: PublicAuditLunaVisionStateV1,
  visualReason: PublicAuditV2AbsenceReasonV2,
  facts: PublicAuditV2AbsenceEvidenceFactsV2,
): CombinedStep {
  if (deterministic === "absent_untruncated") {
    return combineWithAbsentDeterministic(visualState, visualReason, facts);
  }
  if (deterministic === "not_evaluable_truncated") {
    return combineWithNotEvaluable(visualState, visualReason);
  }
  return combineWithNoticeDetected(visualState, visualReason);
}

/** Filas `notice_detected`: aviso presente en el determinista (reconocido o no). */
function combineWithNoticeDetected(
  visualState: PublicAuditLunaVisionStateV1,
  visualReason: PublicAuditV2AbsenceReasonV2,
): CombinedStep {
  if (visualState === "present") return { status: "present", reason: visualReason, unmetConditions: [] };
  if (visualState === "absent") {
    return { status: "indeterminate", reason: "deterministic_contradiction", unmetConditions: [] };
  }
  return { status: "indeterminate", reason: visualReason, unmetConditions: [] };
}

/** Filas `no_notice_proven` (`absent_untruncated`): ausencia determinista. */
function combineWithAbsentDeterministic(
  visualState: PublicAuditLunaVisionStateV1,
  visualReason: PublicAuditV2AbsenceReasonV2,
  facts: PublicAuditV2AbsenceEvidenceFactsV2,
): CombinedStep {
  if (visualState === "present") {
    return { status: "indeterminate", reason: "deterministic_contradiction", unmetConditions: [] };
  }
  if (visualState === "indeterminate") {
    return { status: "indeterminate", reason: visualReason, unmetConditions: [] };
  }
  // V absent: solo hay hallazgo si E1 a E7 y E4 se cumplen (sección 6, fila `no_notice_proven` + `absent`).
  const evidence = evaluatePublicAuditV2AbsenceEvidence(facts);
  if (!evidence.nonExemptInstallation) {
    return { status: "no_non_exempt_installation", reason: visualReason, unmetConditions: evidence.unmetConditions };
  }
  if (evidence.unmetConditions.length > 0) {
    return { status: "incomplete", reason: visualReason, unmetConditions: evidence.unmetConditions };
  }
  return { status: "accredited_absence", reason: visualReason, unmetConditions: [] };
}

/** Filas `not_evaluable` (`not_evaluable_truncated`): el detector no es concluyente. */
function combineWithNotEvaluable(
  visualState: PublicAuditLunaVisionStateV1,
  visualReason: PublicAuditV2AbsenceReasonV2,
): CombinedStep {
  if (visualState === "present") return { status: "present", reason: visualReason, unmetConditions: [] };
  if (visualState === "absent") {
    return { status: "indeterminate", reason: "deterministic_not_evaluable", unmetConditions: [] };
  }
  return { status: "indeterminate", reason: visualReason, unmetConditions: [] };
}
