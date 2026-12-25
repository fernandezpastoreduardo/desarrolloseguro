/**
 * Declaraciones de listas y texto libre (R3 y decisión 4 del 2026-12-21).
 *
 * Un bloque que coincide exactamente con un sinónimo de R1 fija la categoría vigente. La categoría cubre solo
 * los nombres exactos de cookie que siguen de forma contigua a ese encabezado. Cualquier otro bloque (un
 * encabezado multicategoría o sin categoría, un párrafo o una tabla) la corta, de modo que ningún nombre
 * posterior se atribuye a una categoría que no le corresponde. Es más conservador que contar a partir de
 * cualquier encabezado: solo puede dejar de contar evidencia, nunca añadir infracciones por error.
 */
import { uniqueDeclarations, type CookiePolicyDeclaration } from "./public-audit-v2-cookie-policy-declaration.js";
import { categoryOfLabel, type PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";
import type { PolicyBlock } from "./public-audit-v2-cookie-policy-document.js";
import { declarationsFromTable } from "./public-audit-v2-cookie-policy-table.js";
import { isCookieNameToken } from "./public-audit-v2-cookie-policy-text.js";

export function collectPolicyDeclarations<Category extends string = PolicyCookieCategory>(
  blocks: readonly PolicyBlock[],
  categoryOf: (label: string) => Category | null = categoryOfLabel as (label: string) => Category | null,
): CookiePolicyDeclaration<Category>[] {
  const declarations: CookiePolicyDeclaration<Category>[] = [];
  let current: Category | null = null;

  for (const block of blocks) {
    if (block.kind === "table") {
      declarations.push(...declarationsFromTable(block.rows, categoryOf));
      current = null;
      continue;
    }
    const category = categoryOf(block.text);
    if (category !== null) {
      current = category;
    } else if (block.kind === "line" && current !== null && isCookieNameToken(block.text)) {
      declarations.push({ name: block.text, category: current });
    } else {
      current = null;
    }
  }

  return uniqueDeclarations(declarations);
}
