/**
 * Hecho «opción equivalente seleccionada» para consumir en el informe: botón pulsado, si el aviso explica qué excluye y qué
 * rastreo o publicidad reconocidos seguían. Nunca dice que se pulsara «Rechazar». Lo que se publica y cuándo resta en L2 lo decide
 * `public-audit-v2-consent-choice-repeat.ts` (segunda carga, REJ2); de este hecho detallado solo se
 * publican el botón y si el aviso explica las exclusiones.
 */
import type { PublicAuditV2AfterReject } from "./public-audit-v2-browser-observation-types.js";
import type {
  PublicAuditV2EquivalentOptionKind,
  PublicAuditV2ExclusionsExplained,
} from "./public-audit-v2-consent-equivalent-option.js";
import {
  annotateBrowserObservationWithRecognition,
  type PublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

type PublicAuditTrackerCategoryV2 = NonNullable<
  ReturnType<typeof annotateBrowserObservationWithRecognition>["cookies"][number]["recognition"]
>["category"];

export type PublicAuditV2EquivalentOptionStillPresent = {
  evidence: "cookie" | "web_storage" | "third_party_request";
  /** Nombre de la cookie o clave, o dominio de la petición. */
  name: string;
  providerId: string | null;
  category: PublicAuditTrackerCategoryV2;
};

export type PublicAuditV2EquivalentOptionFact = {
  version: 1;
  legalObservation: "equivalent_option_selected";
  kind: PublicAuditV2EquivalentOptionKind;
  buttonLabel: string;
  layer: "first" | "second";
  exclusionsExplained: PublicAuditV2ExclusionsExplained;
  explanationText: string | null;
  nonNecessaryExcluded: boolean;
  cmpScope: "all_non_necessary" | "includes_optional" | null;
  clickStatus: "applied" | "click_not_applied" | "click_uncertain" | "reading_failed";
  /** `null` si no hubo lectura; lista vacía si no quedó rastreo ni publicidad reconocidos. */
  stillPresent: PublicAuditV2EquivalentOptionStillPresent[] | null;
  /** `false`: la lectura no se completó; una lista vacía no demuestra que no quede nada. */
  readingComplete: boolean;
};

export function buildPublicAuditV2EquivalentOptionFact(
  afterReject: PublicAuditV2AfterReject,
  siteHostname: string,
  catalog: PublicAuditTrackerCatalogV2,
): PublicAuditV2EquivalentOptionFact | null {
  if (afterReject.status === "applied" || afterReject.equivalentOption === undefined) return null;
  const { kind, buttonLabel, layer, exclusionsExplained, explanationText, nonNecessaryExcluded, cmpScope, outcome } = afterReject.equivalentOption;
  const base = {
    version: 1, legalObservation: "equivalent_option_selected", kind, buttonLabel, layer, exclusionsExplained,
    explanationText, nonNecessaryExcluded, cmpScope, clickStatus: outcome.status,
  } as const;
  if (outcome.status !== "applied") return { ...base, stillPresent: null, readingComplete: false };
  const facts = annotateBrowserObservationWithRecognition(outcome, siteHostname, catalog);
  const stillPresent: PublicAuditV2EquivalentOptionStillPresent[] = [];
  const add = (
    evidence: PublicAuditV2EquivalentOptionStillPresent["evidence"],
    name: string,
    recognition: { providerId: string | null; category: PublicAuditTrackerCategoryV2 } | null,
  ): void => {
    if (recognition !== null) stillPresent.push({ evidence, name, providerId: recognition.providerId, category: recognition.category });
  };
  for (const cookie of facts.cookies) add("cookie", cookie.name, cookie.recognition);
  for (const entry of facts.webStorage) add("web_storage", entry.keyName, entry.recognition);
  for (const request of facts.thirdPartyRequests) add("third_party_request", request.hostname, request.recognition);
  return { ...base, stillPresent, readingComplete: facts.browserLoadComplete };
}
