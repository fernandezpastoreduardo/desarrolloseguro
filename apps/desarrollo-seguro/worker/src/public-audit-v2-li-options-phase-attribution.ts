import type { PublicAuditV2LiPhase } from "./public-audit-v2-li-options-types.js";

/**
 * Atribución de peticiones a fases (pieza A, criterio A5). Las acciones del flujo avanzan de forma estricta:
 * F0 (observación antes de elegir) → F1 (tras un único clic de rechazo) → F3 (abrir el panel sin guardar).
 * Las peticiones tomarán la fase de la última acción registrada; las anteriores a cualquier acción pertenecen a F0,
 * que es la carga inicial. Así, las peticiones que genera abrir el panel nunca se cuentan como consecuencia de F1.
 */

export type PublicAuditV2LiFlowAction = "observe_before_interaction" | "reject_click" | "open_preferences_panel";

export type PublicAuditV2LiFlowEvent =
  | { kind: "action"; action: PublicAuditV2LiFlowAction }
  | { kind: "request"; requestId: string };

export type PublicAuditV2LiAttributedRequest = { requestId: string; phase: PublicAuditV2LiPhase };

export class PublicAuditV2LiPhaseOrderError extends Error {
  constructor(readonly action: PublicAuditV2LiFlowAction) {
    super("public_audit_v2_li_phase_order_invalid");
  }
}

const ACTION_PHASE: Record<PublicAuditV2LiFlowAction, PublicAuditV2LiPhase> = {
  observe_before_interaction: "F0",
  reject_click: "F1",
  open_preferences_panel: "F3",
};

const PHASE_RANK: Record<PublicAuditV2LiPhase, number> = { F0: 0, F1: 1, F3: 2 };

/**
 * Asigna cada petición a su fase. Lanza `PublicAuditV2LiPhaseOrderError` si una acción no avanza en el orden F0 < F1 < F3:
 * repetir un clic de rechazo o abrir el panel antes de rechazar no es un flujo válido y no se mezcla en silencio.
 */
export function attributePublicAuditV2LiRequests(
  events: readonly PublicAuditV2LiFlowEvent[],
): PublicAuditV2LiAttributedRequest[] {
  let currentPhase: PublicAuditV2LiPhase = "F0";
  let seenAction = false;
  const attributed: PublicAuditV2LiAttributedRequest[] = [];
  for (const event of events) {
    if (event.kind === "request") {
      attributed.push({ requestId: event.requestId, phase: currentPhase });
      continue;
    }
    const nextPhase = ACTION_PHASE[event.action];
    if (seenAction && PHASE_RANK[nextPhase] <= PHASE_RANK[currentPhase]) {
      throw new PublicAuditV2LiPhaseOrderError(event.action);
    }
    if (!seenAction && nextPhase !== "F0") throw new PublicAuditV2LiPhaseOrderError(event.action);
    seenAction = true;
    currentPhase = nextPhase;
  }
  return attributed;
}
