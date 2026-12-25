/**
 * Lectura de cookies y claves de almacenamiento de una carga para la etapa de consentimiento (T2a; D5 y D10 de la spec
 * `public-audit-v2-consent-not-applicable.md`). Función pura: recibe la observación de la portada y el estado de la
 * política, y devuelve recuentos y declaraciones. No devuelve nombres, dominios ni valores.
 *
 * - D5: recuento de cookies y claves no exentas reconocidas por el catálogo (reutiliza el clasificador de la E4).
 * - D10: cookies y claves que el catálogo no reconoce, cada una con su declaración en la política. Con una política no
 *   leída (`disabled`, `located_unread` o `not_located`), la declaración es `undeclared` (sección 9, Q6).
 */
import type { TrackerCookieRecognizer } from "./privacy-tracker-catalog.js";
import { isDocumentedTechnicalKey, isExemptionUndeterminedKey, type TechnicalKeyObservation } from "./public-audit-v2-technical-cookie-catalog.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type {
  ConsentStageCookiePolicyObservation,
  ConsentStageKeyRef,
} from "./public-audit-v2-consent-stage-observation-types.js";
import { preferenceFamilyOf } from "./public-audit-v2-preference-keys.js";
import type { PreferenceGap, PreferenceKeyFinding, PreferencePersistence } from "./public-audit-v2-preference-key-contract.js";
import type { UnrecognizedKeyDeclaration } from "./public-audit-v2-consent-stage-types.js";
import type { NonExemptCookieCount } from "./public-audit-non-exempt-cookies-classifier.js";
import { countNonExemptInstallations } from "./public-audit-v2-notice-two-loads-load-reading.js";

export type SiteStatement = "site_declares_technical" | "site_declares_preferences" | "site_technical_contradicts_catalog";

export type ConsentStageKeyReading = {
  readonly nonExempt: NonExemptCookieCount;
  readonly unrecognizedKeys: ReadonlyArray<{ readonly declaration: UnrecognizedKeyDeclaration }>;
  /** Qué faltó a las claves con nombre de preferencia que siguen sin reconocer. Solo códigos. */
  readonly gaps: readonly PreferenceGap[];
  /** Lo que el sitio explica de claves observadas, y si contradice al catálogo. */
  readonly siteStatements: readonly SiteStatement[];
  /** Las que sí son preferencia de la web según lo observado: dónde se guardan y cuánto persisten. */
  readonly preferences: ReadonlyArray<{ readonly cookie: boolean; readonly persistence: PreferencePersistence }>;
  /** `true` si lo único guardado en la carga son preferencias de la web en almacenamiento. */
  readonly onlyStoragePreferences: boolean;
  /** Hay claves reconocidas cuya exención no está determinada (reCAPTCHA). No son técnicas ni «sin catalogar». */
  readonly exemptionUndetermined: boolean;
};

/** `recognizer` es el catálogo del procesador: la única fuente de clasificación de la etapa (Q19). */
export function readConsentStageKeys(
  browser: PublicAuditV2BrowserObservation,
  cookiePolicy: ConsentStageCookiePolicyObservation,
  recognizer: TrackerCookieRecognizer,
): ConsentStageKeyReading {
  const site = browser.requestedHostname;
  const keys = allKeyRefs(browser);
  const names = keys.map((key) => key.name);
  const preferences = preferenceFindingsOf(browser);
  const unclassified = keys.filter((key) => !recognizer.classifyTrackerCookie(key.name, key.domain, site).recognized);
  // Declarada de seguimiento por el propio sitio, sigue el camino de las no reconocidas.
  const undetermined = unclassified.filter((key) =>
    isExemptionUndeterminedKey(key, site) && declarationOf(key, cookiePolicy) !== "declared_tracking");
  const unknown = unclassified
    .filter((key) => !undetermined.includes(key))
    .map((key) => ({ key, declaration: declarationOf(key, cookiePolicy), finding: preferences.get(identityOf(key)) }))
    // Una clave técnica documentada no es «sin catalogar», salvo que el sitio la declare como seguimiento.
    .filter(({ key, declaration }) => declaration === "declared_tracking" || !isDocumentedTechnicalKey(key, site, names));
  const observed = unknown.filter(({ declaration, finding }) =>
    declaration !== "declared_tracking" && finding !== undefined && finding.missing.length === 0);
  const remaining = unknown.filter((entry) => !observed.includes(entry));
  // Un balanceador no es una preferencia: ni se anuncia como tal ni explica lo que le falta.
  const isPreference = ({ key }: { key: TechnicalKeyObservation }): boolean => preferenceFamilyOf(key.name) !== "balancer";
  const gaps = remaining.filter(isPreference).flatMap(({ finding }) => finding?.missing ?? []);
  const statements = keys.flatMap((key): SiteStatement[] => {
    const stated = cookiePolicy.state === "read" ? cookiePolicy.statedPurposeOf?.(key) ?? null : null;
    if (stated === null) return [];
    if (recognizer.classifyTrackerCookie(key.name, key.domain, site).recognized) {
      return stated === "technical" ? ["site_technical_contradicts_catalog"] : [];
    }
    if (!remaining.some((entry) => entry.key === key)) return [];
    return [stated === "technical" ? "site_declares_technical" : "site_declares_preferences"];
  });
  const shown = observed.filter(isPreference);
  return Object.freeze({
    exemptionUndetermined: undetermined.length > 0,
    onlyStoragePreferences: shown.length > 0 && shown.length === keys.length && shown.every(({ key }) => key.source !== "cookie"),
    siteStatements: Object.freeze([...new Set(statements)]),
    nonExempt: countNonExemptInstallations(browser, recognizer),
    unrecognizedKeys: Object.freeze(remaining.map(({ declaration }) => Object.freeze({ declaration }))),
    gaps: Object.freeze([...new Set(gaps)]),
    preferences: Object.freeze(shown.map(({ finding }) =>
      Object.freeze({ cookie: finding!.source === "cookie", persistence: finding!.persistence }))),
  });
}

/** Preferencias valoradas en la carga, por origen, nombre y dominio. */
function preferenceFindingsOf(browser: PublicAuditV2BrowserObservation): Map<string, PreferenceKeyFinding> {
  const capture = browser.consentStageCapture;
  const findings = capture !== undefined && "snapshot" in capture ? capture.preferenceKeys ?? [] : [];
  return new Map(findings.map((finding) => [identityOf(finding), finding]));
}

function identityOf({ source, name, domain }: { source: string; name: string; domain: string }): string {
  return `${source}\u0000${name}\u0000${domain}`;
}

function allKeyRefs(browser: PublicAuditV2BrowserObservation): TechnicalKeyObservation[] {
  const cookies = browser.cookies.map(({ name, domain, httpOnly, session }) =>
    ({ source: "cookie" as const, name, domain, httpOnly, session }));
  const storage = browser.webStorage.map((entry) => ({ source: entry.storageKind, name: entry.keyName, domain: entry.hostname }));
  return [...cookies, ...storage];
}

function declarationOf(
  { name, domain }: ConsentStageKeyRef,
  cookiePolicy: ConsentStageCookiePolicyObservation,
): UnrecognizedKeyDeclaration {
  switch (cookiePolicy.state) {
    case "read":
      return cookiePolicy.declarationOf({ name, domain });
    case "disabled":
    case "located_unread":
    case "not_located":
      return "undeclared";
  }
}
