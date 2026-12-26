import type { PublicAuditReport } from "../report-block.js";

/** Destino final distinto del dominio solicitado, o `null` si no hay nada que añadir. */
export type Destination = { readonly kind: "final"; readonly hostname: string } | { readonly kind: "unknown" } | null;

export function selectDestination(report: PublicAuditReport): Destination {
  if (report.finalHostname !== null && report.finalHostname !== report.hostname) return { kind: "final", hostname: report.finalHostname };
  if (report.policyVersion === "public-audit-published-report-v2" && report.finalHostname === null) return { kind: "unknown" };
  return null;
}
