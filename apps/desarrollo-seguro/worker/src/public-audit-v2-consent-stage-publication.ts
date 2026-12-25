/**
 * Glue puro de la etapa de consentimiento (T2b-4 de `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`,
 * sección 7): observación de dos cargas y política de cookies → valor publicable `PublishedConsentStageV2`.
 *
 * Recorrido, en orden, con una ejecución por etapa:
 *   1. `input`: validación de la forma de la entrada.
 *   2. `corroboration`: `ambiguousCorroborated` de cada carga desde sus nodos (`isAmbiguousCorroborated`).
 *   3. `adapter`: `adaptConsentStageObservation` (T2a), que usa el detector de controles por carga.
 *   4. `stage`: `decideConsentStage`.
 * Un error en cualquier etapa se publica como `indeterminate` con motivo `observation_failed` y diagnóstico de esa etapa.
 * No abre navegadores ni lee páginas, y no se conecta al procesador (eso es T3).
 */
import type { TrackerCookieRecognizer } from "./privacy-tracker-catalog.js";
import { adaptConsentStageObservation } from "./public-audit-v2-consent-stage-input-adapter.js";
import { nonExemptCookiesBeforeChoiceOf } from "./public-audit-v2-consent-stage-absence-signal.js";
import { isAmbiguousCorroborated } from "./public-audit-v2-consent-stage-corroboration.js";
import { diagnoseConsentStageError } from "./public-audit-v2-consent-stage-failure-diagnostic.js";
import type { ConsentStageObservation } from "./public-audit-v2-consent-stage-observation-types.js";
import { validateConsentStagePublicationInput } from "./public-audit-v2-consent-stage-publication-input.js";
import type {
  ConsentStageDiagnostic,
  ConsentStageDiagnosticStage,
  ConsentStagePublication,
  ConsentStagePublicationInput,
  ConsentStagePublicationLoad,
} from "./public-audit-v2-consent-stage-publication-types.js";
import { decideConsentStage } from "./public-audit-v2-consent-stage.js";
import type { ConsentStageDecision, ConsentStageInput } from "./public-audit-v2-consent-stage-types.js";
import {
  PUBLISHED_CONSENT_STAGE_NOTES_V2,
  type PublishedConsentStageNoteV2,
} from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";

type StageOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly diagnostic: ConsentStageDiagnostic };

/** `recognizer` es el catálogo del procesador, separado de los datos de entrada (Q19). */
export function publishConsentStage(
  input: ConsentStagePublicationInput,
  recognizer: TrackerCookieRecognizer,
): ConsentStagePublication {
  const validated = runStage("input", () => validateConsentStagePublicationInput(input));
  if (!validated.ok) return failed(validated.diagnostic);

  const observation = runStage("corroboration", () => withCorroboration(validated.value));
  if (!observation.ok) return failed(observation.diagnostic);

  const stageInput = runStage("adapter", () => adaptConsentStageObservation(observation.value, recognizer));
  if (!stageInput.ok) return failed(stageInput.diagnostic);

  // La señal de ausencia se calcula antes de decidir: no depende de las salidas tempranas de la etapa.
  const nonExemptCookiesBeforeChoice = nonExemptCookiesBeforeChoiceOf(stageInput.value);
  const decision = runStage("stage", () => decideConsentStage(stageInput.value));
  if (!decision.ok) return failed(decision.diagnostic, nonExemptCookiesBeforeChoice);

  return publicationOf(decision.value, nonExemptCookiesBeforeChoice, notesOf(decision.value, stageInput.value));
}


/**
 * Unión de las notas de las dos cargas, en orden fijo. Lo que faltó solo acompaña a una etapa que no concluye por claves sin
 * reconocer; lo comprobado como preferencia de la web se dice siempre. «Solo una preferencia» exige que conste en las dos.
 */
function notesOf(decision: ConsentStageDecision, input: ConsentStageInput): PublishedConsentStageNoteV2[] {
  const unrecognized = decision.motive.startsWith("unrecognized_");
  const present = new Set(input.loads.flatMap((load) => load.notes ?? []));
  const inBoth = input.loads.every((load) => load.notes?.includes("web_preference_is_only_key") === true);
  return PUBLISHED_CONSENT_STAGE_NOTES_V2.filter((note) => present.has(note) && (unrecognized || !note.startsWith("preference_")) &&
    (inBoth || note !== "web_preference_is_only_key") && noticeNoteApplies(note, decision, present));
}

/** El aviso visto solo se dice en «no aplica»; si hay señales de elección, no se llama informativo. */
function noticeNoteApplies(
  note: PublishedConsentStageNoteV2,
  decision: ConsentStageDecision,
  present: ReadonlySet<PublishedConsentStageNoteV2>,
): boolean {
  if (note === "web_preference_is_only_key") return decision.status === "not_applicable";
  if (note === "consent_notice_signals_observed") return decision.status === "not_applicable";
  if (note !== "informational_notice_observed") return true;
  return decision.status === "not_applicable" && !present.has("consent_notice_signals_observed");
}

function runStage<T>(stage: ConsentStageDiagnosticStage, run: () => T): StageOutcome<T> {
  try {
    return { ok: true, value: run() };
  } catch (error) {
    return { ok: false, diagnostic: diagnoseConsentStageError(stage, error) };
  }
}

function withCorroboration(input: ConsentStagePublicationInput): ConsentStageObservation {
  return {
    loads: [withLoadCorroboration(input.loads[0]), withLoadCorroboration(input.loads[1])],
    cookiePolicy: input.cookiePolicy,
  };
}

function withLoadCorroboration(load: ConsentStagePublicationLoad): ConsentStageObservation["loads"][0] {
  return { ...load, ambiguousCorroborated: isAmbiguousCorroborated(load.controlNodes, load.viewport) };
}

/** Un fallo de una etapa se publica como `observation_failed`; el código queda solo en el diagnóstico. */
function failed(
  diagnostic: ConsentStageDiagnostic,
  nonExemptCookiesBeforeChoice: boolean | null = null,
): ConsentStagePublication {
  return Object.freeze({
    consentStage: Object.freeze({ status: "indeterminate", motive: "observation_failed" }),
    diagnostic,
    nonExemptCookiesBeforeChoice,
  });
}

/** Decisión de la etapa: el diagnóstico solo existe si la decisión lleva un código de fallo o de truncado. */
function publicationOf(
  decision: ConsentStageDecision,
  nonExemptCookiesBeforeChoice: boolean | null,
  notes: PublishedConsentStageNoteV2[],
): ConsentStagePublication {
  const diagnostic: ConsentStageDiagnostic | null =
    decision.detail === null ? null : Object.freeze({ stage: "stage", code: decision.detail });
  return Object.freeze({
    consentStage: Object.freeze({
      status: decision.status,
      motive: decision.motive,
      ...(notes.length === 0 ? {} : { notes }),
      ...(decision.motive === "third_party_unresponsive" && decision.unresponsiveThirdParties !== undefined
        ? { unresponsiveThirdParties: [...decision.unresponsiveThirdParties] } : {}),
    }),
    diagnostic,
    nonExemptCookiesBeforeChoice,
  });
}
