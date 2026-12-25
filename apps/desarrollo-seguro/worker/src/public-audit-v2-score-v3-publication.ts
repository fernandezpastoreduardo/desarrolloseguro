/**
 * Publicación de la nota V3 en un informe V2 (T5b de `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`,
 * forma de T6-0a).
 *
 * Decide el bloque `scoreV3` que entra en el informe a partir de la bandera, la observación esencial y la entrada de la
 * V3 que haya podido construir el llamador. Reglas:
 * - bandera apagada (o `undefined`): no hay bloque; el informe no cambia.
 * - entrada ausente: no se inventa nota. El motivo es `essential_observation_incomplete` si la observación no está
 *   completa y `v3_input_unavailable` en otro caso. N = 0 de M (tamaño del catálogo), `appliedCapFindingRef` null.
 * - entrada presente: `assessPublicAuditScoreV3` decide y el adaptador (`buildPublicAuditV2PublishedScoreV3`) pone
 *   N de M y la referencia del tope. Solo el error de entrada del módulo se convierte en `v3_input_unavailable`.
 * `sealAllowed` nunca se publica en el MVP (Q7).
 */
import { assessPublicAuditScoreV3 } from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import { SCORE_V3_CHECK_TOTAL_V1 } from "@desarrolloseguro/core/public-audit-score-v3-check-catalog-v1";
import type {
  PublicAuditPublishedScoreV3V2,
  PublicAuditScoreV3UnavailableReasonV2,
} from "@desarrolloseguro/core/public-audit-published-score-v3-v2";
import {
  buildPublicAuditV2PublishedScoreV3,
  buildPublicAuditV2ScoreV3Input,
  type PublicAuditV2ScoreV3Source,
} from "./public-audit-v2-score-v3-adapter.js";

/** Entrada de la V3 sin la observación esencial, que se toma del propio run del informe. */
export type PublicAuditScoreV3PublicationSource = Omit<PublicAuditV2ScoreV3Source, "essentialObservation">;

/**
 * Opción que recibe el compositor. Ausente o `enabled: false`: el informe no cambia. `publishDimensions` (F3-2) solo
 * añade `scoreV3.dimensions` cuando hay entrada V3; ausente o `false`, el bloque queda como antes de F3-2.
 */
export type PublicAuditScoreV3PublicationOption =
  | {
    readonly enabled: false;
    /** DIC40D: `true` añade el bloque `scoreV4` aunque la V3 esté apagada. Ausente: el informe no cambia. */
    readonly partialScoreV4?: true;
  }
  | {
    readonly enabled: true;
    readonly publishDimensions?: boolean;
    readonly source?: PublicAuditScoreV3PublicationSource;
    /** SEC4W-2: nota con Seguridad (`public-audit-v3-security-producer.ts`). Ausente o `false`: la nota de siempre. */
    readonly securityScore?: boolean;
    /** DIC40D: añade el bloque `scoreV4` (nota parcial, bandera `DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED`). */
    readonly partialScoreV4?: true;
  };

export type PublicAuditScoreV3PublicationInput = {
  readonly essentialObservation: "complete" | "incomplete" | "failed";
  readonly source?: PublicAuditScoreV3PublicationSource;
  readonly publishDimensions?: boolean;
};

const SCORE_V3_INVALID_INPUT = "public_audit_score_v3_invalid_input";

/**
 * Bloque `scoreV3` de un informe nuevo con la bandera encendida. Con `publishDimensions` y entrada V3, añade
 * `dimensions` tal cual la entrada las calculó; el resto del bloque no cambia. Sin entrada no hay `dimensions`.
 */
export function publishPublicAuditScoreV3(input: PublicAuditScoreV3PublicationInput): PublicAuditPublishedScoreV3V2 {
  if (input.source === undefined) {
    return unavailable(input.essentialObservation === "complete" ? "v3_input_unavailable" : "essential_observation_incomplete");
  }
  const scoreInput = buildPublicAuditV2ScoreV3Input({
    ...input.source,
    essentialObservation: input.essentialObservation,
  });
  try {
    const result = assessPublicAuditScoreV3(scoreInput);
    const published = buildPublicAuditV2PublishedScoreV3(result, scoreInput);
    return input.publishDimensions === true ? { ...published, dimensions: input.source.dimensions } : published;
  } catch (error) {
    if (error instanceof Error && error.message === SCORE_V3_INVALID_INPUT) return unavailable("v3_input_unavailable");
    throw error;
  }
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
    ...(option.publishDimensions === undefined ? {} : { publishDimensions: option.publishDimensions }),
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
    resolvedChecks: 0,
    totalChecks: SCORE_V3_CHECK_TOTAL_V1,
    appliedCapFindingRef: null,
  };
}
