/**
 * Tipos compartidos de la pieza A (hecho medido de opciones de interés legítimo, LI). Sin lógica: solo contratos
 * internos entre el lector del panel, el clasificador de controles, la atribución de fases y el proyector de hechos.
 * Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-legitimate-interest-options.md.
 */

/** Fases de observación implementadas en la pieza A. F2 (recarga) queda fuera de esta pieza. */
export const PUBLIC_AUDIT_V2_LI_PHASES = ["F0", "F1", "F3"] as const;
export type PublicAuditV2LiPhase = (typeof PUBLIC_AUDIT_V2_LI_PHASES)[number];

/** Motivos cerrados por los que una lectura no es evaluable. Nunca se traduce a «inactivo». */
export const PUBLIC_AUDIT_V2_LI_NOT_EVALUABLE_REASONS = [
  "panel_not_found",
  "no_li_options_visible",
  "state_unreadable",
  "panel_read_failed",
] as const;
export type PublicAuditV2LiNotEvaluableReason = (typeof PUBLIC_AUDIT_V2_LI_NOT_EVALUABLE_REASONS)[number];

/**
 * `direct`: el control dice directamente si el interés legítimo está activo.
 * `inverted`: el control es una oposición («Me opongo»); su activación indica oposición ejercida.
 */
export type PublicAuditV2LiOptionSemantics = "direct" | "inverted";

/** Estado del interés legítimo ya interpretado, con la semántica del control aplicada. */
export type PublicAuditV2LiOptionState = "active" | "inactive";

export type PublicAuditV2LiOption = {
  semantics: PublicAuditV2LiOptionSemantics;
  state: PublicAuditV2LiOptionState;
};

/** Control tal como lo devuelve el colector del navegador. Solo contiene texto transitorio, nunca se persiste. */
export type PublicAuditV2LiRawControl = {
  /** Nombre accesible del control (etiqueta, aria-label o texto de su fila). */
  label: string;
  /** Texto de la fila o grupo que contiene el control. Solo sirve para reconocer el interés legítimo. */
  context: string;
  /** Estado marcado; null cuando no es legible (p. ej. aria-checked ausente o estado indeterminado). */
  checked: boolean | null;
};

/** Resultado de clasificar un control del panel. `unreadable` impide la lectura completa (fail-closed). */
export type PublicAuditV2LiControlClassification =
  | ({ kind: "li_option" } & PublicAuditV2LiOption)
  | { kind: "not_li_option" }
  | { kind: "unreadable" };

/** Lectura del panel visible de una fase. */
export type PublicAuditV2LiPanelReading =
  | { status: "measured"; options: PublicAuditV2LiOption[] }
  | { status: "not_evaluable"; reason: PublicAuditV2LiNotEvaluableReason };
