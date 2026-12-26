/**
 * Segunda carga limpia de la elección de consentimiento (REJ2, dictámenes 44 a 47): el rechazo, solo cuando la primera
 * lectura acredita que seguía habiendo almacenamiento de rastreo; el botón sustituto, para el control L4. Construye el
 * hecho publicable `consentChoice`.
 * Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-reject-observation.md
 */
import { recognizedNonNecessaryTrackerProviderIdV1 } from "@desarrolloseguro/core";
import type {
  PublicAuditPublishedConsentChoiceV2,
  PublishedConsentLoadResultV2,
} from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
import type { PublicAuditPublishedConsentNoticeV2 } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import type { PublicAuditV2AfterReject } from "./public-audit-v2-browser-observation-types.js";
import { buildPublicAuditV2EquivalentOptionFact } from "./public-audit-v2-consent-equivalent-fact.js";
import {
  annotateBrowserObservationWithRecognition,
  type PublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

type TrackerRow = Parameters<typeof recognizedNonNecessaryTrackerProviderIdV1>[0];

/** Lo leído tras una elección aplicada, reducido a lo necesario para comparar dos cargas. */
export type PublicAuditV2ConsentChoiceReading = {
  choice: PublicAuditPublishedConsentChoiceV2["choice"];
  buttonLabel: string | null;
  exclusionsExplained: PublicAuditPublishedConsentChoiceV2["exclusionsExplained"];
  /** Pares (tipo de almacenamiento, proveedor) de rastreo o publicidad no necesarios. */
  storage: ReadonlySet<string>;
  nonNecessaryExcluded: boolean | null;
  /** Lo que el CMP da por aceptado tras el clic; `null`: no se sabe o se pulsó «rechazar». */
  cmpScope: "all_non_necessary" | "includes_optional" | null;
  /** Botón sustituto de la primera capa: el único que responde al control L4. */
  firstLayer: boolean;
  /** La página terminó de cargar tras la elección: sin ello, no ver rastreo no significa que cesara. */
  complete: boolean;
  /** Además del almacenamiento, peticiones de terceros reconocidas (se describen, pero no disparan la segunda carga). */
  trackingObserved: boolean;
};

/**
 * Lectura de la elección de una carga; `null` si no se pulsó nada que se haya leído. El botón sustituto solo cuenta
 * cuando no había rechazo (`control_not_found`): con un «Rechazar» ambiguo no se puede decir que el aviso no lo ofrecía.
 */
export function consentChoiceReadingOf(
  afterReject: PublicAuditV2AfterReject | undefined,
  siteHostname: string,
  catalog: PublicAuditTrackerCatalogV2,
): PublicAuditV2ConsentChoiceReading | null {
  if (afterReject === undefined) return null;
  if (afterReject.status === "applied") {
    return readingOf(
      { choice: "reject", buttonLabel: null, exclusionsExplained: null, nonNecessaryExcluded: null, cmpScope: null, firstLayer: true },
      afterReject, siteHostname, catalog,
    );
  }
  if (afterReject.status !== "control_not_found" || afterReject.equivalentOption?.outcome.status !== "applied") return null;
  const option = buildPublicAuditV2EquivalentOptionFact(afterReject, siteHostname, catalog)!;
  return readingOf(
    {
      choice: option.kind, buttonLabel: option.buttonLabel, exclusionsExplained: option.exclusionsExplained,
      nonNecessaryExcluded: option.nonNecessaryExcluded, cmpScope: option.cmpScope, firstLayer: option.layer === "first",
    },
    afterReject.equivalentOption.outcome, siteHostname, catalog,
  );
}

function readingOf(
  choice: Pick<PublicAuditV2ConsentChoiceReading,
    "choice" | "buttonLabel" | "exclusionsExplained" | "nonNecessaryExcluded" | "cmpScope" | "firstLayer">,
  observation: Parameters<typeof annotateBrowserObservationWithRecognition>[0],
  siteHostname: string,
  catalog: PublicAuditTrackerCatalogV2,
): PublicAuditV2ConsentChoiceReading {
  const facts = annotateBrowserObservationWithRecognition(observation, siteHostname, catalog);
  const storage = new Set<string>();
  const add = (row: unknown, kind: string): void => {
    const providerId = recognizedNonNecessaryTrackerProviderIdV1(row as TrackerRow);
    if (providerId !== null) storage.add(`${kind}\u0000${providerId}`);
  };
  for (const cookie of facts.cookies) add({ ...cookie, kind: "cookie" }, "cookie");
  for (const entry of facts.webStorage) add({ ...entry, kind: "web_storage" }, "web_storage");
  // El catálogo solo reconoce rastreo y publicidad: no tiene categoría de «necesarias».
  const transmitted = facts.thirdPartyRequests.some(({ recognition }) => recognition !== null);
  return { ...choice, storage, complete: facts.browserLoadComplete, trackingObserved: storage.size > 0 || transmitted };
}

function sameButton(first: PublicAuditV2ConsentChoiceReading, second: PublicAuditV2ConsentChoiceReading): boolean {
  return first.choice === second.choice && first.buttonLabel === second.buttonLabel && first.firstLayer === second.firstLayer;
}

/** Misma elección y explicación, y al menos un mismo par de almacenamiento. */
function reproduces(first: PublicAuditV2ConsentChoiceReading, second: PublicAuditV2ConsentChoiceReading): boolean {
  return sameButton(first, second) && first.exclusionsExplained === second.exclusionsExplained &&
    [...first.storage].some((key) => second.storage.has(key));
}

/** Lo que dice una carga para L4: seguir rastreo o publicidad, no quedar nada, o no haberse podido medir. */
function loadResultOf(reading: PublicAuditV2ConsentChoiceReading): PublishedConsentLoadResultV2 {
  if (!reading.firstLayer) return "not_exercised";
  if (reading.trackingObserved) return "tracking_continued";
  return reading.complete ? "nothing_remained" : "inconclusive";
}

/** Qué excluye el botón, fuera del aviso: lo que hace el CMP manda sobre lo que diga la política. */
function excludedScopeOf(
  readings: ReadonlyArray<PublicAuditV2ConsentChoiceReading>, policyStatesExclusion: boolean,
): PublicAuditPublishedConsentChoiceV2["excludedScope"] {
  if (readings.some(({ cmpScope }) => cmpScope === "includes_optional")) return "includes_optional";
  if (readings.some(({ cmpScope }) => cmpScope === "all_non_necessary")) return "all_by_cmp_config";
  return policyStatesExclusion ? "all_by_policy" : "unknown";
}

/**
 * Hecho publicable. `loadAgain` abre una carga limpia y devuelve su lectura posterior (`undefined` si no la hubo). El
 * rechazo se repite solo con almacenamiento de rastreo acreditado (sin él devuelve `undefined`); el botón sustituto,
 * además, siempre que L4 necesite las dos cargas: está en la primera capa y el aviso no excluye todo lo no necesario.
 */
export async function repeatConsentChoice(
  first: PublicAuditV2ConsentChoiceReading,
  loadAgain: () => Promise<PublicAuditV2AfterReject | undefined>,
  siteHostname: string,
  catalog: PublicAuditTrackerCatalogV2,
  policyStatesExclusion = false,
): Promise<PublicAuditPublishedConsentChoiceV2 | undefined> {
  const { choice, buttonLabel, exclusionsExplained, nonNecessaryExcluded, trackingObserved, storage, firstLayer } = first;
  const substitute = first.choice !== "reject";
  const explained = nonNecessaryExcluded === true;
  const repeat = storage.size > 0 || (substitute && firstLayer && !explained && first.cmpScope !== "includes_optional");
  if (!substitute && !repeat) return undefined;
  const second = repeat ? consentChoiceReadingOf(await loadAgain(), siteHostname, catalog) : null;
  const same = second !== null && sameButton(first, second) ? second : null;
  const loads: PublicAuditPublishedConsentChoiceV2["loads"] = substitute
    ? [loadResultOf(first), same === null ? "not_exercised" : loadResultOf(same)]
    : null;
  const excludedScope = substitute ? excludedScopeOf(same === null ? [first] : [first, same], policyStatesExclusion) : null;
  return {
    version: 1, choice, buttonLabel, exclusionsExplained, nonNecessaryExcluded, excludedScope, trackingObserved, loads,
    secondLoad: !repeat ? "not_run" : second === null ? "not_read" : reproduces(first, second) ? "reproduced" : "not_reproduced",
  };
}

/** La frase publicada dice que el aviso no ofrecía «Rechazar»: si la sonda del aviso lo vio, el hecho no se publica. */
export function publishableConsentChoice(
  choice: PublicAuditPublishedConsentChoiceV2 | undefined,
  notice: PublicAuditPublishedConsentNoticeV2 | undefined,
): PublicAuditPublishedConsentChoiceV2 | undefined {
  if (choice === undefined || choice.choice === "reject") return choice;
  // Con la primera capa leída manda su categoría; sin ella, un «rechazar» entre las opciones basta para no publicar.
  const rejection = notice?.firstLayer?.rejection;
  const offeredReject = rejection === undefined ? notice?.options.includes("reject") === true : rejection === "clear";
  return offeredReject || notice?.options.includes("pay") ? undefined : choice;
}
