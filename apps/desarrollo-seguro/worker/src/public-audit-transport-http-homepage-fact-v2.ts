import { parseTransportHttpHomepageEvidenceV2, type TransportHttpHomepageEvidenceV2 } from "@desarrolloseguro/core";
import type { PublicAuditDeterministicBaselineV1 } from "./public-audit-deterministic-baseline-v1.js";

/**
 * Convierte la respuesta de DS-HTTP-01 (la petición `GET http://<host>:80/` que ya existe) en el hecho
 * `transport_http_homepage`. Solo existe cuando la sonda midió una respuesta por http:// (`finalScheme` `http` con
 * estado numérico). Cualquier otro caso devuelve lista vacía: no se inventa un hecho ni se consulta nada más.
 */
export function buildTransportHttpHomepageFactV2(input: {
  baseline: PublicAuditDeterministicBaselineV1;
  evidenceRef: string;
  observedAt: string;
}): TransportHttpHomepageEvidenceV2[] {
  const row = input.baseline.observations.find((observation) => observation.controlId === "DS-HTTP-01");
  const evidence = row?.evidence;
  if (row?.status === "observed" && evidence?.finalScheme === "https" && evidence.redirectedToHttps === true &&
      typeof evidence.upgradeStatusCode === "number" && evidence.upgradeStatusCode >= 300 && evidence.upgradeStatusCode <= 399) {
    // La portada por http:// redirigió a https: se publica su primera respuesta, marcada como redirección (control C3).
    return [parseTransportHttpHomepageEvidenceV2({
      kind: "transport_http_homepage",
      evidenceRef: input.evidenceRef,
      hostname: input.baseline.hostname,
      phase: "before_consent",
      checkpoint: "initial",
      observedAt: input.observedAt,
      scheme: "http",
      statusCode: evidence.upgradeStatusCode,
      redirectsToHttps: true,
    })];
  }
  if (row?.status !== "observed" || evidence?.finalScheme !== "http" || typeof evidence.statusCode !== "number") return [];
  return [parseTransportHttpHomepageEvidenceV2({
    kind: "transport_http_homepage",
    evidenceRef: input.evidenceRef,
    hostname: input.baseline.hostname,
    phase: "before_consent",
    checkpoint: "initial",
    observedAt: input.observedAt,
    scheme: "http",
    statusCode: evidence.statusCode,
  })];
}
