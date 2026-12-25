/**
 * Productor del campo `securityDimension` del informe V2: hechos medidos en la run → dimensión → contrato publicado.
 * Un fallo aquí nunca tumba el análisis: se registra un evento cerrado (sin mensaje ni datos del sitio) y el informe
 * sale sin el campo.
 */
import type { PublicAuditCaptureDeterministicFactsV2, PublicAuditRunV2 } from "@desarrolloseguro/core";
import {
  parsePublicAuditPublishedSecurityDimensionV1,
  type PublicAuditPublishedSecurityDimensionV1,
} from "@desarrolloseguro/core/public-audit-published-security-dimension-v1";
import {
  evaluatePublicAuditSecurityDimensionV1,
  PUBLIC_AUDIT_SECURITY_DIMENSION_VERSION_V1,
} from "@desarrolloseguro/core/public-audit-security-dimension-v1";
import { projectSecurityDimensionFactsV2 } from "./public-audit-security-dimension-facts-v2.js";

export const SECURITY_DIMENSION_FAILURE_EVENT_V2 = "public_audit_v2_security_dimension_failed";

export function buildPublishedSecurityDimensionV2(
  run: PublicAuditRunV2,
  facts?: PublicAuditCaptureDeterministicFactsV2,
): PublicAuditPublishedSecurityDimensionV1 | undefined {
  try {
    const dimensionFacts = projectSecurityDimensionFactsV2({
      evidence: run.deterministicMeasurements.evidence, ...(facts === undefined ? {} : { facts }),
    });
    const result = evaluatePublicAuditSecurityDimensionV1(dimensionFacts, true);
    return parsePublicAuditPublishedSecurityDimensionV1({
      policyVersion: PUBLIC_AUDIT_SECURITY_DIMENSION_VERSION_V1,
      evaluation: result.evaluation,
      score: result.publishedScore,
      measured: result.measured,
      applicable: result.applicable,
    });
  } catch {
    process.stderr.write(`${JSON.stringify({ event: SECURITY_DIMENSION_FAILURE_EVENT_V2 })}\n`);
    return undefined;
  }
}
