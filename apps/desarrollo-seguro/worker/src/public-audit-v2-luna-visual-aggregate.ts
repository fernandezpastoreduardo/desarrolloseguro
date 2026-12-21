import {
  captureIdsForLunaVisionLoadV1,
  isLunaVisionCaptureReasonForState,
  PublicAuditLunaVisionContractError,
  type PublicAuditLunaVisionAggregateReasonCodeV1,
  type PublicAuditLunaVisionCaptureOutputV1,
  type PublicAuditLunaVisionLoadOutputV1,
  type PublicAuditLunaVisionLoadV1,
  type PublicAuditLunaVisionStateV1,
} from "@desarrolloseguro/core";

/**
 * Agregación determinista del análisis visual de Luna (spec `public-audit-v2-luna-vision.md`, sección 5.2 y preguntas
 * P8 y P10). Solo reduce las salidas ya validadas por core y el transporte; no interpreta texto ni llama al proveedor.
 */

/** Análisis ejecutado: cargas evaluadas en orden y si el presupuesto de etapa se agotó. */
export type PublicAuditLunaVisualAnalysisV2 = {
  loads: readonly PublicAuditLunaVisionLoadOutputV1[];
  stageBudgetExhausted: boolean;
};

/**
 * Entrada del agregado. `not_run`: no se llamó a Luna (sección 2). `budget_exhausted`: el tope diario se agotó antes de
 * cualquier llamada (sección 5.2, paso 0).
 */
export type PublicAuditLunaVisualInputV2 =
  | { status: "not_run" }
  | { status: "budget_exhausted" }
  | { status: "analyzed"; analysis: PublicAuditLunaVisualAnalysisV2 };

export type PublicAuditLunaVisualAggregateV2 =
  | { state: "not_run" }
  | {
    state: PublicAuditLunaVisionStateV1;
    reason: PublicAuditLunaVisionAggregateReasonCodeV1;
  };

const EXPECTED_LOADS: readonly PublicAuditLunaVisionLoadV1[] = ["load1", "load2"];
const CONTRACT_CODE = "luna_visual_aggregate_input";

/** Aplica la sección 5.2 a la entrada visual y devuelve el estado agregado con su motivo cerrado. */
export function aggregatePublicAuditLunaVisualV2(input: PublicAuditLunaVisualInputV2): PublicAuditLunaVisualAggregateV2 {
  switch (input.status) {
    case "not_run":
      return { state: "not_run" };
    case "budget_exhausted":
      return { state: "indeterminate", reason: "budget_exhausted" };
    case "analyzed":
      validateAnalysis(input.analysis);
      return aggregateAnalysis(input.analysis);
    default:
      throw new PublicAuditLunaVisionContractError(CONTRACT_CODE);
  }
}

function aggregateAnalysis(analysis: PublicAuditLunaVisualAnalysisV2): PublicAuditLunaVisualAggregateV2 {
  const captures = analysis.loads.flatMap((load) => (load.status === "classified" ? load.captures : []));

  // Paso 1: un present válido prevalece aunque otras capturas o cargas fallen. Motivo: el de la primera captura present.
  const firstPresent = captures.find((capture) => capture.state === "present");
  if (firstPresent) return { state: "present", reason: firstPresent.reasonCode };

  const allLoadsClassified = analysis.loads.every((load) => load.status === "classified");
  const complete = analysis.loads.length === EXPECTED_LOADS.length && allLoadsClassified && !analysis.stageBudgetExhausted;

  // Paso 2: ausencia solo si las seis capturas son válidas y todas absent (ambas cargas dan absent).
  if (complete && captures.length === 6 && captures.every((capture) => capture.state === "absent")) {
    return { state: "absent", reason: "no_consent_mechanism_visible" };
  }

  // Paso 3, por orden de prioridad: fallo de llamada, conjunto incompleto, capturas mezcladas, motivo indeterminado.
  if (analysis.loads.some((load) => load.status === "failed")) {
    return { state: "indeterminate", reason: "capture_failed" };
  }
  if (!complete || captures.length !== 6) {
    return { state: "indeterminate", reason: "incomplete_capture_set" };
  }
  if (captures.some((capture) => capture.state === "absent")) {
    return { state: "indeterminate", reason: "mixed_captures" };
  }
  return { state: "indeterminate", reason: indeterminateReasonOf(captures[0]) };
}

function indeterminateReasonOf(capture: PublicAuditLunaVisionCaptureOutputV1): PublicAuditLunaVisionAggregateReasonCodeV1 {
  if (!isLunaVisionCaptureReasonForState("indeterminate", capture.reasonCode)) {
    throw new PublicAuditLunaVisionContractError(CONTRACT_CODE);
  }
  return capture.reasonCode;
}

/** Comprueba que cada carga y cada captura siguen el orden fijo de la entrada (sección 4 y 5). */
function validateAnalysis(analysis: PublicAuditLunaVisualAnalysisV2): void {
  if (analysis.loads.length > EXPECTED_LOADS.length) {
    throw new PublicAuditLunaVisionContractError(CONTRACT_CODE);
  }
  analysis.loads.forEach((load, index) => {
    if (load.load !== EXPECTED_LOADS[index]) throw new PublicAuditLunaVisionContractError(CONTRACT_CODE);
    const expectedIds = captureIdsForLunaVisionLoadV1(load.load);
    const ids = load.captures.map((capture) => capture.captureId);
    if (ids.length !== expectedIds.length || ids.some((id, position) => id !== expectedIds[position])) {
      throw new PublicAuditLunaVisionContractError(CONTRACT_CODE);
    }
  });
}
