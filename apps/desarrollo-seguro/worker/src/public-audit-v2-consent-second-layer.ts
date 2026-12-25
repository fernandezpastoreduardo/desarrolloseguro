/**
 * Qué rechazo puede pulsarse en la segunda capa (decisión de la central, 2026-12-25). Un panel de preferencias puede ofrecer
 * «Rechazar» por finalidad, así que solo se pulsa una expresión global explícita (rechazar TODO/TODAS y traducciones, «Solo
 * necesarias», «Continuar sin aceptar» y sus traducciones) o un identificador de rechazo total de un CMP conocido; otro
 * rechazo, solo si no hay ningún control por finalidad. «Guardar» y «Confirmar mi selección» no son rechazos.
 */
import { rejectDomIdAllowsText } from "./public-audit-v2-consent-reject-visible-text.js";
import type { Page } from "playwright";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import {
  isPublicAuditV2RejectControlCandidateNode,
  normalizePublicAuditV2ControlName,
} from "./public-audit-v2-consent-reject-locator.js";
import {
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
} from "./public-audit-v2-consent-reject-vocabulary.js";
import { ONLY_NECESSARY_NAMES } from "./public-audit-v2-consent-only-necessary.js";

type Nodes = PublicAuditConsentUiCaptureV1["nodes"];

/** «Todo/todas» en los idiomas del vocabulario de rechazo, sobre el nombre ya normalizado. */
const GLOBAL_WORDS = /(?<!\p{L})(todo|todos|todas|all|alle|tout|tous|toutes|tutto|tutti|tudo|tot|totes|tots|dena|guztiak)(?!\p{L})/u;
/** Expresiones de «solo lo necesario» o «sin aceptar» y sus traducciones: coincidencia exacta del nombre completo. */
const GLOBAL_EXACT: ReadonlySet<string> = new Set([
  "Solo necesarias", "Continuar sin aceptar",
  "Només necessàries", "Continuar sense acceptar", "Continua sense acceptar",
  "Só necesarias", "Continuar sen aceptar",
  "Beharrezkoak soilik", "Beharrezkoak bakarrik", "Soilik beharrezkoak", "Onartu gabe jarraitu", "Jarraitu onartu gabe",
  "Necessary only", "Only necessary", "Continue without accepting",
  "Uniquement nécessaires", "Continuer sans accepter",
  "Nur notwendige",
  "Solo necessari", "Continua senza accettare",
  "Apenas necessários", "Só necessários", "Continuar sem aceitar",
  "Nur notwendige Cookies", "Nur erforderliche Cookies",
  "Solo cookie necessari",
  "Apenas os necessários",
  ...ONLY_NECESSARY_NAMES,
].map(normalizePublicAuditV2ControlName));
const GLOBAL_DOM_IDS: ReadonlySet<string> = new Set(PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS);

function isGlobalReject(node: Nodes[number]): boolean {
  const name = normalizePublicAuditV2ControlName(node.text);
  return (node.domId !== undefined && node.domId !== null && GLOBAL_DOM_IDS.has(node.domId) && rejectDomIdAllowsText(node.text)) ||
    GLOBAL_WORDS.test(name) || GLOBAL_EXACT.has(name);
}

const REJECT_NAMES: ReadonlySet<string> = new Set(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES.map(normalizePublicAuditV2ControlName));
const ONLY_NECESSARY: ReadonlySet<string> = new Set(ONLY_NECESSARY_NAMES.map(normalizePublicAuditV2ControlName));
/** El localizador solo conoce su vocabulario: una combinación generada se le presenta con este nombre. */
const CANONICAL_ONLY_NECESSARY = "Solo necesarias";

/** Botón o enlace cuyo nombre es una combinación generada de «solo lo necesario». */
function isOnlyNecessary(node: Nodes[number]): boolean {
  return (node.role === "button" || node.role === "link") && ONLY_NECESSARY.has(normalizePublicAuditV2ControlName(node.text));
}

/** Candidato a rechazo en la segunda capa: el del localizador o una combinación generada. */
export function isSecondLayerRejectCandidate(node: Nodes[number]): boolean {
  return isPublicAuditV2RejectControlCandidateNode(node) || isOnlyNecessary(node);
}

/**
 * Qué expresión cerrada identificó el control pulsado, para el diagnóstico: el nombre del vocabulario o, si no está en él,
 * el identificador conocido del CMP. Nunca texto libre de la página.
 */
export function rejectExpressionOf(node: Nodes[number]): string | null {
  const name = normalizePublicAuditV2ControlName(node.text);
  if (REJECT_NAMES.has(name) || ONLY_NECESSARY.has(name)) return name;
  return node.domId !== undefined && node.domId !== null && GLOBAL_DOM_IDS.has(node.domId) ? node.domId : null;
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
  const rejects = new Set(nodes.filter(isSecondLayerRejectCandidate));
  if (rejects.size === 0) return { nodes, blocked: false };
  const anyGlobal = [...rejects].some(isGlobalReject);
  if (!anyGlobal && perPurpose) return { nodes, blocked: true };
  return {
    nodes: nodes.map((node) => {
      if (!rejects.has(node)) return node;
      if (anyGlobal && !isGlobalReject(node)) return { ...node, text: "", domId: null };
      return isPublicAuditV2RejectControlCandidateNode(node) ? node : { ...node, text: CANONICAL_ONLY_NECESSARY };
    }),
    blocked: false,
  };
}
