/**
 * Convierte HTML o texto plano de una política de cookies en bloques ordenados y en texto normalizado.
 * Módulo puro: no hace red, no usa DOM del navegador y no conserva el texto más allá de la lectura.
 */
import { defaultTreeAdapter, parse } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";
import { collapseWhitespace } from "./public-audit-v2-cookie-policy-text.js";

type TreeNode = DefaultTreeAdapterMap["node"];
type TreeElement = DefaultTreeAdapterMap["element"];

/** Profundidad máxima de anidamiento que el recorrido acepta; por encima el documento no es interpretable. */
export const MAX_POLICY_NESTING_DEPTH = 256;

export type PolicyRows = readonly (readonly string[])[];

export type PolicyBlock =
  | { readonly kind: "line"; readonly text: string }
  | { readonly kind: "heading"; readonly text: string }
  | { readonly kind: "table"; readonly rows: PolicyRows };

export type PolicyDocument = {
  readonly blocks: readonly PolicyBlock[];
  /** Texto completo sin etiquetas ni espacios sobrantes; base del hash de Q11. */
  readonly normalizedText: string;
};

export class PolicyNestingError extends Error {
  constructor() {
    super("La política supera la profundidad de anidamiento admitida");
    this.name = "PolicyNestingError";
  }
}

const NON_TEXT_ELEMENTS = new Set(["head", "script", "style", "noscript", "template"]);
const HEADING_ELEMENTS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
const LINE_BREAK_ELEMENTS = new Set([
  "address", "article", "aside", "blockquote", "body", "br", "caption", "dd", "details", "dialog", "div", "dl",
  "dt", "fieldset", "figcaption", "figure", "footer", "form", "header", "hr", "html", "li", "main", "nav", "ol",
  "p", "pre", "section", "summary", "ul",
]);

/** Lee el documento y devuelve sus bloques y su texto normalizado. Lanza `PolicyNestingError` si el anidamiento excede el límite. */
export function readPolicyDocument(markup: string): PolicyDocument {
  const root = parse(markup);
  const blocks: PolicyBlock[] = [];
  collectBlocks(root, 0, blocks, { pending: [] });
  const textParts: string[] = [];
  collectText(root, 0, textParts);
  return { blocks, normalizedText: collapseWhitespace(textParts.join(" ")) };
}

type LineState = { pending: string[] };

function flushLine(blocks: PolicyBlock[], state: LineState): void {
  const text = collapseWhitespace(state.pending.join(""));
  state.pending = [];
  if (text !== "") {
    blocks.push({ kind: "line", text });
  }
}

function collectBlocks(node: TreeNode, depth: number, blocks: PolicyBlock[], state: LineState): void {
  if (depth > MAX_POLICY_NESTING_DEPTH) {
    throw new PolicyNestingError();
  }
  if (defaultTreeAdapter.isTextNode(node)) {
    appendTextWithLineBreaks(node.value, blocks, state);
    return;
  }
  if (defaultTreeAdapter.isElementNode(node)) {
    collectElementBlocks(node, depth, blocks, state);
    return;
  }
  if ("childNodes" in node) {
    flushLine(blocks, state);
    visitChildren(node, depth, blocks, state);
    flushLine(blocks, state);
  }
}

function collectElementBlocks(element: TreeElement, depth: number, blocks: PolicyBlock[], state: LineState): void {
  const tag = element.tagName;
  if (NON_TEXT_ELEMENTS.has(tag)) {
    return;
  }
  if (tag === "table") {
    flushLine(blocks, state);
    blocks.push({ kind: "table", rows: collectRows(element, depth + 1) });
    return;
  }
  if (HEADING_ELEMENTS.has(tag)) {
    flushLine(blocks, state);
    const textParts: string[] = [];
    collectText(element, depth + 1, textParts);
    const text = collapseWhitespace(textParts.join(" "));
    if (text !== "") {
      blocks.push({ kind: "heading", text });
    }
    return;
  }
  if (LINE_BREAK_ELEMENTS.has(tag)) {
    flushLine(blocks, state);
    visitChildren(element, depth, blocks, state);
    flushLine(blocks, state);
    return;
  }
  visitChildren(element, depth, blocks, state);
}

function visitChildren(node: TreeNode, depth: number, blocks: PolicyBlock[], state: LineState): void {
  if (!("childNodes" in node)) {
    return;
  }
  for (const child of node.childNodes) {
    collectBlocks(child, depth + 1, blocks, state);
  }
}

/** Texto de un nodo de texto: cada salto de línea en el código fuente separa líneas (texto libre). */
function appendTextWithLineBreaks(value: string, blocks: PolicyBlock[], state: LineState): void {
  const pieces = value.split(/\r\n|\r|\n/u);
  pieces.forEach((piece, index) => {
    if (index > 0) {
      flushLine(blocks, state);
    }
    state.pending.push(piece);
  });
}

function collectRows(table: TreeElement, depth: number): PolicyRows {
  const rows: string[][] = [];
  const visit = (node: TreeNode, nodeDepth: number): void => {
    if (nodeDepth > MAX_POLICY_NESTING_DEPTH) {
      throw new PolicyNestingError();
    }
    if (!("childNodes" in node)) {
      return;
    }
    for (const child of node.childNodes) {
      if (!defaultTreeAdapter.isElementNode(child) || child.tagName === "table") {
        continue;
      }
      if (child.tagName === "tr") {
        const cells = child.childNodes
          .filter((cell): cell is TreeElement => defaultTreeAdapter.isElementNode(cell) && (cell.tagName === "td" || cell.tagName === "th"))
          .map((cell) => textOfElement(cell, nodeDepth + 1));
        if (cells.length > 0) {
          rows.push(cells);
        }
      } else {
        visit(child, nodeDepth + 1);
      }
    }
  };
  visit(table, depth);
  return rows;
}

function textOfElement(element: TreeElement, depth: number): string {
  const parts: string[] = [];
  collectText(element, depth, parts);
  return collapseWhitespace(parts.join(" "));
}

function collectText(node: TreeNode, depth: number, parts: string[]): void {
  if (depth > MAX_POLICY_NESTING_DEPTH) {
    throw new PolicyNestingError();
  }
  if (defaultTreeAdapter.isTextNode(node)) {
    parts.push(node.value);
    return;
  }
  if (defaultTreeAdapter.isElementNode(node) && NON_TEXT_ELEMENTS.has(node.tagName)) {
    return;
  }
  if ("childNodes" in node) {
    for (const child of node.childNodes) {
      collectText(child, depth + 1, parts);
    }
  }
}
