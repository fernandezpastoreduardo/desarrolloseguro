/**
 * Declaraciones de una tabla HTML (R4): la tabla cuenta si tiene una columna de nombre y una columna de
 * categoría en su fila de encabezado. Una celda de categoría que no sea exactamente un sinónimo de R1
 * (por ejemplo, varias categorías en la misma celda) no cuenta.
 */
import type { CookiePolicyDeclaration } from "./public-audit-v2-cookie-policy-declaration.js";
import type { PolicyRows } from "./public-audit-v2-cookie-policy-document.js";
import { isCookieNameToken, normalizeLabel } from "./public-audit-v2-cookie-policy-text.js";

/** Encabezados de columna de nombre (`nombre`, `cookie`). Solo rotulan columnas; no son categorías. */
const NAME_HEADERS: ReadonlySet<string> = new Set(["nombre", "cookie"]);
/** Encabezados de columna de categoría (`finalidad`, `categoría`). */
const CATEGORY_HEADERS: ReadonlySet<string> = new Set(["finalidad", "categoria"]);

export function declarationsFromTable<Category extends string>(
  rows: PolicyRows,
  categoryOf: (label: string) => Category | null,
): CookiePolicyDeclaration<Category>[] {
  const [header, ...body] = rows;
  if (header === undefined) {
    return [];
  }
  const headerLabels = header.map(normalizeLabel);
  const nameIndex = headerLabels.findIndex((label) => NAME_HEADERS.has(label));
  const categoryIndex = headerLabels.findIndex((label) => CATEGORY_HEADERS.has(label));
  if (nameIndex === -1 || categoryIndex === -1) {
    return [];
  }

  const declarations: CookiePolicyDeclaration<Category>[] = [];
  for (const row of body) {
    const name = row[nameIndex]?.trim() ?? "";
    const category = categoryOf(row[categoryIndex] ?? "");
    if (category !== null && isCookieNameToken(name)) {
      declarations.push({ name, category });
    }
  }
  return declarations;
}
