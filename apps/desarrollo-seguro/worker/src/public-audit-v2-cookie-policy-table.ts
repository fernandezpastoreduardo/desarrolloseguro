/**
 * Declaraciones de una tabla HTML (R4): la tabla cuenta si tiene una columna de nombre y una columna de
 * categoría en su fila de encabezado. Una celda de categoría que no sea exactamente un sinónimo de R1
 * (por ejemplo, varias categorías en la misma celda) no cuenta. Una celda exactamente técnica o necesaria
 * (decisión A del 2026-12-24) no es una declaración de R1: su nombre se devuelve aparte, como técnico.
 */
import type { CookiePolicyDeclaration } from "./public-audit-v2-cookie-policy-declaration.js";
import { categoryOfLabel, isTechnicalLabel } from "./public-audit-v2-cookie-policy-categories.js";
import type { PolicyRows } from "./public-audit-v2-cookie-policy-document.js";
import { isCookieNameToken, normalizeLabel } from "./public-audit-v2-cookie-policy-text.js";

/** Encabezados de columna de nombre (`nombre`, `cookie`). Solo rotulan columnas; no son categorías. */
const NAME_HEADERS: ReadonlySet<string> = new Set(["nombre", "cookie"]);
/** Encabezados de columna de categoría (`finalidad`, `categoría`). */
const CATEGORY_HEADERS: ReadonlySet<string> = new Set(["finalidad", "categoria"]);

export type PolicyTableReading = {
  readonly declarations: CookiePolicyDeclaration[];
  readonly technicalNames: string[];
};

export function declarationsFromTable(rows: PolicyRows): PolicyTableReading {
  const [header, ...body] = rows;
  if (header === undefined) {
    return { declarations: [], technicalNames: [] };
  }
  const headerLabels = header.map(normalizeLabel);
  const nameIndex = headerLabels.findIndex((label) => NAME_HEADERS.has(label));
  const categoryIndex = headerLabels.findIndex((label) => CATEGORY_HEADERS.has(label));
  if (nameIndex === -1 || categoryIndex === -1) {
    return { declarations: [], technicalNames: [] };
  }

  const declarations: CookiePolicyDeclaration[] = [];
  const technicalNames: string[] = [];
  for (const row of body) {
    const name = row[nameIndex]?.trim() ?? "";
    const cell = row[categoryIndex] ?? "";
    if (!isCookieNameToken(name)) {
      continue;
    }
    const category = categoryOfLabel(cell);
    if (category !== null) {
      declarations.push({ name, category });
    } else if (isTechnicalLabel(cell)) {
      technicalNames.push(name);
    }
  }
  return { declarations, technicalNames };
}
