/**
 * Detector puro de controles de consentimiento de una carga (NA2 y NA2b, spec `public-audit-v2-consent-not-applicable.md`,
 * secciones 9 y 13; dictamen #13, sección 2). Trabaja sobre la lista de nodos ya capturada: no abre navegador ni lee páginas.
 * Su salida es la clase de cada control localizado (`ConsentControlClass`), en orden DOM, sin nombres ni textos.
 *
 * Cada vocabulario tiene una regla de clasificación. Una regla devuelve `null` cuando el nodo no es un control de la clase
 * (p. ej. «Ajustes» de un reproductor, sin contexto de consentimiento, o un panel de preferencias ajeno a las cookies).
 */
import {
  createPublicAuditV2ControlMatcher,
  selectPublicAuditV2ConsentControlCandidates,
  type PublicAuditV2ConsentControlNode,
  type PublicAuditV2ControlMatcher,
} from "./public-audit-v2-consent-control-candidates.js";
import {
  PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_AMBIGUOUS_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES,
} from "./public-audit-v2-consent-control-vocabulary.js";
import type { PublicAuditV2Viewport } from "./public-audit-v2-consent-reject-visibility.js";
import {
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
} from "./public-audit-v2-consent-reject-vocabulary.js";
import type { ConsentControlClass } from "./public-audit-v2-consent-stage-types.js";

type ClassificationRule = {
  readonly matcher: PublicAuditV2ControlMatcher;
  readonly classify: (node: PublicAuditV2ConsentControlNode) => ConsentControlClass | null;
};

const RULES: ReadonlyArray<ClassificationRule> = Object.freeze([
  rule(PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES, [], (node) => (node.consentContainer === true ? "accept" : null)),
  rule(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES, PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS, () => "reject"),
  rule(PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES, [], (node) => (node.consentContainer === true ? "configure" : null)),
  rule(PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES, [], classifySavePreferences),
  rule(PUBLIC_AUDIT_V2_AMBIGUOUS_CONTROL_NAMES, [], () => "ambiguous"),
  rule(PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES, [], () => "informational"),
  rule(PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES, [], () => "dismiss"),
]);

/**
 * Devuelve una clase por cada control localizado, en orden DOM. Lista vacía si no hay ninguno. Los vocabularios son
 * disjuntos, así que un nodo solo recibe una clase (cubierto por las pruebas).
 */
export function detectPublicAuditV2ConsentControls(
  nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>,
  viewport: PublicAuditV2Viewport | null = null,
): ReadonlyArray<ConsentControlClass> {
  const found: Array<{ nodeIndex: number; kind: ConsentControlClass }> = [];
  for (const { matcher, classify } of RULES) {
    for (const candidate of selectPublicAuditV2ConsentControlCandidates(nodes, matcher, viewport)) {
      const kind = classify(nodes[candidate.nodeIndex]);
      if (kind !== null) found.push({ nodeIndex: candidate.nodeIndex, kind });
    }
  }
  found.sort((left, right) => left.nodeIndex - right.nodeIndex);
  return Object.freeze(found.map(({ kind }) => kind));
}

/**
 * Dictamen #13, 2.c: el estado de categorías decide la clase. Las categorías activadas por defecto o desconocidas dan
 * `ambiguous` (indeterminado si es el único candidato); las preferencias ajenas a las cookies no son control.
 */
function classifySavePreferences(node: PublicAuditV2ConsentControlNode): ConsentControlClass | null {
  switch (node.saveCategoryState) {
    case "all_off":
    case "some_on":
    case "all_on":
      return "save_preferences";
    case "non_cookie":
      return null;
    case "defaults_on_or_unknown":
    case null:
    case undefined:
      return "ambiguous";
  }
}

function rule(
  names: ReadonlyArray<string>,
  domIds: ReadonlyArray<string>,
  classify: ClassificationRule["classify"],
): ClassificationRule {
  return Object.freeze({ matcher: createPublicAuditV2ControlMatcher(names, domIds), classify });
}
