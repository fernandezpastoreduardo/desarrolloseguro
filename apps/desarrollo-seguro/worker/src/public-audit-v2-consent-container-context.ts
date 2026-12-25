/**
 * Derivación de `consentContainer` en la captura de la etapa de consentimiento (criterio Q13 de
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`, sección 9).
 *
 * Un control tiene contexto si alguno de sus ancestros en el documento principal:
 *   a) es un contenedor de CMP del catálogo (`CMP_SIGNATURE_CATALOG`, sección `containers`), por identificador DOM; o
 *   b) es un diálogo (`role` `dialog` o `alertdialog`), o una etiqueta de `NOTICE_GENERIC_CONTAINER_TAGS` con
 *      `NOTICE_CONSENT_ATTRIBUTE_PATTERN` en su identificador o clases, cuyo texto contiene «cookie(s)».
 *
 * El texto se evalúa sobre sus primeros 64 caracteres, el mismo límite de las etiquetas del snapshot: si la palabra
 * aparece más allá, no cuenta (contexto incompleto, sin inferencia). Sin identificador DOM único en el documento
 * principal (shadow DOM, iframes, controles sin identificador) el resultado es `null` y el control queda sin contexto.
 *
 * Nada de lo leído sale del ejecutor: solo se devuelve el booleano por control.
 */
import type { Page } from "playwright";
import { CMP_SIGNATURE_CATALOG } from "./public-audit-v2-cmp-signature-catalog.js";
import { NOTICE_CONSENT_ATTRIBUTE_PATTERN, NOTICE_GENERIC_CONTAINER_TAGS } from "./public-audit-v2-notice-vocabulary.js";

/** Mismo límite que las etiquetas del snapshot (`MAX_NOTICE_LABEL_CHARS`). */
export const CONSENT_CONTEXT_TEXT_CHARS = 64;

/** Profundidad máxima de ancestros leídos por control. */
export const CONSENT_CONTEXT_MAX_DEPTH = 40;

/** Ancestro leído de la página. Sin valores ni URL; el texto ya va acotado. */
export type ConsentAncestorDescriptor = {
  tag: string;
  id: string;
  role: string | null;
  classes: string;
  text: string;
};

const COOKIE_VOCABULARY = /cookies?/iu;
const DIALOG_ROLES: ReadonlySet<string> = new Set(["dialog", "alertdialog"]);

/** Identificadores DOM de los contenedores de CMP del catálogo, en minúsculas. */
export function listConsentContainerDomIds(): ReadonlySet<string> {
  return new Set(CMP_SIGNATURE_CATALOG.flatMap((entry) => entry.containers.map((container) => container.domId.toLowerCase())));
}

/** Decide el contexto a partir de los ancestros de un control (de dentro hacia fuera). Función pura. */
export function hasConsentContainerContext(
  ancestors: readonly ConsentAncestorDescriptor[],
  containerDomIds: ReadonlySet<string>,
): boolean {
  return ancestors.some((ancestor) => isCatalogContainer(ancestor, containerDomIds) || isCookieDialog(ancestor));
}

function isCatalogContainer(ancestor: ConsentAncestorDescriptor, containerDomIds: ReadonlySet<string>): boolean {
  return ancestor.id !== "" && containerDomIds.has(ancestor.id.toLowerCase());
}

function isCookieDialog(ancestor: ConsentAncestorDescriptor): boolean {
  const dialogByRole = ancestor.role !== null && DIALOG_ROLES.has(ancestor.role);
  const genericWithConsentAttribute = NOTICE_GENERIC_CONTAINER_TAGS.has(ancestor.tag) &&
    NOTICE_CONSENT_ATTRIBUTE_PATTERN.test(`${ancestor.id} ${ancestor.classes}`);
  if (!dialogByRole && !genericWithConsentAttribute) return false;
  return COOKIE_VOCABULARY.test(ancestor.text.slice(0, CONSENT_CONTEXT_TEXT_CHARS));
}

/**
 * Ancestros de cada identificador DOM pedido, leídos en la página. `null` si el identificador no aparece exactamente una
 * vez en el documento principal. Lectura pura del DOM: no modifica nada.
 */
export async function readConsentAncestorsByDomId(
  page: Page,
  domIds: readonly string[],
): Promise<Record<string, ConsentAncestorDescriptor[] | null>> {
  return page.evaluate(
    ({ ids, textChars, maxDepth }) => {
      const byId = new Map<string, Element[]>();
      for (const element of Array.from(document.querySelectorAll("[id]"))) {
        const list = byId.get(element.id) ?? [];
        list.push(element);
        byId.set(element.id, list);
      }
      const result: Record<string, { tag: string; id: string; role: string | null; classes: string; text: string }[] | null> = {};
      for (const domId of ids) {
        const matches = byId.get(domId) ?? [];
        if (matches.length !== 1) {
          result[domId] = null;
          continue;
        }
        const ancestors: { tag: string; id: string; role: string | null; classes: string; text: string }[] = [];
        let depth = 0;
        for (let element = matches[0].parentElement; element !== null && depth < maxDepth; element = element.parentElement) {
          const className = typeof element.className === "string" ? element.className : "";
          ancestors.push({
            tag: element.tagName.toLowerCase(),
            id: element.id,
            role: element.getAttribute("role"),
            classes: className,
            text: (element.textContent ?? "").replace(/\s+/gu, " ").trim().slice(0, textChars),
          });
          depth += 1;
        }
        result[domId] = ancestors;
      }
      return result;
    },
    { ids: [...domIds], textChars: CONSENT_CONTEXT_TEXT_CHARS, maxDepth: CONSENT_CONTEXT_MAX_DEPTH },
  );
}
