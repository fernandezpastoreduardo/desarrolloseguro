/**
 * El único cálculo de nota de los informes nuevos («Metodología V4», rúbrica `public-audit-rubric-v5`; spec
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-single-score.md`). Módulo puro: recibe la lista de controles y los
 * topes acreditados y devuelve dimensiones, cobertura y la única cifra global. No conoce informes, API ni textos.
 */

/** Informes nuevos: «Metodología V4», con los controles L4 y P5 a P7 (dictámenes 47, 49 y 50). */
export const PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION = "public-audit-rubric-v5" as const;
/** Informes ya publicados con la «Metodología V3» (sin P5): se leen igual y no se recalculan. */
export const PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION_V4 = "public-audit-rubric-v4" as const;
export const PUBLIC_AUDIT_SINGLE_SCORE_POLICY_VERSION = "public-audit-score-v4" as const;
/** Política anterior, sin el control L4: los informes ya publicados se siguen leyendo con ella. */
export const PUBLIC_AUDIT_SINGLE_SCORE_POLICY_VERSION_WITHOUT_L4 = "public-audit-score-v3" as const;
export type PublicAuditSingleScoreRubricVersion =
  typeof PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION | typeof PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION_V4;

export function isPublicAuditSingleScoreRubricVersion(value: unknown): value is PublicAuditSingleScoreRubricVersion {
  return value === PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION || value === PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION_V4;
}

/** Nombre y versión de puntuación de cada rúbrica de nota única. La rúbrica distingue las dos con «score-v4». */
export const PUBLIC_AUDIT_SINGLE_SCORE_IDENTITIES = {
  [PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION]: { policyVersion: PUBLIC_AUDIT_SINGLE_SCORE_POLICY_VERSION, methodology: "Metodología V4" },
  [PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION_V4]: { policyVersion: PUBLIC_AUDIT_SINGLE_SCORE_POLICY_VERSION, methodology: "Metodología V3" },
} as const;

export const PUBLIC_AUDIT_SINGLE_SCORE_DIMENSIONS_V1 = [
  "privacy", "legal", "performance", "security", "accessibility", "transparency",
] as const;
export type PublicAuditSingleScoreDimensionKeyV1 = (typeof PUBLIC_AUDIT_SINGLE_SCORE_DIMENSIONS_V1)[number];

/** Pesos fijos (spec §4). Accesibilidad y Transparencia pesan cero. */
export const PUBLIC_AUDIT_SINGLE_SCORE_WEIGHTS_V1: Readonly<Record<PublicAuditSingleScoreDimensionKeyV1, number>> = {
  privacy: 35, legal: 35, performance: 10, security: 20, accessibility: 0, transparency: 0,
};

/** Controles en su orden de publicación, con su dimensión (spec §2). */
export const PUBLIC_AUDIT_SINGLE_SCORE_CONTROLS_V1 = {
  P1: "privacy", P2: "privacy", P3: "privacy", P4: "privacy", P5: "privacy", P6: "privacy", P7: "privacy",
  L1: "legal", L2: "legal", L3: "legal", L4: "legal",
  C1: "security", C2: "security", C3: "security", C4: "security", C5: "security", C6: "security",
  R1: "performance",
  A1: "accessibility",
  T1: "transparency",
} as const satisfies Record<string, PublicAuditSingleScoreDimensionKeyV1>;
export type PublicAuditSingleScoreControlIdV1 = keyof typeof PUBLIC_AUDIT_SINGLE_SCORE_CONTROLS_V1;
export const PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1 = Object.keys(
  PUBLIC_AUDIT_SINGLE_SCORE_CONTROLS_V1,
) as readonly PublicAuditSingleScoreControlIdV1[];
/** Controles de la «Metodología V3»: los mismos, sin P5 a P7 (17; 16 en los informes anteriores a L4). */
export const PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V4: readonly PublicAuditSingleScoreControlIdV1[] =
  PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1.filter((controlId) => !["P5", "P6", "P7"].includes(controlId));

/** La lista de controles identifica la rúbrica: con P5, la vigente; sin P5, la V3 ya publicada. */
export function publicAuditSingleScoreRubricVersionOf(
  controls: readonly { readonly controlId: string }[],
): PublicAuditSingleScoreRubricVersion {
  return controls.some(({ controlId }) => controlId === "P5")
    ? PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION : PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION_V4;
}

export const PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_STATUSES_V1 = [
  "passed", "failed", "not_evaluated", "not_applicable",
] as const;
export type PublicAuditSingleScoreControlStatusV1 = (typeof PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_STATUSES_V1)[number];

export type PublicAuditSingleScoreControlV1 = {
  readonly controlId: PublicAuditSingleScoreControlIdV1;
  readonly status: PublicAuditSingleScoreControlStatusV1;
  /** Puntos que resta. Cero salvo en un control fallado (los de apoyo pueden fallar sin restar). */
  readonly deduction: number;
  /** Hecho observado que acompaña al estado (dictamen 37, punto 1; dictámenes 43 y 44). */
  readonly observation?: keyof typeof PUBLIC_AUDIT_SINGLE_SCORE_OBSERVATIONS_V1;
};

/** Qué controles y en qué estado admiten cada hecho observado. */
export const PUBLIC_AUDIT_SINGLE_SCORE_OBSERVATIONS_V1 = {
  candidate: { controls: ["P2", "P4"], status: "passed" },
  evidence_not_stored: { controls: ["P5", "P6", "P7"], status: "not_evaluated" },
  installed_before_choice_notice_visible: { controls: ["L1"], status: "failed" },
  installed_before_notice_appeared: { controls: ["L1"], status: "failed" },
  installed_before_notice_order_discordant: { controls: ["L1"], status: "not_evaluated" },
  consent_conditioned_to_paid_alternative: { controls: ["L2"], status: "not_evaluated" },
  equivalent_option_selected: { controls: ["L2"], status: "not_evaluated" },
  only_necessary_contradicted: { controls: ["L2", "L4"], status: "not_evaluated" },
  first_layer_not_read: { controls: ["L4"], status: "not_evaluated" },
  first_layer_unclear: { controls: ["L4"], status: "not_evaluated" },
  substitute_functional_not_exercised: { controls: ["L4"], status: "not_evaluated" },
  substitute_technical_not_exercised: { controls: ["L4"], status: "not_evaluated" },
  substitute_necessary_not_exercised: { controls: ["L4"], status: "not_evaluated" },
  substitute_inconclusive: { controls: ["L4"], status: "not_evaluated" },
  substitute_scope_unknown: { controls: ["L4"], status: "not_evaluated" },
  substitute_discordant: { controls: ["L4"], status: "not_evaluated" },
  substitute_functional_continued_tracking: { controls: ["L4"], status: "failed" },
  substitute_technical_continued_tracking: { controls: ["L4"], status: "failed" },
  substitute_necessary_continued_tracking: { controls: ["L4"], status: "failed" },
  substitute_counted_in_l2: { controls: ["L4"], status: "failed" },
  reject_only_behind_configure: { controls: ["L4"], status: "failed" },
} as const satisfies Record<string, { readonly controls: readonly string[]; readonly status: string }>;

/** Topes (spec §5). Solo un hallazgo acreditado activa tope. */
export const PUBLIC_AUDIT_SINGLE_SCORE_CAPS_V1 = {
  no_notice_non_exempt_cookies: 39,
  non_exempt_installation_visible_or_indeterminate: 50,
  informative_breach_accredited: 50,
  rejection_not_respected_accredited: 50,
  tls_certificate_expired: 50,
} as const;
export type PublicAuditSingleScoreCapReasonV1 = keyof typeof PUBLIC_AUDIT_SINGLE_SCORE_CAPS_V1;

export type PublicAuditSingleScoreCapV1 = {
  readonly reason: PublicAuditSingleScoreCapReasonV1;
  readonly findingRef: string;
};

export type PublicAuditSingleScoreAppliedCapV1 = PublicAuditSingleScoreCapV1 & { readonly maximum: number };

export type PublicAuditSingleScoreDimensionV1 =
  | { readonly status: "scored"; readonly score: number }
  | { readonly status: "not_applicable" }
  | { readonly status: "not_evaluated" };

export type PublicAuditSingleScoreUnavailableReasonV1 = "coverage_below_minimum" | "essential_observation_failed";

export type PublicAuditSingleScoreInputV1 = {
  readonly essentialObservation: "complete" | "incomplete" | "failed";
  /** Etapa de consentimiento «aplicable» o «no aplica». Sin ella, Cumplimiento legal no se puntúa. */
  readonly consentResolved: boolean;
  /** Los controles de su rúbrica en el orden del catálogo (sin P5 en la V3; sin L4 en su política anterior). */
  readonly controls: readonly PublicAuditSingleScoreControlV1[];
  readonly caps: readonly PublicAuditSingleScoreCapV1[];
};

export type PublicAuditSingleScoreResultV1 = {
  readonly dimensions: Readonly<Record<PublicAuditSingleScoreDimensionKeyV1, PublicAuditSingleScoreDimensionV1>>;
  readonly score: number | null;
  readonly reasonCode: PublicAuditSingleScoreUnavailableReasonV1 | null;
  readonly appliedCap: PublicAuditSingleScoreAppliedCapV1 | null;
  readonly coverage: number;
  readonly provisional: boolean;
  readonly resolvedChecks: number;
  readonly totalChecks: number;
};

/** Cobertura mínima, en % del peso base (spec §4.2). */
export const PUBLIC_AUDIT_SINGLE_SCORE_COVERAGE_MINIMUM_V1 = 50;
/** Controles evaluados que exige además Cumplimiento legal (spec §3.3). */
const MIN_LEGAL_CONTROLS = 2;
const INVALID = "public_audit_single_score_invalid_input";

export function assessPublicAuditSingleScoreV1(input: PublicAuditSingleScoreInputV1): PublicAuditSingleScoreResultV1 {
  validate(input);
  const dimensions = Object.fromEntries(PUBLIC_AUDIT_SINGLE_SCORE_DIMENSIONS_V1.map((key) =>
    [key, assessDimension(key, input)])) as Record<PublicAuditSingleScoreDimensionKeyV1, PublicAuditSingleScoreDimensionV1>;

  let applicableWeight = 0;
  let evaluatedWeight = 0;
  let weightedSum = 0;
  let resolvedChecks = 0;
  let totalChecks = 0;
  for (const key of PUBLIC_AUDIT_SINGLE_SCORE_DIMENSIONS_V1) {
    const weight = PUBLIC_AUDIT_SINGLE_SCORE_WEIGHTS_V1[key];
    const dimension = dimensions[key];
    if (weight === 0 || dimension.status === "not_applicable") continue;
    applicableWeight += weight;
    totalChecks += 1;
    if (dimension.status !== "scored") continue;
    evaluatedWeight += weight;
    weightedSum += weight * dimension.score;
    resolvedChecks += 1;
  }

  const coverage = applicableWeight === 0 ? 0 : (evaluatedWeight * 100) / applicableWeight;
  const appliedCap = lowestCap(input.caps);
  const reasonCode = input.essentialObservation === "failed"
    ? "essential_observation_failed" as const
    : coverage < PUBLIC_AUDIT_SINGLE_SCORE_COVERAGE_MINIMUM_V1 ? "coverage_below_minimum" as const : null;
  const score = reasonCode !== null
    ? null
    : Math.min(Math.floor(weightedSum / evaluatedWeight + 0.5), appliedCap?.maximum ?? 100);
  // Un candidato pendiente (pago para rechazar) deja la global provisional (dictamen 43, F).
  const pendingCandidate = input.controls.some(({ observation }) => observation === "consent_conditioned_to_paid_alternative");
  const provisional = score !== null &&
    (resolvedChecks < totalChecks || input.essentialObservation === "incomplete" || pendingCandidate);

  return { dimensions, score, reasonCode, appliedCap, coverage, provisional, resolvedChecks, totalChecks };
}

function assessDimension(
  key: PublicAuditSingleScoreDimensionKeyV1,
  input: PublicAuditSingleScoreInputV1,
): PublicAuditSingleScoreDimensionV1 {
  const controls = input.controls.filter(({ controlId }) => PUBLIC_AUDIT_SINGLE_SCORE_CONTROLS_V1[controlId] === key);
  const relevant = controls.filter(({ status }) => status !== "not_applicable");
  // «Pagar o aceptar»: Privacidad se puntúa con lo observado antes de elegir; el rechazo sin probar no la anula.
  const beforeChoiceOnly = key === "privacy" && rejectionRequiresPaymentV5(input.controls);
  const applicable = beforeChoiceOnly
    ? relevant.filter((control) => !(AFTER_REJECT_PRIVACY.has(control.controlId) && control.status === "not_evaluated"))
    : relevant;
  if (applicable.length === 0) return { status: "not_applicable" };
  // Peso cero sin criterio de puntuación en esta versión: nunca llevan cifra.
  if (PUBLIC_AUDIT_SINGLE_SCORE_WEIGHTS_V1[key] === 0) return { status: "not_evaluated" };
  const evaluated = applicable.filter(({ status }) => status === "passed" || status === "failed");
  const enoughControls = evaluated.length * 2 >= applicable.length;
  const accreditedFailure = applicable.some(({ status }) => status === "failed");
  const scored = key === "legal"
    ? input.consentResolved && enoughControls && evaluated.length >= MIN_LEGAL_CONTROLS
    : enoughControls || accreditedFailure || (beforeChoiceOnly && evaluated.length > 0);
  if (!scored) return { status: "not_evaluated" };
  const deductions = evaluated.reduce((sum, control) => sum + control.deduction, 0);
  return { status: "scored", score: Math.max(0, 100 - deductions) };
}

const AFTER_REJECT_PRIVACY: ReadonlySet<PublicAuditSingleScoreControlIdV1> = new Set(["P2", "P3", "P4"]);

/** Solo la rúbrica vigente: los informes V3 ya publicados se reproducen como se calcularon. */
function rejectionRequiresPaymentV5(controls: readonly PublicAuditSingleScoreControlV1[]): boolean {
  return publicAuditSingleScoreRubricVersionOf(controls) === PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION &&
    controls.some(({ observation }) => observation === "consent_conditioned_to_paid_alternative");
}

/** El tope más bajo; a igualdad, el de referencia alfabética menor. */
function lowestCap(caps: readonly PublicAuditSingleScoreCapV1[]): PublicAuditSingleScoreAppliedCapV1 | null {
  let chosen: PublicAuditSingleScoreAppliedCapV1 | null = null;
  for (const { reason, findingRef } of caps) {
    const maximum = PUBLIC_AUDIT_SINGLE_SCORE_CAPS_V1[reason];
    if (chosen === null || maximum < chosen.maximum || (maximum === chosen.maximum && findingRef < chosen.findingRef)) {
      chosen = { maximum, reason, findingRef };
    }
  }
  return chosen;
}

function validate(input: PublicAuditSingleScoreInputV1): void {
  const rubric = publicAuditSingleScoreRubricVersionOf(input.controls) === PUBLIC_AUDIT_SINGLE_SCORE_RUBRIC_VERSION_V4
    ? PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V4 : PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V1;
  const ids = rubric === PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_IDS_V4 && !input.controls.some(({ controlId }) => controlId === "L4")
    ? rubric.filter((id) => id !== "L4") : rubric;
  if (input.controls.length !== ids.length) throw new Error(INVALID);
  input.controls.forEach((control, index) => {
    if (control.controlId !== ids[index] ||
        !PUBLIC_AUDIT_SINGLE_SCORE_CONTROL_STATUSES_V1.includes(control.status) ||
        !Number.isInteger(control.deduction) || control.deduction < 0 ||
        (control.status !== "failed" && control.deduction !== 0) ||
        !observationAllowed(control)) throw new Error(INVALID);
  });
  for (const cap of input.caps) {
    if (!Object.hasOwn(PUBLIC_AUDIT_SINGLE_SCORE_CAPS_V1, cap.reason)) throw new Error(INVALID);
  }
}

function observationAllowed({ controlId, status, observation }: PublicAuditSingleScoreControlV1): boolean {
  if (observation === undefined) return true;
  if (!Object.hasOwn(PUBLIC_AUDIT_SINGLE_SCORE_OBSERVATIONS_V1, observation)) return false;
  const rule = PUBLIC_AUDIT_SINGLE_SCORE_OBSERVATIONS_V1[observation];
  return rule.status === status && (rule.controls as readonly string[]).includes(controlId);
}
