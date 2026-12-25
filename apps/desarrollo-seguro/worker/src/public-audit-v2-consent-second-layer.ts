/**
 * Qué rechazo puede pulsarse en la segunda capa (decisión de la central, 2026-12-25). Un panel de preferencias puede ofrecer
 * «Rechazar» por finalidad, así que solo se pulsa una expresión global explícita (rechazar TODO/TODAS y traducciones) o un
 * identificador de rechazo total de un CMP conocido; un rechazo sin esa palabra, solo si no hay ningún control por finalidad.
 */
import type { Page } from "playwright";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import {
  isPublicAuditV2RejectControlCandidateNode,
  normalizePublicAuditV2ControlName,
} from "./public-audit-v2-consent-reject-locator.js";
import { PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS } from "./public-audit-v2-consent-reject-vocabulary.js";

type Nodes = PublicAuditConsentUiCaptureV1["nodes"];

/** «Todo/todas» en los idiomas del vocabulario de rechazo, sobre el nombre ya normalizado. */
const GLOBAL_WORDS = /(?<!\p{L})(todo|todos|todas|all|alle|tout|tous|toutes|tutto|tutti|tudo|tot|totes|tots|dena|guztiak)(?!\p{L})/u;
const GLOBAL_DOM_IDS: ReadonlySet<string> = new Set(PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS);

function isGlobalReject(node: Nodes[number]): boolean {
  return (node.domId !== undefined && node.domId !== null && GLOBAL_DOM_IDS.has(node.domId)) ||
    GLOBAL_WORDS.test(normalizePublicAuditV2ControlName(node.text));
}

/**
 * Casillas, interruptores o selectores en el documento (shadow DOM abierto incluido), se vean o no: los interruptores
 * suelen ocultar su casilla. Ante un fallo de lectura se da por hecho que los hay.
 */
export async function hasPerPurposeControls(page: Page): Promise<boolean> {
  try {
    return await page.evaluate(() => {
      const selector = "input[type=checkbox], input[type=radio], select, [role=switch], [role=checkbox], [role=radio], " +
        "[aria-checked], [aria-pressed], [class*=toggle i], [class*=switch i]";
      const pending: Array<Document | ShadowRoot> = [document];
      for (let root = pending.pop(); root !== undefined; root = pending.pop()) {
        if (root.querySelector(selector) !== null) return true;
        for (const element of Array.from(root.querySelectorAll("*"))) {
          if (element.shadowRoot !== null) pending.push(element.shadowRoot);
        }
      }
      return false;
    });
  } catch {
    return true;
  }
}

/**
 * Nodos para localizar en la segunda capa, con los mismos índices. Si hay un rechazo global, los demás rechazos dejan de ser
 * candidatos. `blocked`: solo hay rechazos sin «todo» y el panel tiene controles por finalidad, así que no se pulsa.
 */
export function restrictSecondLayerReject(nodes: Nodes, perPurpose: boolean): { nodes: Nodes; blocked: boolean } {
  const rejects = new Set(nodes.filter(isPublicAuditV2RejectControlCandidateNode));
  if (rejects.size === 0) return { nodes, blocked: false };
  if (![...rejects].some(isGlobalReject)) return { nodes, blocked: perPurpose };
  return {
    nodes: nodes.map((node) => (rejects.has(node) && !isGlobalReject(node) ? { ...node, text: "", domId: null } : node)),
    blocked: false,
  };
}
