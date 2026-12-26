/**
 * Decisión de la etapa de consentimiento a partir de las dos cargas y de la lectura pasiva de la política de cookies
 * (T2b, tarea 3b-5b de `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`, sección 7).
 *
 * - Los enlaces de la portada son los de la captura de la primera carga (`policyLinks`). Si no se leyeron (campo ausente),
 *   no hay candidatos: el lector devuelve «no encontrada» y la política queda `not_located` (decisión de esta pieza).
 * - Si la lectura de la política lanza, se trata como «localizada sin leer» (`inaccessible`). El error no sale del módulo.
 * - El resultado es solo un código para el progreso. No se publica el valor de la etapa todavía (T3 y T5).
 */
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import type { PassiveCookiePolicyResult, PassiveCookiePolicyRecord } from "./public-audit-v2-cookie-policy-passive-record.js";
import type { PolicyPageLink } from "./public-audit-v2-cookie-policy-link-selector.js";
import type { PassiveCookiePolicyInput } from "./public-audit-v2-cookie-policy-passive-read.js";
import type { TrackerCookieRecognizer } from "./privacy-tracker-catalog.js";
import { consentStageCookiePolicyOf } from "./public-audit-v2-consent-stage-cookie-policy.js";
import type { ConsentStageDiagnostic, ConsentStagePublicationLoad } from "./public-audit-v2-consent-stage-publication-types.js";
import { publishConsentStage } from "./public-audit-v2-consent-stage-publication.js";

export type ConsentStageDecisionCode = "decided" | "indeterminate" | "policy_failed";

/** Resultado de la decisión: el código para el progreso y el valor publicable de la etapa (T5c, PR 1). */
export type ConsentStageDecisionResult = {
  readonly code: ConsentStageDecisionCode;
  readonly consentStage: PublicAuditPublishedConsentStageV2;
  /** Señal interna de la etapa de ausencia (no publicada). Spec T5c, «Señal interna». */
  readonly nonExemptCookiesBeforeChoice: boolean | null;
  /** Diagnóstico del glue (sección 22 de la spec de «no aplica»). Solo para el registro seguro; no cambia el veredicto. */
  readonly diagnostic: ConsentStageDiagnostic | null;
  /** `true` si la lectura de la política lanzó y se trató como `inaccessible`. */
  readonly policyFailed: boolean;
  /** La política dice que el botón pulsado excluye todo lo no necesario (REJ2). */
  readonly policyStatesButtonExcludesAll: boolean;
};

export type ReadCookiePolicy = (input: PassiveCookiePolicyInput) => Promise<PassiveCookiePolicyResult>;

export async function decideConsentStageFromLoads(input: {
  loads: readonly [ConsentStagePublicationLoad, ConsentStagePublicationLoad];
  siteHostname: string;
  readCookiePolicy: ReadCookiePolicy;
  /** Catálogo del procesador: clasifica las cookies de la etapa (Q19). */
  recognizer: TrackerCookieRecognizer;
  /** Rótulo del botón sustituto pulsado, si lo hubo. */
  buttonLabel?: string;
}): Promise<ConsentStageDecisionResult> {
  const links = policyLinksOf(input.loads[0]);
  let policyFailed = false;
  let policy: PassiveCookiePolicyResult;
  try {
    policy = await input.readCookiePolicy({
      siteHostname: input.siteHostname, links,
      ...(input.buttonLabel === undefined ? {} : { buttonLabel: input.buttonLabel }),
    });
  } catch {
    policyFailed = true;
    policy = { status: "not_read", reason: "inaccessible" };
  }
  const publication = publishConsentStage(
    { loads: input.loads, cookiePolicy: consentStageCookiePolicyOf(policy) },
    input.recognizer,
  );
  const code: ConsentStageDecisionCode = policyFailed
    ? "policy_failed"
    : publication.diagnostic === null ? "decided" : "indeterminate";
  return {
    code,
    consentStage: publication.consentStage,
    nonExemptCookiesBeforeChoice: publication.nonExemptCookiesBeforeChoice,
    diagnostic: publication.diagnostic,
    policyFailed,
    policyStatesButtonExcludesAll: policy.status === "read" && policy.statesButtonExcludesAll === true,
  };
}

/** Enlaces de la portada recogidos en la captura de la carga. Sin captura de enlaces, no hay candidatos. */
function policyLinksOf(load: ConsentStagePublicationLoad): PolicyPageLink[] {
  const capture = load.browser.consentStageCapture;
  if (capture === undefined || !("snapshot" in capture) || capture.policyLinks === undefined) return [];
  return capture.policyLinks.map(({ href, text, location }) => ({ href, text, location }));
}

export type { PassiveCookiePolicyRecord };
