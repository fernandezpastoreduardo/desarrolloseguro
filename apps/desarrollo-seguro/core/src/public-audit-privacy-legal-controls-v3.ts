/**
 * Controles de privacidad y cumplimiento legal de la nota V3 con Seguridad (SEC4W-5, dictamen 37, punto 1).
 *
 * Numeración de `agentic-guidelines/desarrollo-seguro/public-audit-v2-privacy-legal-controls.md` (PL1): P1–P4 son los
 * controles de privacidad y L1–L3 los de cumplimiento legal. Privacidad pesa 35 repartidos en 4 controles (8,75 cada
 * uno) y cumplimiento legal 35 en 3 (11,67 cada uno). Un control cuenta como evaluado si su regla se midió, tenga o no
 * hallazgo: la medición la produce el worker. Los controles P2 y P4 son de apoyo: se miden y cuentan como evaluados, pero
 * no penalizan por sí solos (dictamen 37, punto 1).
 *
 * Módulo puro: no lee informes ni capturas.
 */
export const PRIVACY_LEGAL_CONTROL_IDS_V3 = ["P1", "P2", "P3", "P4", "L1", "L2", "L3"] as const;
export type PrivacyLegalControlIdV3 = (typeof PRIVACY_LEGAL_CONTROL_IDS_V3)[number];

export type PrivacyLegalControlDimensionV3 = "privacy" | "legal";

export type PrivacyLegalControlDefinitionV3 = {
  readonly dimension: PrivacyLegalControlDimensionV3;
  /** Regla causal (`causalRuleRef`) de la tabla de dimensiones V3. */
  readonly ruleRef: string;
  /** Si el control puede penalizar por sí solo. P2 y P4 no penalizan (dictamen 37, punto 1). */
  readonly penalizes: boolean;
};

export const PRIVACY_LEGAL_CONTROLS_V3: Readonly<Record<PrivacyLegalControlIdV3, PrivacyLegalControlDefinitionV3>> = {
  P1: { dimension: "privacy", ruleRef: "tracker_identifier_before_choice_v1", penalizes: true },
  P2: { dimension: "privacy", ruleRef: "tracker_identifier_after_reject_v1", penalizes: false },
  P3: { dimension: "privacy", ruleRef: "tracker_identifier_accredited_after_reject_v1", penalizes: true },
  P4: { dimension: "privacy", ruleRef: "tracker_request_after_reject_v1", penalizes: false },
  L1: { dimension: "legal", ruleRef: "tracker_storage_before_choice_v1", penalizes: true },
  L2: { dimension: "legal", ruleRef: "tracker_storage_after_reject_v1", penalizes: true },
  L3: { dimension: "legal", ruleRef: "no_notice_unexempt_cookies_before_choice_v1", penalizes: true },
};

/** Número de controles de cada dimensión (dictamen 37, punto 1): privacidad 4, cumplimiento legal 3. */
export const PRIVACY_LEGAL_CONTROL_TOTALS_V3 = { privacy: 4, legal: 3 } as const;

export type PrivacyLegalControlCountsV3 = {
  readonly privacy: { readonly measured: number; readonly total: number };
  readonly legal: { readonly measured: number; readonly total: number };
};

/**
 * Cuenta los controles medidos de cada dimensión. `measured` debe tener una entrada booleana por cada control.
 * `notApplicable` (dictamen 37 §8: lo no aplicable no afecta a la completitud) saca esos controles del total sin
 * cambiar el peso de la dimensión: un control que no aplica no cuenta ni como medido ni como pendiente.
 */
export function controlCountsV3(
  measured: Readonly<Record<PrivacyLegalControlIdV3, boolean>>,
  notApplicable: readonly PrivacyLegalControlIdV3[] = [],
): PrivacyLegalControlCountsV3 {
  const applicable = (dimension: PrivacyLegalControlDimensionV3) => PRIVACY_LEGAL_CONTROL_IDS_V3
    .filter((id) => PRIVACY_LEGAL_CONTROLS_V3[id].dimension === dimension && !notApplicable.includes(id));
  const count = (dimension: PrivacyLegalControlDimensionV3) => applicable(dimension).filter((id) => measured[id] === true).length;
  return {
    privacy: { measured: count("privacy"), total: applicable("privacy").length },
    legal: { measured: count("legal"), total: applicable("legal").length },
  };
}
