/**
 * Publicación de la nota V3 en un informe V2 (T5b de `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`).
 *
 * Decide el bloque `scoreV3` que entra en el informe a partir de la bandera, la observación esencial y la entrada de la
 * V3 que haya podido construir el llamador. Reglas:
 * - bandera apagada (o `undefined`): no hay bloque; el informe no cambia.
 * - entrada ausente: no se inventa nota. El motivo es `essential_observation_incomplete` si la observación no está
 *   completa y `v3_input_unavailable` en otro caso. Cobertura 0 y completitud parcial, porque nada se ha evaluado.
 * - entrada presente: `assessPublicAuditScoreV3` decide. Solo el error de entrada del módulo se convierte en
 *   `v3_input_unavailable`; cualquier otro error se propaga.
 * `sealAllowed` nunca se publica en el MVP (Q7).
 */
import {
  assessPublicAuditScoreV3,
  type ScoreResult,
} from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import type {
  PublicAuditPublishedScoreV3V2,
  PublicAuditScoreV3UnavailableReasonV2,
} from "@desarrolloseguro/core/public-audit-published-score-v3-v2";
import {
  buildPublicAuditV2ScoreV3Input,
  type PublicAuditV2ScoreV3Source,
} from "./public-audit-v2-score-v3-adapter.js";

/** Entrada de la V3 sin la observación esencial, que se toma del propio run del informe. */
export type PublicAuditScoreV3PublicationSource = Omit<PublicAuditV2ScoreV3Source, "essentialObservation">;

/** Opción que recibe el compositor. Ausente o `enabled: false`: el informe no cambia. */
export type PublicAuditScoreV3PublicationOption =
  | { readonly enabled: false }
  | { readonly enabled: true; readonly source?: PublicAuditScoreV3PublicationSource };

export type PublicAuditScoreV3PublicationInput = {
  readonly essentialObservation: "complete" | "incomplete" | "failed";
  readonly source?: PublicAuditScoreV3PublicationSource;
};

const SCORE_V3_INVALID_INPUT = "public_audit_score_v3_invalid_input";

/** Bloque `scoreV3` de un informe nuevo con la bandera encendida. */
export function publishPublicAuditScoreV3(input: PublicAuditScoreV3PublicationInput): PublicAuditPublishedScoreV3V2 {
  if (input.source === undefined) {
    return unavailable(input.essentialObservation === "complete" ? "v3_input_unavailable" : "essential_observation_incomplete");
  }
  let result: ScoreResult;
  try {
    result = assessPublicAuditScoreV3(buildPublicAuditV2ScoreV3Input({
      ...input.source,
      essentialObservation: input.essentialObservation,
    }));
  } catch (error) {
    if (error instanceof Error && error.message === SCORE_V3_INVALID_INPUT) return unavailable("v3_input_unavailable");
    throw error;
  }
  return {
    score: result.score,
    unavailableReason: result.unavailableReason,
    appliedCap: result.appliedCap,
    coverage: result.coverage,
    completeness: result.completeness,
    provisional: result.provisional,
  };
}

/** Bloque para el compositor según la opción: `undefined` cuando la bandera está apagada. */
export function resolvePublicAuditScoreV3ForReport(
  option: PublicAuditScoreV3PublicationOption | undefined,
  essentialObservation: PublicAuditScoreV3PublicationInput["essentialObservation"],
): PublicAuditPublishedScoreV3V2 | undefined {
  if (option === undefined || !option.enabled) return undefined;
  return publishPublicAuditScoreV3({
    essentialObservation,
    ...(option.source === undefined ? {} : { source: option.source }),
  });
}

function unavailable(reason: PublicAuditScoreV3UnavailableReasonV2): PublicAuditPublishedScoreV3V2 {
  return {
    score: null,
    unavailableReason: reason,
    appliedCap: null,
    coverage: 0,
    completeness: "partial",
    provisional: false,
  };
}
