/**
 * Catálogo único de señales de un aviso de cookies visible, compartido por la etapa de consentimiento y por la sonda de
 * aviso visible. Un aviso casero (p. ej. hecho con DIV y sin rechazo) nunca se reconoce por una sola señal: hacen falta
 * las tres a la vez.
 * 1. Posición fija, pegada o superpuesta.
 * 2. Texto propio (fuera de enlaces y botones) que habla de cookies o de privacidad, y sin campos que rellenar.
 * 3. Al menos un botón. Si el texto solo habla de privacidad, el botón ha de ser de aceptar, rechazar o configurar.
 * Los boletines y los chats piden texto y las ventanas de edad no usan ese vocabulario.
 */
import {
  PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_AMBIGUOUS_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES,
} from "./public-audit-v2-consent-control-vocabulary.js";
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";
import { PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES } from "./public-audit-v2-consent-reject-vocabulary.js";

/** Texto visible que habla de cookies o de consentimiento («galetes» en catalán; gallego y euskera usan «cookie»). */
export const NOTICE_CONSENT_TEXT_PATTERN = /cookie|galet|consentimiento|consent|rgpd|gdpr/iu;

export const NOTICE_PRIVACY_TEXT_PATTERN =
  /privacidad|privacitat|privacidade|privacy|pribatutasun|confidentialit|datenschutz|riservatezza/iu;

const names = (list: readonly string[]): string[] => list.map(normalizePublicAuditV2ControlName);
/** Botones que ofrecen una elección: los únicos que valen cuando el texto solo habla de privacidad. */
export const NOTICE_CHOICE_LABELS = names([
  ...PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES,
  ...PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
  ...PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES,
]);
/** Textos con los que un DIV sin rol cuenta como botón. */
export const NOTICE_BUTTON_LABELS = [...NOTICE_CHOICE_LABELS, ...names([
  ...PUBLIC_AUDIT_V2_AMBIGUOUS_CONTROL_NAMES,
  ...PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES,
  ...PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES,
])];

export type FloatingNoticeInput = {
  cookie: string;
  privacy: string;
  choice: string[];
  button: string[];
  /** El documento es un marco que flota sobre la página: su contenido cuenta como superpuesto. */
  framed: boolean;
};

export function floatingNoticeInput(framed: boolean): FloatingNoticeInput {
  return {
    cookie: NOTICE_CONSENT_TEXT_PATTERN.source, privacy: NOTICE_PRIVACY_TEXT_PATTERN.source,
    choice: NOTICE_CHOICE_LABELS, button: NOTICE_BUTTON_LABELS, framed,
  };
}

/**
 * Elementos que reúnen las tres señales. Se ejecuta en la página (o se incrusta en un script de inicio): ha de ser
 * autocontenida y de solo lectura.
 */
export function findFloatingNotices(input: FloatingNoticeInput): Element[] {
  const cookie = new RegExp(input.cookie, "iu");
  const privacy = new RegExp(input.privacy, "iu");
  const choice = new Set(input.choice);
  const button = new Set(input.button);
  const clean = (text: string): string => text.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase()
    .replace(/\s+/gu, " ").trim().replace(/[\p{P}\s]+$/u, "");
  const FIELDS = "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=hidden]), textarea";
  const BUTTONS = "button, [role=button], input[type=button], input[type=submit], a[href]";

  const elements: Element[] = [];
  const collect = (root: Document | ShadowRoot): void => {
    for (const element of Array.from(root.querySelectorAll("*"))) {
      if (elements.length >= 20_000) return;
      elements.push(element);
      if (element.shadowRoot !== null) collect(element.shadowRoot);
    }
  };
  collect(document);

  const floats = (element: Element): boolean => {
    const style = getComputedStyle(element);
    return style.position === "fixed" || style.position === "sticky" ||
      (style.position === "absolute" && Number(style.zIndex) >= 100) ||
      element.getAttribute("aria-modal") === "true";
  };
  const shown = (element: Element): boolean => {
    const box = element.getBoundingClientRect();
    return element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && box.width >= 24 &&
      box.height >= 24 && box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth;
  };
  /** Texto fuera de enlaces y botones, acotado: un envoltorio con media página no es un aviso. */
  const ownText = (element: Element): string => {
    let text = "";
    const walk = (node: Node): void => {
      if (text.length > 4_000) return;
      if (node instanceof Element && (node.matches(BUTTONS) || node.matches("script, style, noscript"))) return;
      if (node.nodeType === Node.TEXT_NODE) text += ` ${node.textContent ?? ""}`;
      for (const child of Array.from(node.childNodes)) walk(child);
      if (node instanceof Element && node.shadowRoot !== null) walk(node.shadowRoot);
    };
    walk(element);
    return text;
  };
  const hasButton = (element: Element, accepted: ReadonlySet<string> | null): boolean => {
    const inside: Element[] = [];
    const walk = (root: Element | ShadowRoot): void => {
      for (const child of Array.from(root.querySelectorAll("*"))) {
        inside.push(child);
        if (child.shadowRoot !== null) walk(child.shadowRoot);
      }
    };
    walk(element);
    if (element.shadowRoot !== null) walk(element.shadowRoot);
    return inside.some((child) => {
      const label = clean((child as HTMLElement).innerText || (child as HTMLInputElement).value ||
        child.getAttribute("aria-label") || "");
      const semantic = child.matches(BUTTONS);
      const roleless = !semantic && child.children.length === 0 && button.has(label);
      if ((!semantic && !roleless) || !shown(child)) return false;
      return accepted === null || accepted.has(label);
    });
  };

  return elements.filter((element) => {
    if (element === document.documentElement || element === document.head) return false;
    // En un marco flotante, el documento entero va superpuesto; su `body` mide cero si todo dentro es fijo.
    const wholeFrame = input.framed && element === document.body;
    if (!(wholeFrame || (floats(element) && shown(element))) || element.querySelector(FIELDS) !== null) return false;
    const text = ownText(element);
    if (text.length > 4_000) return false;
    if (cookie.test(text)) return hasButton(element, null);
    return privacy.test(text) && hasButton(element, choice);
  });
}
