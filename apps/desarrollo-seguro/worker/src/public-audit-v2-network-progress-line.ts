import { PublicAuditV2BrowserContractError } from "./public-audit-v2-browser-run-contract.js";

/**
 * Eventos de progreso de las fases de red (E-2b). Solo estos: Localizar (`target_resolution`) se cierra con `completed`
 * o `partial`, y Visitar (`navigation`) se abre con `started` y se cierra con `completed`, `partial` o `failed`.
 * El `started` de Localizar y el `failed` sin evidencia los emite el worker, no la ejecución aislada.
 */
export type PublicAuditV2NetworkPhaseEvent =
  | { stage: "target_resolution"; code: "completed" | "partial" }
  | { stage: "navigation"; code: "started" | "completed" | "partial" | "failed" };

const NETWORK_PHASE_EVENTS: readonly PublicAuditV2NetworkPhaseEvent[] = [
  { stage: "target_resolution", code: "completed" },
  { stage: "target_resolution", code: "partial" },
  { stage: "navigation", code: "started" },
  { stage: "navigation", code: "completed" },
  { stage: "navigation", code: "partial" },
  { stage: "navigation", code: "failed" },
];

/** Línea `{"protocolVersion":1,"requestId":…,"progress":{"stage":…,"code":…}}`. Nunca lleva datos observados. */
export function serializePublicAuditV2NetworkProgressLine(requestId: string, event: PublicAuditV2NetworkPhaseEvent): string {
  return `${JSON.stringify({ protocolVersion: 1, requestId, progress: { stage: event.stage, code: event.code } })}\n`;
}

/**
 * Valida una línea de progreso de red frente a su petición: forma exacta (tres claves), `protocolVersion` 1,
 * `requestId` propio y vocabulario cerrado. Cualquier otra cosa es un fallo del contrato de salida.
 */
export function parsePublicAuditV2NetworkProgressLine(text: string, requestId: string): PublicAuditV2NetworkPhaseEvent {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    throw new PublicAuditV2BrowserContractError("output", ["output_shape_invalid"]);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new PublicAuditV2BrowserContractError("output", ["output_shape_invalid"]);
  }
  const record = value as Record<string, unknown>;
  const progress = record.progress as Record<string, unknown> | undefined;
  const valid = Object.keys(record).length === 3 &&
    record.protocolVersion === 1 &&
    record.requestId === requestId &&
    typeof progress === "object" && progress !== null && !Array.isArray(progress) && Object.keys(progress).length === 2;
  const event = valid
    ? NETWORK_PHASE_EVENTS.find(({ stage, code }) => stage === progress?.stage && code === progress?.code)
    : undefined;
  if (event === undefined) throw new PublicAuditV2BrowserContractError("output", ["output_shape_invalid"]);
  return event;
}

/**
 * Escritor de progreso de red para el child: solo existe si la petición lo pide (`networkProgress`). Sin la marca,
 * el child no escribe ninguna línea de progreso y la salida V1 no cambia.
 */
export function createNetworkPhaseWriter(
  request: { requestId: string; networkProgress?: true },
  write: (line: string) => void,
): ((event: PublicAuditV2NetworkPhaseEvent) => void) | undefined {
  if (request.networkProgress !== true) return undefined;
  return (event) => write(serializePublicAuditV2NetworkProgressLine(request.requestId, event));
}
