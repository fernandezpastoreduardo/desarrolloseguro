/** Par declarado: nombre exacto de cookie y categoría cerrada de R1. */
import type { PolicyCookieCategory, StatedPurpose } from "./public-audit-v2-cookie-policy-categories.js";

export type CookiePolicyDeclaration<Category extends string = PolicyCookieCategory> = {
  readonly name: string;
  readonly category: Category;
};

export type StatedPurposeDeclaration = {
  readonly name: string;
  readonly purpose: StatedPurpose;
};

/** Elimina duplicados exactos (mismo nombre y misma categoría) conservando el orden de aparición. */
export function uniqueDeclarations<Category extends string>(
  declarations: readonly CookiePolicyDeclaration<Category>[],
): CookiePolicyDeclaration<Category>[] {
  const seen = new Set<string>();
  const unique: CookiePolicyDeclaration<Category>[] = [];
  for (const declaration of declarations) {
    const key = `${declaration.category}\u0000${declaration.name}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(declaration);
    }
  }
  return unique;
}
