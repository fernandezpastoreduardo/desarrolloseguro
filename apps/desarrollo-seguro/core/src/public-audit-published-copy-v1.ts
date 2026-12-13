export const PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1 = "public-audit-published-copy-v1" as const;
export const PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1 = [
  "audit_complete", "audit_incomplete", "audit_failed", "accredited_findings", "confirmed_legal_violation",
] as const;

export type PublicAuditPublishedCopyV1 = {
  policyVersion: typeof PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1;
  title: string;
  description: string;
};

const SUMMARY_COPY: Record<(typeof PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1)[number], Omit<PublicAuditPublishedCopyV1, "policyVersion">> = {
  audit_complete: {
    title: "Auditoría completada",
    description: "Se completaron las observaciones esenciales incluidas en esta auditoría.",
  },
  audit_incomplete: {
    title: "Auditoría incompleta",
    description: "Algunas observaciones esenciales no pudieron completarse. Consulta la etapa y la causa indicadas.",
  },
  audit_failed: {
    title: "Auditoría fallida",
    description: "La auditoría se detuvo antes de producir un resultado completo.",
  },
  accredited_findings: {
    title: "Hallazgos acreditados",
    description: "El informe incluye hechos respaldados por la evidencia publicada.",
  },
  confirmed_legal_violation: {
    title: "Incumplimiento legal acreditado",
    description: "La evidencia del informe acredita una conducta vinculada a los preceptos legales citados.",
  },
};

const FINDING_COPY: Readonly<Record<string, Omit<PublicAuditPublishedCopyV1, "policyVersion">>> = {
  analytics_before_choice: {
    title: "Actividad analítica antes de la elección",
    description: "Se observó actividad clasificada como analítica antes de registrar la elección de consentimiento.",
  },
  consent_rejection_persisted: {
    title: "Actividad tras rechazar el consentimiento",
    description: "Se observó actividad asociada después de registrar el rechazo de cookies opcionales.",
  },
  tracking_before_consent: {
    title: "Seguimiento antes de una elección",
    description: "Se observó actividad clasificada como seguimiento antes de registrar la elección de consentimiento.",
  },
};

const UNKNOWN_FINDING_COPY: Omit<PublicAuditPublishedCopyV1, "policyVersion"> = {
  title: "Hallazgo sin descripción disponible",
  description: "Este código no tiene una descripción revisada en la versión actual del catálogo.",
};

/** Resolves allowlisted summary codes without exposing model-generated prose. */
export function resolvePublicAuditSummaryCopyV1(
  summaryCode: (typeof PUBLIC_AUDIT_PUBLISHED_SUMMARY_CODES_V1)[number],
): PublicAuditPublishedCopyV1 {
  return { policyVersion: PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1, ...SUMMARY_COPY[summaryCode] };
}

/** Unknown finding codes receive fixed copy; their raw value is never returned to presentation. */
export function resolvePublicAuditFindingCopyV1(findingCode: string): PublicAuditPublishedCopyV1 {
  return {
    policyVersion: PUBLIC_AUDIT_PUBLISHED_COPY_VERSION_V1,
    ...(FINDING_COPY[findingCode] ?? UNKNOWN_FINDING_COPY),
  };
}
