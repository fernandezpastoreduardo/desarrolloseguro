/**
 * Candidatos al clic de apertura del rechazo en segundo nivel (spec «Segundo nivel solo dentro del contenedor de
 * consentimiento», 2026-12-24, lote 2, CAP3).
 *
 * Un control es candidato solo si cumple a la vez: nombre normalizado en la lista de apertura, rol `button` o `link`, y
 * contexto de contenedor de consentimiento (criterio Q13, derivado de los ancestros del DOM del control). El contexto se
 * lee sobre el identificador DOM del control. Fallo cerrado: sin identificador, con identificador no único, sin contexto o
 * con una lectura que falla, el control no es candidato y no se hace ningún clic.
 */
import type { Page } from "playwright";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import {
  hasConsentContainerContext,
  listConsentContainerDomIds,
  readConsentAncestorsByDomId,
} from "./public-audit-v2-consent-container-context.js";
import { isOpenConsentOptionsName } from "./public-audit-v2-consent-open-vocabulary.js";

/** Control de apertura localizado en la captura, listo para la acción V1. */
export type ConsentOpenerCandidate = {
  role: "button" | "link";
  label: string;
  nodeIndex: number;
};

/** Controles de apertura dentro de un contenedor de consentimiento. Lectura pura del DOM: no modifica la página. */
export async function findConsentContainerOpeners(
  page: Page,
  nodes: PublicAuditConsentUiCaptureV1["nodes"],
): Promise<ConsentOpenerCandidate[]> {
  const named = nodes.flatMap((node, nodeIndex) => {
    if (node.role !== "button" && node.role !== "link") return [];
    if (!isOpenConsentOptionsName(node.text)) return [];
    if (node.domId === undefined || node.domId === null) return [];
    const role: "button" | "link" = node.role === "link" ? "link" : "button";
    return [{ role, label: node.text, nodeIndex, domId: node.domId }];
  });
  if (named.length === 0) return [];

  let ancestorsByDomId: Awaited<ReturnType<typeof readConsentAncestorsByDomId>>;
  try {
    ancestorsByDomId = await readConsentAncestorsByDomId(page, [...new Set(named.map((opener) => opener.domId))]);
  } catch {
    return [];
  }
  const containerDomIds = listConsentContainerDomIds();
  return named.flatMap(({ role, label, nodeIndex, domId }) => {
    const ancestors = ancestorsByDomId[domId] ?? null;
    return ancestors !== null && hasConsentContainerContext(ancestors, containerDomIds)
      ? [{ role, label, nodeIndex }]
      : [];
  });
}
