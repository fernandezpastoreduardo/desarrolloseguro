/**
 * Detector puro de controles de consentimiento de una carga (NA2, NA2b y NA2c, spec `public-audit-v2-consent-not-applicable.md`,
 * secciones 9, 14 y 15; dictamen #13, sección 2; dictamen #14, sección 3). Trabaja sobre la lista de nodos ya capturada: no
 * abre navegador ni lee páginas. Su salida es la clase de cada control localizado con contexto (`ConsentControlClass`), en
 * orden DOM, sin nombres ni textos, más el recuento de controles de consentimiento sin contexto.
 *
 * Contexto obligatorio (dictamen #14, 14.1): todos los controles de consentimiento (aceptar, rechazar, configurar, guardar
 * preferencias, y también descartar e informar) exigen `consentContainer`. Sin contexto no se clasifican: un control de
 * rechazo sin contexto no cuenta como rechazo y se recuenta en `contextlessConsentControls`. Las dos excepciones son:
 * - `ambiguous` («OK», «De acuerdo») no exige contexto; solo se corrobora en la etapa (dictamen #13, 2.a).
 * - «Guardar» de un panel de preferencias ajeno a las cookies (`non_cookie`) no es control en ningún caso.
 *
 * Cada vocabulario tiene una regla de clasificación. Una regla devuelve `null` cuando el nodo no es un control (p. ej. un
 * «Cerrar» o un «Entendido» sin contexto, que no atribuyen el control a ningún mecanismo).
 */
import {
  createPublicAuditV2ControlMatcher,
  selectPublicAuditV2ConsentControlCandidates,
  type PublicAuditV2ConsentControlNode,
  type PublicAuditV2ControlMatcher,
} from "./public-audit-v2-consent-control-candidates.js";
import { normalizePublicAuditV2ConsentControlName } from "./public-audit-v2-consent-control-normalize.js";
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

/** Resultado de un análisis: clases de los controles con contexto y recuento de los controles sin contexto. */
export type PublicAuditV2ConsentControlAnalysis = {
  /** Una clase por control con contexto (o `ambiguous`), en orden DOM. */
  readonly classes: ReadonlyArray<ConsentControlClass>;
  /** Controles de consentimiento localizados sin contexto del llamador. No se clasifican; no pueden dar «no aplica». */
  readonly contextlessConsentControls: number;
};

/** Veredicto de una regla sobre un nodo: una clase, un control sin contexto, o `null` si el nodo no es control. */
const CONTEXTLESS = "contextless";
type RuleVerdict = ConsentControlClass | typeof CONTEXTLESS | null;

type ClassificationRule = {
  /** Coincidencia solo por nombre visible. Tiene precedencia sobre el identificador DOM (ver `analyzePublicAuditV2ConsentControls`). */
  readonly textMatcher: PublicAuditV2ControlMatcher;
  /** Coincidencia solo por identificador DOM exacto; solo decide los nodos cuyo nombre no pertenece a ningún vocabulario. */
  readonly domIdMatcher: PublicAuditV2ControlMatcher;
  readonly classify: (node: PublicAuditV2ConsentControlNode) => RuleVerdict;
};

const RULES: ReadonlyArray<ClassificationRule> = Object.freeze([
  withContext(PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES, [], "accept", CONTEXTLESS),
  withContext(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES, PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS, "reject", CONTEXTLESS),
  withContext(PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES, [], "configure", CONTEXTLESS),
  rule(PUBLIC_AUDIT_V2_SAVE_PREFERENCES_CONTROL_NAMES, [], classifySavePreferences),
  rule(PUBLIC_AUDIT_V2_AMBIGUOUS_CONTROL_NAMES, [], () => "ambiguous"),
  withContext(PUBLIC_AUDIT_V2_INFORMATIONAL_CONTROL_NAMES, [], "informational", null),
  withContext(PUBLIC_AUDIT_V2_DISMISS_CONTROL_NAMES, [], "dismiss", null),
]);

/**
 * Analiza los controles de una carga. Clases de los que tienen contexto y recuento de los que no lo tienen.
 *
 * Un nodo es un solo control y recibe un solo veredicto, aunque coincida con varios vocabularios (p. ej. el texto «Aceptar»
 * dentro de un botón con identificador DOM de rechazo). Precedencia: el texto visible prevalece sobre el identificador DOM.
 * Primero se evalúan todos los nombres visibles; un identificador DOM solo decide los nodos cuyo nombre no está en ningún
 * vocabulario, aunque ese nombre no dé clase (p. ej. «Entendido» con identificador de rechazo sigue siendo informational).
 * Los vocabularios de nombres son disjuntos (cubierto por las pruebas).
 */
export function analyzePublicAuditV2ConsentControls(
  nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>,
  viewport: PublicAuditV2Viewport | null = null,
): PublicAuditV2ConsentControlAnalysis {
  const verdictByNode = new Map<number, RuleVerdict | null>();
  collectVerdicts(nodes, viewport, verdictByNode, (rule) => rule.textMatcher);
  collectVerdicts(nodes, viewport, verdictByNode, (rule) => rule.domIdMatcher);

  const found: Array<{ nodeIndex: number; kind: ConsentControlClass }> = [];
  let contextless = 0;
  for (const [nodeIndex, verdict] of verdictByNode) {
    if (verdict === null) continue;
    if (verdict === CONTEXTLESS) {
      contextless += 1;
      continue;
    }
    found.push({ nodeIndex, kind: verdict });
  }
  found.sort((left, right) => left.nodeIndex - right.nodeIndex);
  return Object.freeze({
    classes: Object.freeze(found.map(({ kind }) => kind)),
    contextlessConsentControls: contextless,
  });
}

/**
 * Registra el veredicto de cada nodo candidato por la coincidencia indicada. Un nodo ya decidido (por el texto, en la pasada
 * previa) no se vuelve a evaluar, incluso si su veredicto fue `null` (no es control).
 */
function collectVerdicts(
  nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>,
  viewport: PublicAuditV2Viewport | null,
  verdictByNode: Map<number, RuleVerdict | null>,
  matcherOf: (rule: ClassificationRule) => PublicAuditV2ControlMatcher,
): void {
  for (const rule of RULES) {
    for (const candidate of selectPublicAuditV2ConsentControlCandidates(nodes, matcherOf(rule), viewport)) {
      if (verdictByNode.has(candidate.nodeIndex)) continue;
      verdictByNode.set(candidate.nodeIndex, rule.classify(nodes[candidate.nodeIndex]));
    }
  }
}

/** Clases de los controles con contexto, en orden DOM. Atajo de `analyzePublicAuditV2ConsentControls`. */
export function detectPublicAuditV2ConsentControls(
  nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>,
  viewport: PublicAuditV2Viewport | null = null,
): ReadonlyArray<ConsentControlClass> {
  return analyzePublicAuditV2ConsentControls(nodes, viewport).classes;
}

/**
 * Dictamen #13, 2.c: el estado de categorías decide la clase. Las categorías activadas por defecto o desconocidas dan
 * `ambiguous` (indeterminado si es el único candidato); las preferencias ajenas a las cookies no son control.
 */
function classifySavePreferences(node: PublicAuditV2ConsentControlNode): RuleVerdict {
  if (node.saveCategoryState === "non_cookie") return null;
  if (node.consentContainer !== true) return CONTEXTLESS;
  switch (node.saveCategoryState) {
    case "all_off":
    case "some_on":
    case "all_on":
      return "save_preferences";
    case "defaults_on_or_unknown":
    case null:
    case undefined:
      return "ambiguous";
  }
}

/** Regla de un vocabulario que exige contexto: con contexto da `kind`; sin contexto, `withoutContext`. */
function withContext(
  names: ReadonlyArray<string>,
  domIds: ReadonlyArray<string>,
  kind: ConsentControlClass,
  withoutContext: typeof CONTEXTLESS | null,
): ClassificationRule {
  return rule(names, domIds, (node) => (node.consentContainer === true ? kind : withoutContext));
}

function rule(
  names: ReadonlyArray<string>,
  domIds: ReadonlyArray<string>,
  classify: ClassificationRule["classify"],
): ClassificationRule {
  return Object.freeze({
    textMatcher: createPublicAuditV2ControlMatcher(names, [], normalizePublicAuditV2ConsentControlName),
    domIdMatcher: createPublicAuditV2ControlMatcher([], domIds, normalizePublicAuditV2ConsentControlName),
    classify,
  });
}
