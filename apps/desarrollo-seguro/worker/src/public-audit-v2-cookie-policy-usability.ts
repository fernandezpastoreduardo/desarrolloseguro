/**
 * Decide si un cuerpo leído por HTTP contiene tablas o texto utilizable (R8 y Q6).
 * Si no lo contiene, el lector recurre al navegador. Módulo puro.
 */
import { parse } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";
import type { CookiePolicyBodyFormat } from "./public-audit-v2-cookie-policy-page-port.js";

type TreeNode = DefaultTreeAdapterMap["node"];
type TreeElement = DefaultTreeAdapterMap["element"];
type TreeTextNode = DefaultTreeAdapterMap["textNode"];

/**
 * Umbral de texto visible para considerar utilizable un cuerpo sin tablas.
 * Decisión de implementación de CP2 (no fijada en la spec): por debajo, se asume una página vacía o una
 * cáscara que necesita ejecución de scripts.
 */
export const MIN_USABLE_TEXT_LENGTH = 200;

const NON_VISIBLE_TAGS = new Set(["script", "style", "noscript", "template"]);

export type BodyUsability = { readonly hasTable: boolean; readonly textLength: number };

export function measureBodyUsability(body: string, format: CookiePolicyBodyFormat): BodyUsability {
  if (format === "text") {
    return { hasTable: false, textLength: normalizeLength(body) };
  }
  const document = parse(body);
  const visible: string[] = [];
  let hasTable = false;
  const visit = (node: TreeNode): void => {
    if (isElement(node)) {
      if (node.tagName === "table") hasTable = true;
      if (NON_VISIBLE_TAGS.has(node.tagName)) return;
    }
    if (isText(node)) {
      visible.push(node.value);
      return;
    }
    if ("childNodes" in node) {
      for (const child of node.childNodes) visit(child);
    }
  };
  visit(document);
  return { hasTable, textLength: normalizeLength(visible.join(" ")) };
}

export function isUsableBody(body: string, format: CookiePolicyBodyFormat): boolean {
  const usability = measureBodyUsability(body, format);
  return usability.hasTable || usability.textLength >= MIN_USABLE_TEXT_LENGTH;
}

function normalizeLength(text: string): number {
  return text.replace(/\s+/g, " ").trim().length;
}

function isElement(node: TreeNode): node is TreeElement {
  return "tagName" in node;
}

function isText(node: TreeNode): node is TreeTextNode {
  return "value" in node && node.nodeName === "#text";
}
