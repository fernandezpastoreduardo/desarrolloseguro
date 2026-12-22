import { PublicAuditV2BrowserContractError } from "./public-audit-v2-browser-run-contract.js";

/**
 * Eventos de progreso que la observación con navegador emite mientras ocurre, antes de su respuesta final.
 * Solo dos: la captura queda terminada cuando la lectura previa a elegir ya está completa, y el consentimiento
 * empieza cuando se ejecuta el paso de rechazo. El resto de fases las publica el procesador.
 */
export type PublicAuditV2BrowserPhaseEvent =
  | { stage: "capture"; code: "completed" }
  | { stage: "consent"; code: "started" };

const PHASE_EVENTS: readonly PublicAuditV2BrowserPhaseEvent[] = [
  { stage: "capture", code: "completed" },
  { stage: "consent", code: "started" },
];

/**
 * Línea de progreso del protocolo de observación: lleva la clave `progress` y nunca datos observados. Se distingue de la
 * respuesta final porque esta no tiene esa clave. Viaja como líneas previas a la respuesta final en el mismo canal.
 */
export function serializePublicAuditV2BrowserProgressLine(requestId: string, event: PublicAuditV2BrowserPhaseEvent): string {
  return `${JSON.stringify({ protocolVersion: 1, requestId, progress: { stage: event.stage, code: event.code } })}\n`;
}

/** `true` si la línea (ya leída como texto) es de progreso. Cualquier otra forma es parte de la respuesta final. */
export function isPublicAuditV2BrowserProgressLine(text: string): boolean {
  try {
    const value = JSON.parse(text) as unknown;
    return typeof value === "object" && value !== null && !Array.isArray(value) && Object.hasOwn(value, "progress");
  } catch {
    return false;
  }
}

/**
 * Valida una línea de progreso frente a su petición. Un progreso fuera del vocabulario cerrado o de otra petición
 * es un fallo del contrato de salida: nunca se publica ni se ignora en silencio.
 */
export function parsePublicAuditV2BrowserProgressLine(text: string, requestId: string): PublicAuditV2BrowserPhaseEvent {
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
    typeof progress === "object" && progress !== null && Object.keys(progress).length === 2;
  const event = valid ? PHASE_EVENTS.find(({ stage, code }) => stage === progress?.stage && code === progress?.code) : undefined;
  if (event === undefined) throw new PublicAuditV2BrowserContractError("output", ["output_shape_invalid"]);
  return event;
}
