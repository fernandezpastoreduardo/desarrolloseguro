/** Par declarado: nombre exacto de cookie y categoría cerrada de R1. */
import type { PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";

export type CookiePolicyDeclaration = {
  readonly name: string;
  readonly category: PolicyCookieCategory;
};

/** Elimina nombres repetidos conservando el orden de aparición. */
export function uniqueNames(names: readonly string[]): string[] {
  return [...new Set(names)];
}

/** Elimina duplicados exactos (mismo nombre y misma categoría) conservando el orden de aparición. */
export function uniqueDeclarations(declarations: readonly CookiePolicyDeclaration[]): CookiePolicyDeclaration[] {
  const seen = new Set<string>();
  const unique: CookiePolicyDeclaration[] = [];
  for (const declaration of declarations) {
    const key = `${declaration.category}\u0000${declaration.name}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(declaration);
    }
  }
  return unique;
}
