import { PublicAuditV2PerformanceBudgetInputError } from "./public-audit-v2-performance-budget-types.js";

/**
 * Contador acotado: suma cantidades admitidas hasta un tope. Es el único estado numérico de peticiones y bytes del
 * presupuesto. Sin efectos fuera de sí mismo: quien lo usa decide qué hacer cuando una cantidad no cabe.
 */
export class PublicAuditV2PerformanceBudgetCounter {
  private used = 0;

  constructor(readonly cap: number) {
    if (!Number.isSafeInteger(cap) || cap <= 0) {
      throw new PublicAuditV2PerformanceBudgetInputError("invalid_limit", "El tope del contador debe ser un entero seguro positivo.");
    }
  }

  /** Cantidad admitida hasta ahora. Nunca supera `cap`. */
  get total(): number {
    return this.used;
  }

  /** `true` si `amount` cabe sin superar el tope. El consumo exacto en el tope cabe. */
  fits(amount: number): boolean {
    assertNonNegativeSafeInteger(amount);
    return this.used + amount <= this.cap;
  }

  /** Admite `amount` si cabe. Devuelve `false` y no modifica nada si no cabe. */
  tryAdd(amount: number): boolean {
    if (!this.fits(amount)) return false;
    this.used += amount;
    return true;
  }
}

/** Valida una cantidad de peticiones o bytes: entero seguro no negativo. Lanza error si no lo es. */
export function assertNonNegativeSafeInteger(amount: unknown): asserts amount is number {
  if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 0) {
    throw new PublicAuditV2PerformanceBudgetInputError(
      "invalid_amount",
      "La cantidad registrada debe ser un entero seguro no negativo.",
    );
  }
}
