/**
 * Tipos de la pieza D (candidato específico de opciones de interés legítimo, parte pura). Sin lógica: contratos de
 * entrada (dos contextos limpios ya observados) y de salida (candidato o niveles inferiores).
 * Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-legitimate-interest-options.md («Candidato específico»).
 *
 * Vínculo proveedor-finalidad de cada opción LI: la pieza A no lo produce (solo semántica y estado). Se recibe ya
 * resuelto en la entrada; `null` significa «no identificado», y una opción activa sin identificar bloquea el candidato.
 */
import type { PublicAuditV2LiNotEvaluableReason, PublicAuditV2LiOption } from "./public-audit-v2-li-options-types.js";
import type { TechCatalogPurpose, TechCatalogStorageType } from "./public-audit-v2-tech-catalog-types.js";

/** Motivos cerrados por los que no hay candidato. Nunca incluyen valores de entrada. */
export const PUBLIC_AUDIT_V2_LI_CANDIDATE_REASONS = [
  "invalid_input",
  "contexts_not_independent",
  "context_not_clean",
  "context_not_evaluable",
  "catalog_match_ambiguous",
  "no_catalogued_tracking",
  "multiple_providers_in_context",
  "multiple_purposes_in_context",
  "purpose_not_tracking",
  "unlinked_active_option",
  "no_active_linked_option",
  "multiple_active_pairs",
  "provider_or_purpose_mismatch",
  "pair_differs_between_contexts",
] as const;
export type PublicAuditV2LiCandidateReason = (typeof PUBLIC_AUDIT_V2_LI_CANDIDATE_REASONS)[number];

/**
 * Nivel al que vuelve la decisión cuando no hay candidato. `separate_facts`: ambos contextos son evaluables y los hechos
 * se publican por separado, sin unirlos. `not_evaluable`: algún contexto no permite afirmar nada.
 */
export type PublicAuditV2LiCandidateLowerLevel = "separate_facts" | "not_evaluable";

/** Opción LI con su vínculo resuelto. `providerId` y `purpose` son null si no se han identificado. */
export type PublicAuditV2LiCandidateOption = PublicAuditV2LiOption & {
  providerId: string | null;
  purpose: TechCatalogPurpose | null;
};

export type PublicAuditV2LiCandidateOptionsReading =
  | { status: "measured"; options: readonly PublicAuditV2LiCandidateOption[] }
  | { status: "not_evaluable"; reason: PublicAuditV2LiNotEvaluableReason };

/** Cookie o clave de almacenamiento observada (nombre exacto, nunca valor). */
export type PublicAuditV2LiCandidateStorageItem = {
  type: TechCatalogStorageType;
  name: string;
};

/** Petición observada normalizada: host y ruta, sin query ni fragmento. */
export type PublicAuditV2LiCandidateRequestItem = {
  hostname: string;
  pathname: string;
};

export type PublicAuditV2LiCandidateTechActivity =
  | {
      status: "measured";
      storage: readonly PublicAuditV2LiCandidateStorageItem[];
      requests: readonly PublicAuditV2LiCandidateRequestItem[];
    }
  | { status: "not_evaluable"; reason: "activity_unavailable" };

/** Un contexto de navegador limpio e independiente del otro. `contextId` identifica la ejecución. */
export type PublicAuditV2LiCandidateContext = {
  contextId: string;
  /** true solo si el contexto era nuevo y sin estado previo (F0 de un flujo nuevo). */
  cleanContext: boolean;
  options: PublicAuditV2LiCandidateOptionsReading;
  techActivity: PublicAuditV2LiCandidateTechActivity;
};

/** Entrada exacta: dos contextos (la reproducción exigida por la spec). */
export type PublicAuditV2LiCandidateInput = {
  contexts: readonly [PublicAuditV2LiCandidateContext, PublicAuditV2LiCandidateContext];
};

export type PublicAuditV2LiCandidateDecision =
  | {
      status: "candidate";
      providerId: string;
      purpose: "individualized_tracking";
      blockTitle: string;
      text: string;
      catalogVersion: string;
    }
  | {
      status: "not_candidate";
      reason: PublicAuditV2LiCandidateReason;
      lowerLevel: PublicAuditV2LiCandidateLowerLevel;
    };
