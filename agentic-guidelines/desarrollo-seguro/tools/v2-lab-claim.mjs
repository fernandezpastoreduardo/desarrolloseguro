// Construcción de la petición (claim) del laboratorio V2. Módulo puro: sin efectos ni lecturas de disco.
import { randomUUID } from "node:crypto";

// jobId debe ser UUID: el contrato del worker (isUuid) rechaza "lab-<uuid>" con job_id_invalid.
export function buildLabClaim(domain, targetUrl) {
  return {
    jobId: randomUUID(),
    analysisId: randomUUID(),
    hostname: domain,
    profileVersion: "public-audit-v1",
    targetUrl,
    leaseToken: `lab-${randomUUID()}`,
  };
}
