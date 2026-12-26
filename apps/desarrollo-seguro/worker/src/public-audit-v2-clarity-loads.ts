/**
 * Lo leído de Microsoft Clarity en las dos cargas limpias de la etapa de consentimiento (dictamen 49, control P5). Solo
 * nombres de categoría: ningún valor, URL ni identificador. Una carga que no se pudo observar no cuenta.
 */
import { PUBLIC_AUDIT_ATTEMPTED_CATEGORIES_V1 } from "@desarrolloseguro/core";
import type {
  PublicAuditClarityLoadV1,
  PublicAuditPublishedClarityBeforeChoiceV1,
} from "@desarrolloseguro/core/public-audit-clarity-before-choice-v1";
import type {
  PublicAuditV2BrowserObservation,
  PublicAuditV2BrowserThirdPartyRequest,
} from "./public-audit-v2-browser-observation-types.js";

/** `undefined`: ninguna carga limpia vio una petición a Clarity; el informe no lleva el campo. */
export function clarityBeforeChoiceOfLoads(
  loads: readonly PublicAuditV2BrowserObservation[],
): PublicAuditPublishedClarityBeforeChoiceV1 | undefined {
  const read = loads.filter(({ status }) => status === "observed").map(readLoad);
  return read.some(({ requestObserved }) => requestObserved) ? { version: 1, loads: read } : undefined;
}

function readLoad({ thirdPartyRequests }: PublicAuditV2BrowserObservation): PublicAuditClarityLoadV1 {
  const requests = thirdPartyRequests.filter(isClarityRequest);
  const decoded = requests.filter(({ attemptedCategories }) => attemptedCategories !== undefined);
  const attempted = new Set(decoded.flatMap(({ attemptedCategories }) => attemptedCategories ?? []));
  // `[]`: hubo un envío abortado sin datos identificables; `null`: no hubo envío que abortar.
  const aborted = requests.some(({ documentedEndpoint, outcome }) => documentedEndpoint !== undefined && outcome === "blocked");
  return {
    requestObserved: requests.length > 0,
    categories: decoded.length === 0 && !aborted ? null : PUBLIC_AUDIT_ATTEMPTED_CATEGORIES_V1.filter((category) => attempted.has(category)),
  };
}

function isClarityRequest({ hostname, outcome, documentedEndpoint }: PublicAuditV2BrowserThirdPartyRequest): boolean {
  return documentedEndpoint === "clarity_collect" ||
    outcome === "completed" && (hostname === "clarity.ms" || hostname.endsWith(".clarity.ms"));
}
