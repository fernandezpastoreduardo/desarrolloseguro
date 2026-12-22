import {
  createPublicAuditLunaVisionFailedLoadOutputV1,
  loadOfLunaVisionCaptureIdV1,
  parsePublicAuditLunaVisionInputV1,
  PublicAuditLunaVisionContractError,
  type PublicAuditLunaVisionFailureCodeV1,
  type PublicAuditLunaVisionInputV1,
  type PublicAuditLunaVisionLoadOutputV1,
  type PublicAuditLunaVisionLoadV1,
} from "@desarrolloseguro/core";
import {
  type PublicAuditLunaVisionCallDependenciesV1,
  requestPublicAuditLunaVisionLoadV1,
} from "./public-audit-luna-vision-call-v1.js";
import { buildPublicAuditLunaVisionRequestBodyV1 } from "./public-audit-luna-vision-request-v1.js";
import { assertPublicAuditLunaVisionBodyWithinLimitV1 } from "./public-audit-luna-vision-body-limit-v1.js";

/** Tiempo por llamada (spec sección 7). */
export const PUBLIC_AUDIT_LUNA_VISION_CALL_TIMEOUT_MS_V1 = 20_000;
/** Tiempo por etapa para el conjunto de llamadas de un análisis, reintentos incluidos (spec sección 7). */
export const PUBLIC_AUDIT_LUNA_VISION_STAGE_TIMEOUT_MS_V1 = 90_000;
/** Un intento más solo para `invalid_response` (decisión P7). `refusal`, timeouts y fallos HTTP no se reintentan. */
const MAX_ATTEMPTS_PER_LOAD = 2;
const RETRYABLE_FAILURE_CODES: readonly PublicAuditLunaVisionFailureCodeV1[] = ["invalid_response"];

export type PublicAuditLunaVisionTransportDependenciesV1 = PublicAuditLunaVisionCallDependenciesV1 & {
  /** Reloj inyectable; por defecto `Date.now`. Los tests usan un reloj falso. */
  now?: () => number;
};

export type PublicAuditLunaVisionTransportResultV1 = {
  /** Cargas evaluadas en orden: clasificadas, o fallidas con su código para cada captura. */
  loads: PublicAuditLunaVisionLoadOutputV1[];
  /**
   * `true` si el presupuesto de etapa se agotó: una carga cortada por el tiempo restante y las siguientes no se
   * evaluaron. Esas capturas no evaluadas cuentan como fallo (el combinador las trata como `incomplete_capture_set`).
   */
  stageBudgetExhausted: boolean;
};

type LoadStepV1 =
  | { kind: "evaluated"; output: PublicAuditLunaVisionLoadOutputV1 }
  | { kind: "stage_cut" };

/**
 * Orquesta las dos llamadas de un análisis (una por carga, en orden) con tiempos de llamada y de etapa, y el reintento
 * de `invalid_response`. Valida todas las entradas antes de llamar al proveedor.
 */
export function createPublicAuditLunaVisionTransportV1(dependencies: PublicAuditLunaVisionTransportDependenciesV1): {
  analyze(inputs: readonly unknown[]): Promise<PublicAuditLunaVisionTransportResultV1>;
} {
  if (typeof dependencies.apiKey !== "string" || dependencies.apiKey.trim() === "") {
    throw new Error("public_audit_luna_vision_configuration_invalid");
  }
  const now = dependencies.now ?? Date.now;
  const callDependencies: PublicAuditLunaVisionCallDependenciesV1 = {
    apiKey: dependencies.apiKey,
    ...(dependencies.fetchImpl ? { fetchImpl: dependencies.fetchImpl } : {}),
  };

  return {
    async analyze(inputs) {
      const parsed = parseLoadSet(inputs);
      const startedAt = now();
      const loads: PublicAuditLunaVisionLoadOutputV1[] = [];

      for (const input of parsed) {
        const step = await runLoad(callDependencies, input, startedAt, now);
        if (step.kind === "stage_cut") return { loads, stageBudgetExhausted: true };
        loads.push(step.output);
      }
      return { loads, stageBudgetExhausted: false };
    },
  };
}

async function runLoad(
  dependencies: PublicAuditLunaVisionCallDependenciesV1,
  input: PublicAuditLunaVisionInputV1,
  startedAt: number,
  now: () => number,
): Promise<LoadStepV1> {
  const load = loadOfInput(input);
  for (let attempt = 1; ; attempt += 1) {
    const remainingMs = PUBLIC_AUDIT_LUNA_VISION_STAGE_TIMEOUT_MS_V1 - (now() - startedAt);
    if (remainingMs <= 0) return { kind: "stage_cut" };
    const timeoutMs = Math.min(PUBLIC_AUDIT_LUNA_VISION_CALL_TIMEOUT_MS_V1, remainingMs);

    const outcome = await requestPublicAuditLunaVisionLoadV1(dependencies, { input, load, timeoutMs });
    if (outcome.status === "classified") {
      return { kind: "evaluated", output: { status: "classified", load, captures: outcome.captures } };
    }
    const cutByStage = outcome.failureCode === "model_timeout" && timeoutMs < PUBLIC_AUDIT_LUNA_VISION_CALL_TIMEOUT_MS_V1;
    if (cutByStage) return { kind: "stage_cut" };
    const canRetry = RETRYABLE_FAILURE_CODES.includes(outcome.failureCode) && attempt < MAX_ATTEMPTS_PER_LOAD;
    if (!canRetry) {
      return { kind: "evaluated", output: createPublicAuditLunaVisionFailedLoadOutputV1(load, outcome.failureCode) };
    }
  }
}

/**
 * Valida el conjunto completo antes de cualquier llamada: exactamente dos cargas, `load1` y después `load2`, y el
 * cuerpo de cada una dentro del tope de 2,5 MiB (spec 12.2 B).
 */
function parseLoadSet(inputs: readonly unknown[]): PublicAuditLunaVisionInputV1[] {
  if (!Array.isArray(inputs) || inputs.length !== 2) throw new PublicAuditLunaVisionContractError("luna_vision_transport_load_set");
  const parsed = inputs.map((input) => parsePublicAuditLunaVisionInputV1(input));
  const loads = parsed.map(loadOfInput);
  if (loads[0] !== "load1" || loads[1] !== "load2") throw new PublicAuditLunaVisionContractError("luna_vision_transport_load_set");
  for (const input of parsed) {
    assertPublicAuditLunaVisionBodyWithinLimitV1(buildPublicAuditLunaVisionRequestBodyV1(input));
  }
  return parsed;
}

function loadOfInput(input: PublicAuditLunaVisionInputV1): PublicAuditLunaVisionLoadV1 {
  return loadOfLunaVisionCaptureIdV1(input.captures[0].captureId);
}
