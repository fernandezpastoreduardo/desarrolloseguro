import type { PublicAuditV2LiRawControl } from "./public-audit-v2-li-options-types.js";

/**
 * Colector de solo lectura que se serializa y ejecuta dentro de cada frame. Por eso es una única función autocontenida:
 * no puede usar imports ni constantes del módulo. Solo lee atributos, estados y texto; no pulsa ni modifica nada.
 *
 * Solo devuelve controles visibles (caja no vacía y sin `display: none` ni `visibility: hidden`). El texto de la fila se
 * limita a 400 caracteres y el número de controles a 200 (mismo límite que el lector). Ninguno de esos textos se persiste.
 */
export function collectPublicAuditV2LiPanelControls(): PublicAuditV2LiRawControl[] {
  const SELECTOR = 'input[type="checkbox"], [role="switch"]';
  const MAX_CONTROLS = 200;
  const MAX_CONTEXT_CHARACTERS = 400;

  const squash = (value: string | null | undefined): string => (value ?? "").replace(/\s+/gu, " ").trim();

  const labelOf = (element: Element, rowText: string): string => {
    const ariaLabel = squash(element.getAttribute("aria-label"));
    if (ariaLabel.length > 0) return ariaLabel;
    if (element.id) {
      const explicit = document.querySelector(`label[for="${CSS.escape(element.id)}"]`);
      const explicitText = squash(explicit?.textContent);
      if (explicitText.length > 0) return explicitText;
    }
    const wrapping = squash(element.closest("label")?.textContent);
    return wrapping.length > 0 ? wrapping : rowText;
  };

  // Sube desde el control mientras el ancestro no contenga otro control: ese ancestro es la fila o grupo del control.
  const rowOf = (element: Element): Element => {
    let node: Element = element;
    for (let depth = 0; depth < 6; depth += 1) {
      const parent = node.parentElement;
      if (parent === null || parent.querySelectorAll(SELECTOR).length > 1) break;
      node = parent;
    }
    return node;
  };

  const checkedOf = (element: Element): boolean | null => {
    if (element instanceof HTMLInputElement) {
      return element.indeterminate ? null : element.checked;
    }
    const ariaChecked = element.getAttribute("aria-checked");
    if (ariaChecked === "true") return true;
    if (ariaChecked === "false") return false;
    return null;
  };

  const isVisible = (element: Element): boolean => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
  };

  const controls: PublicAuditV2LiRawControl[] = [];
  for (const element of Array.from(document.querySelectorAll(SELECTOR))) {
    if (controls.length >= MAX_CONTROLS) break;
    if (!isVisible(element)) continue;
    const row = rowOf(element);
    const rowText = squash(row.textContent).slice(0, MAX_CONTEXT_CHARACTERS);
    controls.push({ label: labelOf(element, rowText), context: rowText, checked: checkedOf(element) });
  }
  return controls;
}
