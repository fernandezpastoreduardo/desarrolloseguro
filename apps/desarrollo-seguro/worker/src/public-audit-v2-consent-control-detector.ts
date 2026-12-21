/**
 * Detector puro de controles de consentimiento de una carga (NA2, spec `public-audit-v2-consent-not-applicable.md`, sección
 * 9). Trabaja sobre la lista de nodos ya capturada: no abre navegador ni lee páginas. Su salida es el tipo que consume
 * `decideConsentStage` (`ConsentControlKind`), en orden DOM, sin nombres ni textos.
 *
 * Solo cuentan aceptar, rechazar y configurar. Un botón que solo cierra un aviso informativo no cuenta (U4).
 */
import {
  createPublicAuditV2ControlMatcher,
  selectPublicAuditV2ConsentControlCandidates,
  type PublicAuditV2ConsentControlNode,
  type PublicAuditV2ControlMatcher,
} from "./public-audit-v2-consent-control-candidates.js";
import {
  PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES,
  PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES,
} from "./public-audit-v2-consent-control-vocabulary.js";
import type { PublicAuditV2Viewport } from "./public-audit-v2-consent-reject-visibility.js";
import {
  PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
  PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES,
} from "./public-audit-v2-consent-reject-vocabulary.js";
import type { ConsentControlKind } from "./public-audit-v2-consent-stage-types.js";

const MATCHERS: ReadonlyArray<{ readonly kind: ConsentControlKind; readonly matcher: PublicAuditV2ControlMatcher }> =
  Object.freeze([
    { kind: "accept", matcher: createPublicAuditV2ControlMatcher(PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES, []) },
    {
      kind: "reject",
      matcher: createPublicAuditV2ControlMatcher(PUBLIC_AUDIT_V2_REJECT_CONTROL_NAMES, PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS),
    },
    { kind: "configure", matcher: createPublicAuditV2ControlMatcher(PUBLIC_AUDIT_V2_CONFIGURE_CONTROL_NAMES, []) },
  ]);

/**
 * Devuelve un `ConsentControlKind` por cada control de consentimiento localizado, en orden DOM. Lista vacía si no hay
 * ninguno. Un nodo solo puede tener un tipo porque los vocabularios son disjuntos (cubierto por las pruebas).
 */
export function detectPublicAuditV2ConsentControls(
  nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>,
  viewport: PublicAuditV2Viewport | null = null,
): ReadonlyArray<ConsentControlKind> {
  const found: Array<{ nodeIndex: number; kind: ConsentControlKind }> = [];
  for (const { kind, matcher } of MATCHERS) {
    for (const candidate of selectPublicAuditV2ConsentControlCandidates(nodes, matcher, viewport)) {
      found.push({ nodeIndex: candidate.nodeIndex, kind });
    }
  }
  found.sort((left, right) => left.nodeIndex - right.nodeIndex);
  return Object.freeze(found.map(({ kind }) => kind));
}
