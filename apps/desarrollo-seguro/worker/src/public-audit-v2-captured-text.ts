/**
 * Normalización de textos capturados del DOM renderizado (V2). Es la única forma de limpiar espacios de una etiqueta o un
 * nombre de control antes de que salga de la captura: la captura del snapshot y la de nodos de control la usan, y también
 * el clasificador de etiquetas (`normalizeNoticeLabel`), para que todos los módulos entiendan el mismo texto.
 *
 * Solo colapsa el espacio en blanco (saltos de línea, tabulaciones y sangrías del marcado) y recorta. No elimina otros
 * caracteres de control: un carácter de control que no sea espacio en blanco sigue siendo un incumplimiento del validador.
 */

import type { PublicAuditV2NoticeNode } from "./public-audit-v2-notice-snapshot.js";

/** Colapsa cada secuencia de espacio en blanco en un solo espacio y recorta los extremos. */
export function collapseCapturedWhitespace(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

/**
 * Etiqueta normalizada y acotada. Devuelve `undefined` si queda vacía tras normalizar: una etiqueta sin texto visible
 * se descarta (el nodo sigue existiendo sin `labelText`). Nunca lanza.
 */
export function normalizeCapturedLabel(value: string, maxChars: number): string | undefined {
  const label = collapseCapturedWhitespace(value).slice(0, maxChars).trimEnd();
  return label === "" ? undefined : label;
}

/**
 * Copia el árbol de nodos del snapshot con las etiquetas normalizadas. No cambia tags, identificadores, clases ni
 * estructura; solo reescribe `labelText` (y lo quita cuando queda vacío).
 */
export function normalizeNoticeNodeLabels(nodes: readonly PublicAuditV2NoticeNode[], maxChars: number): PublicAuditV2NoticeNode[] {
  return nodes.map((node) => {
    const { labelText, children, shadowRoot, ...rest } = node;
    const normalized: PublicAuditV2NoticeNode = { ...rest };
    const label = labelText === undefined ? undefined : normalizeCapturedLabel(labelText, maxChars);
    if (label !== undefined) normalized.labelText = label;
    if (children !== undefined) normalized.children = normalizeNoticeNodeLabels(children, maxChars);
    if (shadowRoot !== undefined) normalized.shadowRoot = normalizeNoticeNodeLabels(shadowRoot, maxChars);
    return normalized;
  });
}
