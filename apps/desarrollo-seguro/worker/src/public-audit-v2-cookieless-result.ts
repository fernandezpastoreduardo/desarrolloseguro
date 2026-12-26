import type {
  PublicAuditV2CookielessCompletedProof,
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
 *   se conservan, y `completedProofs` indica que «almacenado» está completada: es evidencia positiva independiente. Lo
 *   mismo a la inversa con «repetido» completada.
 * - Un fallo real (cualquiera de las dos) tiene prioridad sobre el presupuesto agotado.
 * - `both` solo si una MISMA huella cumple «almacenado» y «repetido». Si las dos pruebas recaen en huellas distintas
 *   del mismo proveedor, se publica `stored` (prueba más fuerte de las dos) y nunca `both`.
 * - Función pura: no toca navegador ni valores. Las huellas solo viajan en memoria y nunca se publican.
 */

/** Huellas por proveedor que cumplen cada prueba. Las claves son los proveedores de `providerIds`. */
export type ProofFingerprintsByProvider = Readonly<Record<string, readonly string[]>>;

/**
 * Prueba «almacenado» (C3b-2 correctiva, spec: sección «Prueba almacenada: criterio temporal»). Sale de la recarga: el
 * valor debe estar en el almacenamiento ANTES de la petición de la recarga y la petición debe ser válida. Si la recarga
 * no llega a ejecutarse por presupuesto, el estado es `budget`; un fallo real (lectura, recarga) es `failed`.
 */
export type StoredProofOutcome =
  | {
    status: "completed"; providerIds: readonly string[]; fingerprintsByProvider: ProofFingerprintsByProvider;
    /** Solo tras rechazar: proveedores vistos únicamente por un intento que el análisis bloqueó. */
    attemptedProviderIds?: readonly string[];
    /** De esos, los que no tienen ninguna petición respondida con el valor: solo intento. */
    blockedProviderIds?: readonly string[];
  }
  | { status: "budget" }
  | { status: "failed" };

export type RepeatProofOutcome =
  | { status: "completed"; providerIds: readonly string[]; fingerprintsByProvider: ProofFingerprintsByProvider }
  | { status: "budget" }
  | { status: "failed" };

/** Resultado de las dos pruebas de una observación, producido por la misma recarga y tomado en un único recorrido. */
export type CookielessProofs = { stored: StoredProofOutcome; repeat: RepeatProofOutcome };

export function buildCookielessIdentifier(
  stored: StoredProofOutcome,
  repeat: RepeatProofOutcome,
): PublicAuditV2CookielessIdentifier {
  const storedByProvider = stored.status === "completed" ? stored.fingerprintsByProvider : {};
  const repeatedByProvider = repeat.status === "completed" ? repeat.fingerprintsByProvider : {};
  const storedIds = stored.status === "completed" ? stored.providerIds : [];
  const repeatedIds = repeat.status === "completed" ? repeat.providerIds : [];
  const providerIds = [...new Set([...storedIds, ...repeatedIds])].sort(compareText);
  const providers: PublicAuditV2CookielessProvider[] = providerIds.map((providerId) => ({
    providerId,
    proof: proofOf(
      storedIds.includes(providerId),
      repeatedIds.includes(providerId),
      fingerprintsOf(storedByProvider, providerId),
      fingerprintsOf(repeatedByProvider, providerId),
    ),
  }));
  return { status: statusOf(stored, repeat), completedProofs: completedProofsOf(stored, repeat), providers };
}

/** Pruebas completadas, en orden canónico. Una prueba no completada nunca aparece, aunque la otra sí. */
function completedProofsOf(stored: StoredProofOutcome, repeat: RepeatProofOutcome): PublicAuditV2CookielessCompletedProof[] {
  const proofs: PublicAuditV2CookielessCompletedProof[] = [];
  if (stored.status === "completed") proofs.push("stored");
  if (repeat.status === "completed") proofs.push("repeated");
  return proofs;
}

function statusOf(stored: StoredProofOutcome, repeat: RepeatProofOutcome): PublicAuditV2CookielessStatus {
  if (stored.status === "completed" && repeat.status === "completed") return "measured";
  if (stored.status === "failed" || repeat.status === "failed") return "not_measured_failed";
  return "not_measured_budget";
}

/**
 * Prueba publicada de un proveedor. `both` exige una huella común a ambas pruebas; con pruebas en huellas distintas
 * se publica `stored`, y solo «repetido» publica `repeated`.
 */
function proofOf(
  hasStored: boolean,
  hasRepeated: boolean,
  storedFingerprints: readonly string[],
  repeatedFingerprints: readonly string[],
): PublicAuditV2CookielessProof {
  if (hasStored && hasRepeated && storedFingerprints.some((fingerprint) => repeatedFingerprints.includes(fingerprint))) {
    return "both";
  }
  return hasStored ? "stored" : "repeated";
}

/**
 * Huellas de un proveedor. Solo cuenta la propiedad propia: un providerId como `constructor` o `__proto__` no debe
 * encontrar nada heredado de `Object.prototype`.
 */
function fingerprintsOf(byProvider: ProofFingerprintsByProvider, providerId: string): readonly string[] {
  return Object.hasOwn(byProvider, providerId) ? byProvider[providerId]! : [];
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
