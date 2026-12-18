import type {
  PublicAuditV2CookielessIdentifier,
  PublicAuditV2CookielessProof,
  PublicAuditV2CookielessProvider,
  PublicAuditV2CookielessStatus,
} from "./public-audit-v2-browser-observation-types.js";

/**
 * Combinación categórica de las pruebas sin cookies (spec: public-audit-v2-cookieless-identifier-tracking.md, C2b).
 *
 * - `measured` solo si la prueba «almacenado» y la prueba «repetido» se completaron.
 * - Si la prueba «repetido» no se completó (presupuesto o fallo), los proveedores con prueba «almacenado» ya obtenida
 *   se conservan: son evidencia positiva independiente. Lo mismo a la inversa con «repetido» completada.
 * - Un fallo real (cualquiera de las dos) tiene prioridad sobre el presupuesto agotado.
 * - Función pura: no toca navegador ni valores; solo identificadores de proveedor.
 */

export type StoredProofOutcome =
  | { status: "completed"; providerIds: readonly string[] }
  | { status: "failed" };

export type RepeatProofOutcome =
  | { status: "completed"; providerIds: readonly string[] }
  | { status: "budget" }
  | { status: "failed" };

export function buildCookielessIdentifier(
  stored: StoredProofOutcome,
  repeat: RepeatProofOutcome,
): PublicAuditV2CookielessIdentifier {
  const proofs = new Map<string, Set<"stored" | "repeated">>();
  const addProof = (providerIds: readonly string[], proof: "stored" | "repeated"): void => {
    for (const providerId of providerIds) {
      const current = proofs.get(providerId) ?? new Set<"stored" | "repeated">();
      current.add(proof);
      proofs.set(providerId, current);
    }
  };
  if (stored.status === "completed") addProof(stored.providerIds, "stored");
  if (repeat.status === "completed") addProof(repeat.providerIds, "repeated");

  const providers: PublicAuditV2CookielessProvider[] = [...proofs.keys()].sort(compareText).map((providerId) => ({
    providerId,
    proof: proofOf(proofs.get(providerId)!),
  }));
  return { status: statusOf(stored, repeat), providers };
}

function statusOf(stored: StoredProofOutcome, repeat: RepeatProofOutcome): PublicAuditV2CookielessStatus {
  if (stored.status === "completed" && repeat.status === "completed") return "measured";
  if (stored.status === "failed" || repeat.status === "failed") return "not_measured_failed";
  return "not_measured_budget";
}

function proofOf(proofs: ReadonlySet<"stored" | "repeated">): PublicAuditV2CookielessProof {
  if (proofs.has("stored") && proofs.has("repeated")) return "both";
  return proofs.has("stored") ? "stored" : "repeated";
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
