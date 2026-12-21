import type {
  PublicAuditAccessibilityCheckCodeV1,
  PublicAuditAccessibilityConfirmationStateV1,
  PublicAuditAccessibilityLoadResultV1,
  PublicAuditAccessibilityLoadStateV1,
  PublicAuditAccessibilityMeasurementV1,
  PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core";

/** Número de carga dentro de un perfil: dos de confirmación y una tercera si hace falta. */
export type AccessibilityConfirmationLoadNumberV1 = 1 | 2 | 3;

/** Resultados de las cargas de un perfil. `third` es null cuando la tercera carga no se ejecutó. */
export type AccessibilityProfileLoadsV1 = {
  first: readonly PublicAuditAccessibilityLoadResultV1[];
  second: readonly PublicAuditAccessibilityLoadResultV1[];
  third: readonly PublicAuditAccessibilityLoadResultV1[] | null;
};

export type AccessibilityProfileConfirmationInputV1 = {
  profile: PublicAuditAccessibilityProfileV1;
  /** Instante canónico UTC de observación, común a la fila publicada del perfil. */
  observedAt: string;
  loads: AccessibilityProfileLoadsV1;
};

/** Estado por carga de una comprobación; null si la tercera carga no evalúa esa comprobación. */
export type AccessibilityLoadStatesV1 = Readonly<
  Record<AccessibilityConfirmationLoadNumberV1, PublicAuditAccessibilityLoadStateV1 | null>
>;

/** Evidencia interna de la confirmación de una comprobación en un perfil. Nunca se publica tal cual. */
export type AccessibilityCheckConfirmationV1 = {
  code: PublicAuditAccessibilityCheckCodeV1;
  confirmation: PublicAuditAccessibilityConfirmationStateV1;
  /** Cargas que detectan la incidencia como `evaluated_issue`, en orden ascendente. */
  issueLoadNumbers: AccessibilityConfirmationLoadNumberV1[];
  loadStates: AccessibilityLoadStatesV1;
};

export type AccessibilityProfileConfirmationV1 = {
  /** Fila publicable del perfil, ya validada por el parser del contrato de core. */
  row: PublicAuditAccessibilityMeasurementV1;
  /** Confirmación interna de cada comprobación, en el orden de la lista cerrada. */
  checks: AccessibilityCheckConfirmationV1[];
};
