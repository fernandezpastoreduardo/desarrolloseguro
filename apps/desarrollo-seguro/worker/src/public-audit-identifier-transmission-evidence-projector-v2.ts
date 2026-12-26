import type { PublicAuditCaptureDeterministicFactsV2, PublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";
import { createPublicAuditDeterministicEvidenceRefV2 } from "./public-audit-deterministic-measurements-projector-v2.js";

/**
 * Filas públicas de la medición sin cookies (C3b-1 y tras rechazar): una `identifier_measurement` por fase medida y una
 * `identifier_transmission` por proveedor acreditado. Fases: `before_consent` (checkpoint `initial`) y `rejected`
 * (checkpoint `after_action`), ambas desde la rama `reject`. Solo categórico (estado, proveedor, prueba); nunca valores ni
 * huellas. Sin el campo en los hechos de una fase no se produce ninguna fila de esa fase.
 * Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md.
 */
const IDENTIFIER_PROJECTION_PHASES = [
  { phase: "before_consent", checkpoint: "initial" },
  { phase: "rejected", checkpoint: "after_action" },
] as const;

export function projectIdentifierTransmissionEvidenceV2(
  facts: PublicAuditCaptureDeterministicFactsV2,
): PublicAuditPublishedEvidenceV1[] {
  const branch = facts.branches.find((candidate) => candidate.branch === "reject");
  if (branch === undefined) return [];
  return IDENTIFIER_PROJECTION_PHASES.flatMap(({ phase, checkpoint }) => {
    const measurement = branch.phases.find((candidate) => candidate.phase === phase)?.identifierTransmission;
    return measurement === undefined ? [] : projectPhaseRows(measurement, phase, checkpoint);
  });
}

function projectPhaseRows(
  measurement: NonNullable<PublicAuditCaptureDeterministicFactsV2["branches"][number]["phases"][number]["identifierTransmission"]>,
  phase: "before_consent" | "rejected",
  checkpoint: "initial" | "after_action",
): PublicAuditPublishedEvidenceV1[] {
  const observedAt = measurement.observedAt;
  const ref = (kind: "identifier_measurement" | "identifier_transmission", sequence: number) =>
    createPublicAuditDeterministicEvidenceRefV2({
      kind, branch: "reject", phase, checkpoint, sequence,
    });
  return [
    {
      evidenceRef: ref("identifier_measurement", 1), phase, observedAt,
      type: "identifier_measurement", status: measurement.status, completedProofs: measurement.completedProofs,
    },
    ...measurement.providers.map((provider, index): PublicAuditPublishedEvidenceV1 => ({
      evidenceRef: ref("identifier_transmission", index + 1), phase, observedAt,
      type: "identifier_transmission", providerId: provider.providerId, proof: provider.proof,
      ...(provider.attempted === true ? { attempted: true as const } : {}),
    })),
  ];
}
