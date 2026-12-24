/**
 * Declaraciones de listas y texto libre (R3 y decisión 4 del 2026-12-21).
 *
 * Un bloque que coincide exactamente con un sinónimo de R1 fija la categoría vigente; un bloque que coincide con el grupo
 * técnico o necesario (decisión A del 2026-12-24) fija la sección técnica. La sección cubre solo los nombres exactos de
 * cookie que siguen de forma contigua a ese encabezado. Cualquier otro bloque (un encabezado multicategoría o sin
 * categoría, un párrafo o una tabla) la corta, de modo que ningún nombre posterior se atribuye a una sección que no le
 * corresponde. Es más conservador que contar a partir de cualquier encabezado: solo puede dejar de contar evidencia, nunca
 * añadir infracciones por error.
 */
import {
  uniqueDeclarations,
  uniqueNames,
  type CookiePolicyDeclaration,
} from "./public-audit-v2-cookie-policy-declaration.js";
import { categoryOfLabel, isTechnicalLabel, type PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";
import type { PolicyBlock } from "./public-audit-v2-cookie-policy-document.js";
import { declarationsFromTable } from "./public-audit-v2-cookie-policy-table.js";
import { isCookieNameToken } from "./public-audit-v2-cookie-policy-text.js";

/** Resultado de recorrer el documento: declaraciones de R1 y nombres del grupo técnico o necesario, sin duplicados. */
export type PolicyCollection = {
  readonly declarations: CookiePolicyDeclaration[];
  readonly technicalNames: string[];
};

/** Sección vigente al recorrer los bloques: una categoría de R1, el grupo técnico o ninguna. */
type Section = { readonly kind: "category"; readonly category: PolicyCookieCategory } | { readonly kind: "technical" } | null;

export function collectPolicyDeclarations(blocks: readonly PolicyBlock[]): PolicyCollection {
  const declarations: CookiePolicyDeclaration[] = [];
  const technicalNames: string[] = [];
  let current: Section = null;

  for (const block of blocks) {
    if (block.kind === "table") {
      const table = declarationsFromTable(block.rows);
      declarations.push(...table.declarations);
      technicalNames.push(...table.technicalNames);
      current = null;
      continue;
    }
    const category = categoryOfLabel(block.text);
    if (category !== null) {
      current = { kind: "category", category };
    } else if (isTechnicalLabel(block.text)) {
      current = { kind: "technical" };
    } else if (block.kind === "line" && current !== null && isCookieNameToken(block.text)) {
      if (current.kind === "category") {
        declarations.push({ name: block.text, category: current.category });
      } else {
        technicalNames.push(block.text);
      }
    } else {
      current = null;
    }
  }

  return { declarations: uniqueDeclarations(declarations), technicalNames: uniqueNames(technicalNames) };
}
