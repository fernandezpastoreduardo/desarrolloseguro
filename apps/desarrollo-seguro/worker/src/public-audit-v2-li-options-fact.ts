import type { PublicAuditV2LiPanelReading, PublicAuditV2LiPhase } from "./public-audit-v2-li-options-types.js";

/**
 * Proyector del hecho medido de opciones LI (pieza A). Convierte una lectura del panel en el hecho estructurado y decide
 * si puede publicarse. Solo publica el texto aprobado por el abogado (dictamen #6) para el hecho inicial, y solo si la
 * observación se hizo en contexto limpio. Ningún texto nombra proveedores, finalidades, cifras ni preceptos.
 */

/** Textos literales aprobados. No se modifican sin nuevo dictamen. */
export const PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS = {
  blockTitle: "Opciones de interés legítimo activas tras rechazar el consentimiento",
  initialFact:
    "En el estado inicial del mecanismo de consentimiento se han observado una o más opciones de interés legítimo activadas por defecto. Este estado no acredita por sí solo la ejecución efectiva de los tratamientos asociados.",
} as const;

export type PublicAuditV2LiPublicationBlockReason =
  | "not_evaluable"
  | "no_active_option"
  | "context_not_clean"
  | "no_approved_text_for_phase"
  | "phase_not_publishable";

export type PublicAuditV2LiPublication =
  | { status: "publishable"; blockTitle: string; text: string }
  | { status: "not_published"; reason: PublicAuditV2LiPublicationBlockReason };

export type PublicAuditV2LiFact = {
  kind: "legitimate_interest_options";
  phase: PublicAuditV2LiPhase;
  /** Lectura estructurada: solo semántica y estado de cada opción. Sin etiquetas ni textos de la página. */
  reading: PublicAuditV2LiPanelReading;
  publication: PublicAuditV2LiPublication;
};

export type PublicAuditV2LiFactInput = {
  phase: PublicAuditV2LiPhase;
  reading: PublicAuditV2LiPanelReading;
  /** true solo si la observación F0 se hizo en un contexto de navegador nuevo y limpio, sin estado previo. */
  cleanContext: boolean;
};

export function projectPublicAuditV2LiFact(input: PublicAuditV2LiFactInput): PublicAuditV2LiFact {
  return {
    kind: "legitimate_interest_options",
    phase: input.phase,
    reading: input.reading,
    publication: decidePublication(input),
  };
}

function decidePublication(input: PublicAuditV2LiFactInput): PublicAuditV2LiPublication {
  const { reading, phase } = input;
  if (reading.status === "not_evaluable") return blocked("not_evaluable");
  if (phase === "F3") return blocked("phase_not_publishable");
  if (!reading.options.some((option) => option.state === "active")) return blocked("no_active_option");
  if (phase === "F1") return blocked("no_approved_text_for_phase");
  // F0: el texto aprobado dice «por defecto», así que solo se publica si el contexto era limpio.
  if (!input.cleanContext) return blocked("context_not_clean");
  return {
    status: "publishable",
    blockTitle: PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS.blockTitle,
    text: PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS.initialFact,
  };
}

function blocked(reason: PublicAuditV2LiPublicationBlockReason): PublicAuditV2LiPublication {
  return { status: "not_published", reason };
}
