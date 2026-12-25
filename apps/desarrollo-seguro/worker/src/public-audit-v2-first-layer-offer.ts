/**
 * Lectura pura de lo que ofrece el primer paso de un aviso de consentimiento (spec
 * `public-audit-v2-consent-first-layer-offer.md`): botones reconocidos con su texto literal, en orden DOM, y el número de
 * socios que el propio aviso declara. Solo lee; no pulsa nada ni califica. Trabaja sobre nodos ya capturados con contexto
 * de consentimiento (dictamen #14, 14.1): sin contexto no se reconoce ningún botón.
 */
import type { PublicAuditV2ConsentControlNode } from "./public-audit-v2-consent-control-candidates.js";
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import { isPublicAuditV2PayControlNode } from "./public-audit-v2-consent-pay-vocabulary.js";
import { isPublicAuditV2ConsentControlVisible, type PublicAuditV2Viewport } from "./public-audit-v2-consent-reject-visibility.js";

export type PublicAuditV2FirstLayerOption = "accept" | "reject" | "configure" | "pay";
export type PublicAuditV2FirstLayerButton = { option: PublicAuditV2FirstLayerOption; label: string };
export type PublicAuditV2FirstLayerOffer = {
  /** Botones reconocidos, en orden DOM, sin repetir opción. */
  readonly buttons: ReadonlyArray<PublicAuditV2FirstLayerButton>;
  /** Número de socios declarado por el aviso, o `null` si no se vio. */
  readonly declaredPartners: number | null;
};

const LABEL_MAX = 60;
const OPTION_ORDER: ReadonlyArray<PublicAuditV2FirstLayerOption> = ["accept", "reject", "configure", "pay"];
const PARTNERS = /^(?:ver nuestros |view our |ver los |see our )?(\d{1,5}) (?:socios|partners|proveedores|vendors|colaboradores)$/u;

export function readPublicAuditV2FirstLayerOffer(
  nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>,
  viewport: PublicAuditV2Viewport | null = null,
): PublicAuditV2FirstLayerOffer {
  const buttons: PublicAuditV2FirstLayerButton[] = [];
  let declaredPartners: number | null = null;
  for (const node of nodes) {
    if (node.consentContainer !== true) continue;
    if (node.measure !== undefined && !isPublicAuditV2ConsentControlVisible(node.measure, viewport)) continue;
    const label = cleanLabel(node.text);
    if (label === null) continue;
    const partners = readPartners(label);
    if (partners !== null) {
      declaredPartners ??= partners;
      continue;
    }
    const option = optionOf(node);
    if (option !== null && !buttons.some((button) => button.option === option)) buttons.push({ option, label });
  }
  return Object.freeze({ buttons: Object.freeze(buttons), declaredPartners });
}

/** Opciones en el orden fijo del contrato publicado (aceptar, rechazar, configurar, pagar). */
export function firstLayerOptions(offer: PublicAuditV2FirstLayerOffer): PublicAuditV2FirstLayerOption[] {
  return OPTION_ORDER.filter((option) => offer.buttons.some((button) => button.option === option));
}

function optionOf(node: PublicAuditV2ConsentControlNode): PublicAuditV2FirstLayerOption | null {
  if (isPublicAuditV2PayControlNode(node)) return "pay";
  const [kind] = analyzePublicAuditV2ConsentControls([{ ...node, measure: undefined }]).classes;
  return kind === "accept" || kind === "reject" || kind === "configure" ? kind : null;
}

function cleanLabel(text: string): string | null {
  // El nombre accesible de Didomi es «Etiqueta: descripción»; el botón muestra solo la etiqueta.
  const collapsed = text.replace(/\s+/gu, " ").trim();
  const separator = collapsed.indexOf(": ");
  const label = separator > 0 ? collapsed.slice(0, separator) : collapsed;
  // eslint-disable-next-line no-control-regex
  if (label === "" || label.length > LABEL_MAX || /[\u0000-\u001f\u007f<>]/u.test(label)) return null;
  return label;
}

/** `true` si el texto es la declaración de socios del aviso («Ver nuestros 889 socios»). */
export function isPublicAuditV2PartnersLabel(text: string): boolean {
  return readPartners(text.replace(/\s+/gu, " ").trim()) !== null;
}

function readPartners(label: string): number | null {
  const match = PARTNERS.exec(label.toLowerCase());
  if (match === null) return null;
  const value = Number(match[1]);
  return value >= 1 ? value : null;
}

/**
 * Consolida las dos cargas iniciales: solo valen los botones que ambas leyeron con la misma opción (se conserva el texto
 * de la primera carga) y el número de socios solo si coincide. Una discrepancia no inventa ni promedia nada.
 */
export function consolidatePublicAuditV2FirstLayerOffers(
  first: PublicAuditV2FirstLayerOffer,
  second: PublicAuditV2FirstLayerOffer,
): PublicAuditV2FirstLayerOffer {
  const buttons = first.buttons.filter((button) => second.buttons.some(({ option }) => option === button.option));
  const declaredPartners = first.declaredPartners === second.declaredPartners ? first.declaredPartners : null;
  return Object.freeze({ buttons: Object.freeze(buttons), declaredPartners });
}
