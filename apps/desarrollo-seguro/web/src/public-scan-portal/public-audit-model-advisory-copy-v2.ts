import type { PublicAuditModelAdvisoryV2 } from "@desarrolloseguro/core";

export type PublicAuditModelAdvisoryCopyV2 = { title: string; description: string };

const COPY: Record<PublicAuditModelAdvisoryV2["summaryCode"], PublicAuditModelAdvisoryCopyV2> = {
  external_request_after_rejection: {
    title: "Solicitud de red tras el rechazo",
    description: "Luna señaló actividad de red que conviene revisar. Esta pista no acredita seguimiento ni una infracción y no afecta a la nota.",
  },
  storage_after_rejection: {
    title: "Almacenamiento tras el rechazo",
    description: "Luna señaló almacenamiento que conviene revisar. Esta pista no acredita por sí sola el uso de datos ni una infracción y no afecta a la nota.",
  },
  consent_signal_inconsistent: {
    title: "Señales de consentimiento inconsistentes",
    description: "Luna señaló estados que conviene contrastar con las observaciones. Esta pista no acredita una infracción y no afecta a la nota.",
  },
  destination_requires_review: {
    title: "Destino pendiente de atribución",
    description: "Luna señaló un destino que requiere contrastar con fuentes. No se infiere su empresa o jurisdicción por la IP o el hostname; esta pista no afecta a la nota.",
  },
  technical_result_requires_review: {
    title: "Comportamiento técnico pendiente de revisión",
    description: "Luna señaló un resultado que requiere comprobación técnica. Esta pista no sustituye una medición y no afecta a la nota.",
  },
  evidence_needs_context: {
    title: "Evidencia que requiere contexto",
    description: "Luna indicó que la evidencia disponible puede necesitar contexto adicional. No se presenta como un hecho acreditado y no afecta a la nota.",
  },
};

/** Resolves only closed summary codes to human-reviewed, non-model copy. */
export function resolvePublicAuditModelAdvisoryCopyV2(
  summaryCode: PublicAuditModelAdvisoryV2["summaryCode"],
): PublicAuditModelAdvisoryCopyV2 {
  return COPY[summaryCode];
}
