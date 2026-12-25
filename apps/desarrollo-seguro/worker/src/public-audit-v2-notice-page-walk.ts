import type { PublicAuditV2NoticeNode, PublicAuditV2NoticeTruncationReason } from "./public-audit-v2-notice-snapshot.js";

/**
 * Recorrido de un ámbito (documento o frame accesible) del snapshot de aviso (V2, T2a).
 *
 * `walkNoticeScope` se ejecuta dentro de la página con `evaluate`: debe ser autocontenida, sin referencias a símbolos
 * del módulo. Solo emite nodos que el detector (T1) puede necesitar: diálogos, contenedores con marcas de consentimiento,
 * controles, identificadores de CMP del catálogo y hosts de shadow DOM abierto. El resto de elementos se aplana en su
 * padre. Nunca emite URLs, valores de atributos que no coincidan con las marcas, ni texto distinto de la etiqueta de
 * un control (acotada).
 */

export type NoticeWalkPattern = { source: string; flags: string };

export type NoticeWalkVocabulary = {
  consentPattern: NoticeWalkPattern;
  dialogRoles: readonly string[];
  genericContainerTags: readonly string[];
  controlTags: readonly string[];
  controlRoles: readonly string[];
  catalogDomIds: readonly string[];
};

export type NoticeWalkInput = {
  vocabulary: NoticeWalkVocabulary;
  budgetMs: number;
  treeNodesRemaining: number;
  domElementsRemaining: number;
  depth: number;
  labelRawChars: number;
};

/** Nodo tal como sale de la página: `notRendered` es interno y la captura lo retira antes de emitir el snapshot. */
export type NoticeWalkNode = Omit<PublicAuditV2NoticeNode, "children" | "shadowRoot"> & {
  notRendered?: boolean;
  children?: readonly NoticeWalkNode[];
  shadowRoot?: readonly NoticeWalkNode[];
};

export type NoticeWalkResult = {
  nodes: NoticeWalkNode[];
  truncation: PublicAuditV2NoticeTruncationReason | null;
  domElementsVisited: number;
  treeNodesEmitted: number;
};

export function walkNoticeScope(input: NoticeWalkInput): NoticeWalkResult {
  const started = performance.now();
  const vocabulary = input.vocabulary;
  const consentPattern = new RegExp(vocabulary.consentPattern.source, vocabulary.consentPattern.flags);
  const dialogRoles = new Set(vocabulary.dialogRoles);
  const genericContainerTags = new Set(vocabulary.genericContainerTags);
  const controlTags = new Set(vocabulary.controlTags);
  const controlRoles = new Set(vocabulary.controlRoles);
  const catalogDomIds = new Set(vocabulary.catalogDomIds);
  const state: {
    truncation: PublicAuditV2NoticeTruncationReason | null;
    domElementsVisited: number;
    treeNodesEmitted: number;
  } = { truncation: null, domElementsVisited: 0, treeNodesEmitted: 0 };

  /**
   * Etiqueta cruda de un control, recortada a `labelRawChars`. La normalización (espacios y caracteres de control) la
   * hace después el módulo `public-audit-v2-captured-text`, para no duplicarla aquí.
   */
  function labelOf(element: Element): string {
    const ariaLabel = element.getAttribute("aria-label");
    if (ariaLabel !== null && ariaLabel.trim() !== "") return ariaLabel.slice(0, input.labelRawChars);
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let text = "";
    let current = walker.nextNode();
    while (current !== null && text.length < input.labelRawChars) {
      text += current.textContent ?? "";
      current = walker.nextNode();
    }
    return text.slice(0, input.labelRawChars);
  }

  function visitChildren(parent: ParentNode, depth: number): NoticeWalkNode[] {
    const out: NoticeWalkNode[] = [];
    for (const child of Array.from(parent.children)) {
      if (state.truncation !== null) break;
      out.push(...visit(child, depth));
    }
    return out;
  }

  function visit(element: Element, depth: number): NoticeWalkNode[] {
    if (state.truncation !== null) return [];
    if (performance.now() - started > input.budgetMs) {
      state.truncation = "time";
      return [];
    }
    state.domElementsVisited += 1;
    if (state.domElementsVisited > input.domElementsRemaining || depth > input.depth) {
      state.truncation = "dom";
      return [];
    }

    const tag = element.localName;
    const role = (element.getAttribute("role") ?? "").trim().toLowerCase();
    const id = element.id;
    const consentClasses = Array.from(element.classList).filter((name) => consentPattern.test(name));
    const idMatchesConsent = id !== "" && consentPattern.test(id);
    const idIsCatalogCmp = id !== "" && catalogDomIds.has(id.toLowerCase());
    const ariaModal = element.getAttribute("aria-modal") === "true";
    const isDialog = ariaModal || dialogRoles.has(role);
    const isGenericContainer = genericContainerTags.has(tag) && (idMatchesConsent || consentClasses.length > 0);
    const isControl = controlTags.has(tag) || controlRoles.has(role);
    const isRelevant = isDialog || isGenericContainer || isControl || idIsCatalogCmp;

    const shadow = element.shadowRoot;
    const shadowNodes = shadow === null ? [] : visitChildren(shadow, depth + 1);
    const children = visitChildren(element, depth + 1);
    if (state.truncation !== null) return [];

    if (!isRelevant && shadowNodes.length === 0) return children;

    if (state.treeNodesEmitted + 1 > input.treeNodesRemaining) {
      state.truncation = "tree";
      return [];
    }
    state.treeNodesEmitted += 1;

    const node: NoticeWalkNode = { tag };
    if (idMatchesConsent || idIsCatalogCmp) node.id = id;
    if (isDialog || isControl) {
      if (role !== "") node.role = role;
    }
    if (ariaModal) node.ariaModal = true;
    if (consentClasses.length > 0) node.classes = consentClasses;
    if (isControl) {
      node.labelText = labelOf(element);
      if (typeof element.checkVisibility === "function" && !element.checkVisibility({ visibilityProperty: true })) {
        node.notRendered = true;
      }
    }
    if (children.length > 0) node.children = children;
    if (shadow !== null) node.shadowRoot = shadowNodes;
    return [node];
  }

  const top = document.documentElement === null ? [] : visit(document.documentElement, 0);
  return {
    nodes: top,
    truncation: state.truncation,
    domElementsVisited: state.domElementsVisited,
    treeNodesEmitted: state.treeNodesEmitted,
  };
}
