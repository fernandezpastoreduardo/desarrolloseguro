/**
 * Lectura pasiva de la política de cookies del sitio (CP3 de la spec public-audit-v2-cookie-policy-evidence).
 *
 * Integra el localizador y lector de la página (CP2) con el lector de declaraciones (CP1). Recibe los enlaces del
 * sitio por parámetro (el snapshot de T2a no los incluye) y los puertos de red y navegador inyectados. Solo observa:
 * no hace clic, no envía formularios y no altera la página principal (R8). Devuelve un registro mínimo (R9) o un
 * motivo cerrado de no lectura.
 *
 * Detrás de una opción APAGADA por defecto: mientras `enabled` no sea `true`, no se pide ninguna página. No se
 * conecta al informe ni a la orquestación del worker; eso no forma parte de CP3.
 */
import { readCookiePolicy } from "./public-audit-v2-cookie-policy-reader.js";
import {
  locateAndReadCookiePolicy,
} from "./public-audit-v2-cookie-policy-locator.js";
import type {
  CookiePolicyDependencies,
  CookiePolicyLocatorInput,
} from "./public-audit-v2-cookie-policy-locator.js";
import { passiveSourceOf } from "./public-audit-v2-cookie-policy-passive-record.js";
import type { PassiveCookiePolicyResult } from "./public-audit-v2-cookie-policy-passive-record.js";

export type {
  PassiveCookiePolicyRecord,
  PassiveCookiePolicyResult,
  PassiveCookiePolicySource,
} from "./public-audit-v2-cookie-policy-passive-record.js";

/** Un enlace de privacidad solo cuenta si su página habla de cookies o de almacenamiento local. */
const MENTIONS_STORAGE = /cookie|almacenamiento local|local ?storage/iu;

/** Opción de la lectura pasiva. Apagada por defecto (CP3). */
export type PassiveCookiePolicyOption = { readonly enabled: boolean };

export const PASSIVE_COOKIE_POLICY_OPTION_OFF: PassiveCookiePolicyOption = Object.freeze({ enabled: false });

export type PassiveCookiePolicyInput = CookiePolicyLocatorInput & { readonly buttonLabel?: string };

export type PassiveCookiePolicyDependencies = CookiePolicyDependencies;

/**
 * Localiza, lee y declara la política de cookies del sitio de forma pasiva.
 *
 * Con la opción apagada devuelve `disabled` sin tocar la red. Con la opción encendida:
 * 1. CP2 selecciona el enlace (sin candidatos no se prueba ninguna ruta habitual) y lee una sola página.
 * 2. CP1 extrae las declaraciones de esa página.
 * 3. Se devuelve el registro mínimo, o el motivo cerrado de no lectura de CP2 o de CP1.
 */
export async function readPassiveCookiePolicy(
  input: PassiveCookiePolicyInput,
  dependencies: PassiveCookiePolicyDependencies,
  option: PassiveCookiePolicyOption = PASSIVE_COOKIE_POLICY_OPTION_OFF,
): Promise<PassiveCookiePolicyResult> {
  if (!option.enabled) return { status: "disabled" };

  const location = await locateAndReadCookiePolicy(input, dependencies);
  // El enlace de privacidad solo cuenta como información sobre cookies si se lee y habla de ellas.
  const privacyLink = location.selection.status === "selected" && location.selection.privacyLink;
  if (location.status === "not_read") {
    return { status: "not_read", reason: privacyLink ? "not_found" : location.reason };
  }

  const reading = readCookiePolicy(location.page.body, input.buttonLabel);
  if (reading.status === "not_read") {
    return { status: "not_read", reason: privacyLink ? "not_found" : reading.reason };
  }
  if (privacyLink && !MENTIONS_STORAGE.test(location.page.body)) {
    return { status: "not_read", reason: "not_found" };
  }

  return {
    status: "read",
    source: passiveSourceOf(location.selection),
    declarations: reading.declarations,
    declaredCount: reading.declaredCount,
    textSha256: reading.textSha256,
    ...(reading.statesButtonExcludesAll === undefined ? {} : { statesButtonExcludesAll: reading.statesButtonExcludesAll }),
    ...(reading.statedPurposes === undefined ? {} : { statedPurposes: reading.statedPurposes }),
  };
}
