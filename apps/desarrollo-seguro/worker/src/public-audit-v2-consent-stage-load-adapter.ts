/**
 * Adaptador de una carga: convierte la observación previa a elegir de una carga en `ConsentStageLoadInput` (T2a).
 * Función pura. Une las lecturas de claves (`public-audit-v2-consent-stage-key-reading.ts`) y de controles
 * (`public-audit-v2-consent-stage-control-reading.ts`) con los datos de estado de la carga.
 *
 * Reglas de traslado (sin valores por defecto ocultos):
 * - Una observación fallida traslada su código (`observationFailure`). Sin código, es un error de contrato.
 * - Una observación con datos sin `pageLoad` es un error de contrato; nunca se asume `complete`.
 * - Una observación con datos y sin snapshot del documento se traslada como `observation_read_failed`: sin captura no hay
 *   lectura del documento que acredite el estado de carga (D9).
 * - Sin marca de completitud de almacenamiento, `storageReadComplete` es `false` (D4).
 * - El truncado se traslada tal cual lo reporta el snapshot (`tree`, `dom`, `budget` o `time`).
 */
import type { PublicAuditV2BrowserFailureCode } from "./public-audit-v2-browser-observation-types.js";
import { detectPublicAuditV2Notice } from "./public-audit-v2-notice-detector.js";
import { readConsentStageControls, type ConsentStageControlReading } from "./public-audit-v2-consent-stage-control-reading.js";
import type { PublishedConsentStageNoteV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import { readConsentStageKeys, type ConsentStageKeyReading } from "./public-audit-v2-consent-stage-key-reading.js";
import type {
  ConsentStageCookiePolicyObservation,
  ConsentStageLoadObservation,
} from "./public-audit-v2-consent-stage-observation-types.js";
import type { TrackerCookieRecognizer } from "./privacy-tracker-catalog.js";
import type { ConsentStageLoadInput } from "./public-audit-v2-consent-stage-types.js";

export function adaptConsentStageLoad(
  observation: ConsentStageLoadObservation,
  cookiePolicy: ConsentStageCookiePolicyObservation,
  recognizer: TrackerCookieRecognizer,
): ConsentStageLoadInput {
  const keys = readConsentStageKeys(observation.browser, cookiePolicy, recognizer);
  const controls = readConsentStageControls(observation);
  return {
    cleanProfile: observation.cleanProfile,
    passiveObservation: observation.passiveObservation,
    pageLoad: pageLoadOf(observation),
    truncation: observation.snapshot?.truncation ?? null,
    observationFailure: observationFailureOf(observation),
    storageReadComplete: observation.storageReadComplete === true,
    ...(observation.browser.status === "observed" && observation.browser.loadHungThirdParty !== undefined
      ? { hungThirdPartyHosts: observation.browser.loadHungThirdParty } : {}),
    nonExempt: keys.nonExempt,
    unrecognizedKeys: keys.unrecognizedKeys,
    ...notesOf(keys, noticeNotesOf(observation, controls)),
    ...(keys.exemptionUndetermined ? { exemptionUndetermined: true as const } : {}),
    consentControls: controls.consentControls,
    contextlessConsentControls: controls.contextlessConsentControls,
    ambiguousCorroborated: observation.ambiguousCorroborated,
  };
}

function notesOf({ gaps, preferences, siteStatements, onlyPreference, exemptionUndetermined }: ConsentStageKeyReading,
  noticeNotes: readonly PublishedConsentStageNoteV2[]): Pick<ConsentStageLoadInput, "notes"> {
  const notes: PublishedConsentStageNoteV2[] = [
    ...gaps.map((gap) => `preference_${gap}` as const),
    ...(preferences.length === 0 ? [] : ["web_preference_observed" as const]),
    ...preferences.flatMap(({ cookie, persistence }) => [
      cookie ? "web_preference_cookie_sent_to_own_site" as const : "web_preference_storage_not_sent" as const,
      PERSISTENCE_NOTES[persistence],
    ]),
    ...siteStatements,
    ...(onlyPreference ? ["web_preference_is_only_key" as const] : []),
    ...(exemptionUndetermined ? ["recaptcha_exemption_undetermined" as const] : []),
    ...noticeNotes,
  ];
  return notes.length === 0 ? {} : { notes };
}

/**
 * Aviso visto en la carga. «Informativo» exige un control visible de informar o cerrar en un contexto de consentimiento y
 * ninguna otra señal que un contenedor de aviso. Un contenedor solo (puede ser cualquier diálogo), un gestor reconocido,
 * la API TCF o controles de elección son indicios: no se afirma que no haya opciones.
 */
function noticeNotesOf(
  observation: ConsentStageLoadObservation,
  { consentControls }: ConsentStageControlReading,
): PublishedConsentStageNoteV2[] {
  const detection = observation.snapshot === undefined ? null : detectPublicAuditV2Notice(observation.snapshot);
  const present = detection?.state === "notice_present_recognized" || detection?.state === "notice_present_not_recognized";
  const otherSignals = present && (detection.state === "notice_present_recognized" ||
    detection.reasons.some((reason) => reason !== "generic_notice_signal"));
  const informative = consentControls.includes("informational") || consentControls.includes("dismiss");
  if (informative && !otherSignals) return ["informational_notice_observed"];
  return present ? ["consent_notice_signals_observed"] : [];
}

const PERSISTENCE_NOTES = {
  none: "web_preference_no_expiry",
  session: "web_preference_session",
  up_to_year: "web_preference_expires_within_year",
  over_year: "web_preference_expires_over_year",
} as const;

function observationFailureOf(observation: ConsentStageLoadObservation): PublicAuditV2BrowserFailureCode | null {
  const browser = observation.browser;
  if (browser.status === "failed") {
    if (browser.failureCode === null) throw new Error("consent_stage_load_failed_without_failure_code");
    return browser.failureCode;
  }
  return observation.snapshot === undefined ? "observation_read_failed" : null;
}

function pageLoadOf(observation: ConsentStageLoadObservation): "complete" | "incomplete" {
  const browser = observation.browser;
  if (browser.status === "failed") return "incomplete";
  if (browser.pageLoad === null) throw new Error("consent_stage_load_observed_without_page_load");
  return browser.pageLoad;
}
