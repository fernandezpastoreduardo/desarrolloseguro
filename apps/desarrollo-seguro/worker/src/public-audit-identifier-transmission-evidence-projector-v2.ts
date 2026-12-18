import type { PublicAuditCaptureDeterministicFactsV2, PublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";
import { createPublicAuditDeterministicEvidenceRefV2 } from "./public-audit-deterministic-measurements-projector-v2.js";

/**
 * Filas públicas de la medición sin cookies (C3b-1): una `identifier_measurement` con el estado y una
 * `identifier_transmission` por proveedor acreditado, solo en `before_consent`. Solo categórico (estado, proveedor,
 * prueba); nunca valores ni huellas. Las dos ramas comparten la misma observación previa a la elección, así que las
 * filas se publican una sola vez, desde la rama `reject`. Sin el campo en los hechos no se produce ninguna fila.
 * Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md (C3b-1).
 */
export function projectIdentifierTransmissionEvidenceV2(
  facts: PublicAuditCaptureDeterministicFactsV2,
): PublicAuditPublishedEvidenceV1[] {
  const measurement = facts.branches
    .find((branch) => branch.branch === "reject")
    ?.phases.find((phase) => phase.phase === "before_consent")
    ?.identifierTransmission;
  if (measurement === undefined) return [];
  const observedAt = measurement.observedAt;
  const ref = (kind: "identifier_measurement" | "identifier_transmission", sequence: number) =>
    createPublicAuditDeterministicEvidenceRefV2({
      kind, branch: "reject", phase: "before_consent", checkpoint: "initial", sequence,
    });
  return [
    {
      evidenceRef: ref("identifier_measurement", 1), phase: "before_consent", observedAt,
      type: "identifier_measurement", status: measurement.status,
    },
    ...measurement.providers.map((provider, index): PublicAuditPublishedEvidenceV1 => ({
      evidenceRef: ref("identifier_transmission", index + 1), phase: "before_consent", observedAt,
      type: "identifier_transmission", providerId: provider.providerId, proof: provider.proof,
    })),
  ];
}
