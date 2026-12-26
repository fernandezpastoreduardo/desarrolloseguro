/**
 * Selección común de controles de consentimiento (NA2): candidato = rol permitido, nombre normalizado de una lista cerrada
 * o identificador DOM exacto de una lista cerrada, y visible según la medición del navegador cuando la hay. Lo comparten el
 * localizador de rechazo y el detector de controles de aceptar, rechazar o configurar. Función pura: no lee páginas ni
 * devuelve textos de la página.
 */
import type { PublicAuditConsentUiNodeV1 } from "./public-audit-consent-ui-capture-v1.js";
import { rejectDomIdAllowsText } from "./public-audit-v2-consent-reject-visible-text.js";
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";
import type { PublicAuditV2SaveCategoryState } from "./public-audit-v2-consent-control-vocabulary.js";
import {
  isPublicAuditV2ConsentControlVisible,
  type PublicAuditV2RejectControlMeasure,
  type PublicAuditV2Viewport,
} from "./public-audit-v2-consent-reject-visibility.js";

/** Roles accesibles de los controles de consentimiento. Cualquier otro rol nunca es candidato. */
export const PUBLIC_AUDIT_V2_CONSENT_CONTROL_ROLES = ["button", "link"] as const;
export type PublicAuditV2ConsentControlRole = (typeof PUBLIC_AUDIT_V2_CONSENT_CONTROL_ROLES)[number];

export type PublicAuditV2ConsentControlNode = Pick<PublicAuditConsentUiNodeV1, "role" | "text"> & {
  /** Identificador DOM; solo presente si la captura se pidió con `includeDomIds`. Nunca se publica. */
  domId?: string | null;
  /**
   * Clave del mecanismo de consentimiento (contenedor, diálogo u origen). Sin clave, el nodo pertenece al mecanismo
   * único por defecto. Nunca se publica.
   */
  mechanismKey?: string | null;
  /**
   * Contexto de consentimiento aportado por el llamador (dictamen #14, 14.1): `true` si el control está integrado en un
   * gestor de consentimiento identificado. Sin contexto, ningún control de consentimiento se clasifica. Nunca se publica.
   */
  consentContainer?: boolean | null;
  /**
   * Estado de las categorías del panel de preferencias para un control de guardar (dictamen #13, 2.c). Sin estado
   * (`undefined` o `null`) se trata como `defaults_on_or_unknown`. Nunca se publica.
   */
  saveCategoryState?: PublicAuditV2SaveCategoryState | null;
  /**
   * Medición del control en el navegador. Sin medición (`undefined`) el nodo no se filtra por visibilidad. Con medición,
   * solo cuenta si `isPublicAuditV2ConsentControlVisible` la acepta.
   */
  measure?: PublicAuditV2RejectControlMeasure;
};

/** Lista cerrada de un tipo de control: nombres normalizados, identificadores DOM exactos y normalizador del nombre. */
export type PublicAuditV2ControlMatcher = {
  readonly names: ReadonlySet<string>;
  readonly domIds: ReadonlySet<string>;
  readonly normalize: (value: string) => string;
};

export type PublicAuditV2ConsentControlCandidate = {
  nodeIndex: number;
  role: PublicAuditV2ConsentControlRole;
  mechanismKey: string | null;
};

/**
 * Construye la lista cerrada normalizando los nombres una sola vez. Por defecto usa la normalización del localizador de
 * rechazo; el detector de controles pasa la suya (artículos y puntuación).
 */
export function createPublicAuditV2ControlMatcher(
  names: ReadonlyArray<string>,
  domIds: ReadonlyArray<string>,
  normalize: (value: string) => string = normalizePublicAuditV2ControlName,
): PublicAuditV2ControlMatcher {
  return Object.freeze({
    names: new Set(names.map(normalize)),
    domIds: new Set(domIds),
    normalize,
  });
}

/**
 * Devuelve los candidatos de la lista en orden de entrada (orden DOM). Descarta roles no permitidos, nodos sin nombre ni
 * identificador de la lista y, si hay medición, controles no visibles.
 */
export function selectPublicAuditV2ConsentControlCandidates(
  nodes: ReadonlyArray<PublicAuditV2ConsentControlNode>,
  matcher: PublicAuditV2ControlMatcher,
  viewport: PublicAuditV2Viewport | null,
): ReadonlyArray<PublicAuditV2ConsentControlCandidate> {
  const candidates: PublicAuditV2ConsentControlCandidate[] = [];
  nodes.forEach((node, nodeIndex) => {
    if (!isConsentControlRole(node.role)) return;
    if (!matchesName(node.text, matcher) && !(matchesDomId(node.domId, matcher) && rejectDomIdAllowsText(node.text))) return;
    if (node.measure !== undefined && !isPublicAuditV2ConsentControlVisible(node.measure, viewport)) return;
    candidates.push({ nodeIndex, role: node.role, mechanismKey: node.mechanismKey ?? null });
  });
  return candidates;
}

function isConsentControlRole(role: string): role is PublicAuditV2ConsentControlRole {
  return (PUBLIC_AUDIT_V2_CONSENT_CONTROL_ROLES as ReadonlyArray<string>).includes(role);
}

/**
 * Coincidencia por nombre accesible. Además del nombre completo, vale la etiqueta anterior al primer «: » cuando el nombre
 * accesible es «Etiqueta: descripción» (el navegador concatena `aria-label` y `aria-describedby`, como hace Didomi:
 * «Aceptar todas: Aceptar nuestro procesamiento de datos y cerrar»). La etiqueta debe ser igual a un nombre de la lista;
 * no hay coincidencias parciales.
 */
function matchesName(text: string, matcher: PublicAuditV2ControlMatcher): boolean {
  if (matcher.names.has(matcher.normalize(text))) return true;
  const separator = text.indexOf(": ");
  return separator > 0 && matcher.names.has(matcher.normalize(text.slice(0, separator)));
}

function matchesDomId(domId: string | null | undefined, matcher: PublicAuditV2ControlMatcher): boolean {
  return typeof domId === "string" && matcher.domIds.has(domId);
}
