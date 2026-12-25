/**
 * Segunda carga limpia de la elección de consentimiento (REJ2, dictámenes 44 a 47): solo cuando la primera lectura
 * acredita que seguía habiendo almacenamiento de rastreo o publicidad. Construye el hecho publicable `consentChoice`.
 * Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-reject-observation.md
 */
import { recognizedNonNecessaryTrackerProviderIdV1 } from "@desarrolloseguro/core";
import type { PublicAuditPublishedConsentChoiceV2 } from "@desarrolloseguro/core/public-audit-published-consent-choice-v2";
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
    return readingOf({ choice: "reject", buttonLabel: null, exclusionsExplained: null }, afterReject, siteHostname, catalog);
  }
  if (afterReject.status !== "control_not_found" || afterReject.equivalentOption?.outcome.status !== "applied") return null;
  const option = buildPublicAuditV2EquivalentOptionFact(afterReject, siteHostname, catalog)!;
  return readingOf(
    { choice: option.kind, buttonLabel: option.buttonLabel, exclusionsExplained: option.exclusionsExplained },
    afterReject.equivalentOption.outcome, siteHostname, catalog,
  );
}

function readingOf(
  choice: Pick<PublicAuditV2ConsentChoiceReading, "choice" | "buttonLabel" | "exclusionsExplained">,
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
  return { ...choice, storage, trackingObserved: storage.size > 0 || transmitted };
}

/** Misma elección y al menos un mismo par de almacenamiento. */
function reproduces(first: PublicAuditV2ConsentChoiceReading, second: PublicAuditV2ConsentChoiceReading): boolean {
  return first.choice === second.choice && first.buttonLabel === second.buttonLabel &&
    first.exclusionsExplained === second.exclusionsExplained && [...first.storage].some((key) => second.storage.has(key));
}

/**
 * Hecho publicable. `loadAgain` abre una carga limpia y devuelve su lectura posterior (`undefined` si no la hubo); solo
 * se llama con almacenamiento de rastreo acreditado. Sin nada que contar (rechazo sin persistencia) devuelve `undefined`.
 */
export async function repeatConsentChoice(
  first: PublicAuditV2ConsentChoiceReading,
  loadAgain: () => Promise<PublicAuditV2AfterReject | undefined>,
  siteHostname: string,
  catalog: PublicAuditTrackerCatalogV2,
): Promise<PublicAuditPublishedConsentChoiceV2 | undefined> {
  const { storage, ...fact } = first;
  if (storage.size === 0) {
    return first.choice === "reject" ? undefined : { version: 1, ...fact, secondLoad: "not_run" };
  }
  const second = consentChoiceReadingOf(await loadAgain(), siteHostname, catalog);
  return {
    version: 1, ...fact,
    secondLoad: second === null ? "not_read" : reproduces(first, second) ? "reproduced" : "not_reproduced",
  };
}

/** La frase publicada dice que el aviso no ofrecía «Rechazar»: si la sonda del aviso lo vio, el hecho no se publica. */
export function publishableConsentChoice(
  choice: PublicAuditPublishedConsentChoiceV2 | undefined,
  notice: PublicAuditPublishedConsentNoticeV2 | undefined,
): PublicAuditPublishedConsentChoiceV2 | undefined {
  if (choice === undefined || choice.choice === "reject") return choice;
  return notice?.options.includes("reject") || notice?.options.includes("pay") ? undefined : choice;
}
