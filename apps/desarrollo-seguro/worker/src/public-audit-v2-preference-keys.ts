/**
 * Claves reconocibles por nombre y contenido (CLAVES, punto 2). Función pura sobre datos en memoria del ejecutor: recibe
 * el valor, decide y devuelve solo códigos cerrados. El valor no sale de este módulo: ni se guarda ni se publica.
 *
 * El nombre solo abre la comprobación. Una preferencia (tema o idioma) es «preferencia de la web, según lo observado» si
 * consta que: el valor está en una lista cerrada, es de primera parte, se corresponde con algo visible, no cambia entre
 * cargas (esto último se comprueba con las dos) y no se envía: en almacenamiento web, en ninguna petición; en cookies, a
 * ningún tercero (al propio sitio se envía como todas las cookies). La
 * duración es un dato, no descalifica. `SERVERID` (balanceador) exige valor corto de etiqueta de servidor y cookie de
 * sesión, y solo se contrasta con terceros: enviarse a su sitio es su función.
 */
import { hostBelongsToDomain, normalizeCookieDomain, normalizeTrackerHostname } from "./privacy-tracker-host-match.js";
import {
  MAX_PREFERENCE_KEYS,
  PREFERENCE_CATEGORIES,
  type PreferenceCategory,
  type PreferenceGap,
  type PreferenceKeyFinding,
  type PreferenceKeySource,
  type PreferencePersistence,
} from "./public-audit-v2-preference-key-contract.js";

const DAYS_IN_YEAR = 366;

export type PreferenceKeyReading = {
  readonly source: PreferenceKeySource;
  readonly name: string;
  readonly domain: string;
  readonly value: string;
  /** Solo cookies: días hasta la caducidad; `null` si es de sesión del navegador. */
  readonly lifetimeDays: number | null;
};

export type PreferenceVisibleState = {
  /** Atributo `lang` del documento. */
  readonly documentLanguage: string;
  /** Clases y atributos de tema de `html` y `body`, en minúsculas. */
  readonly themeMarkers: readonly string[];
  /** Hay un control visible que menciona el tema. */
  readonly themeControl: boolean;
};

/** Lo que salió en las peticiones de la carga. `complete: false` si no se pudo recoger todo. */
export type SentPayloads = {
  readonly complete: boolean;
  readonly payloads: ReadonlyArray<{
    readonly url: string;
    readonly body: string | null;
    readonly cookieHeader: string | null;
    readonly headerNames: readonly string[];
    readonly firstParty: boolean;
  }>;
};

type Family = "theme" | "language" | "balancer";

const THEME_NAME = /(?:^|[-_.:])(?:theme|color[-_]?(?:scheme|mode)|dark[-_]?mode)(?:$|[-_.:])|theme$|darkmode/iu;
const LANGUAGE_NAME = /(?:^|[-_.:])(?:lang|language|locale|idioma)(?:$|[-_.:])|^i18nextlng$|^pll_language$|^wp-wpml_current_language$/iu;
const BALANCER_NAME = /^serverid$/iu;
const LANGUAGE_VALUE = /^(es|en|ca|eu|gl|fr|de|it|pt)(?:[-_][a-z]{2})?$/iu;
const THEME_VALUES = new Set(["light", "dark"]);
const BOOLEAN_VALUES = new Set(["true", "false"]);
const SERVER_LABEL = /^[a-z]{0,8}[-_]?\d{1,3}$/iu;
/** Parámetros con los que habitualmente viaja una preferencia. */
const FAMILY_PARAMS: Readonly<Record<Family, RegExp>> = {
  theme: /^(?:theme|color[-_]?scheme|color[-_]?mode|dark[-_]?mode)$/iu,
  language: /^(?:lang|language|locale|hl)$/iu,
  balancer: /^serverid$/iu,
};

export function preferenceFamilyOf(name: string): Family | null {
  if (BALANCER_NAME.test(name)) return "balancer";
  if (THEME_NAME.test(name)) return "theme";
  return LANGUAGE_NAME.test(name) ? "language" : null;
}

/**
 * Valora las claves cuyo nombre es candidato. Con más candidatas que el tope no se valora ninguna: todas siguen como no
 * reconocidas (nunca se recorta en silencio a favor de la exención).
 */
export function assessPreferenceKeys(
  keys: readonly PreferenceKeyReading[],
  visible: PreferenceVisibleState,
  sent: SentPayloads,
  siteHostname: string,
): PreferenceKeyFinding[] {
  const candidates = keys.flatMap((key) => {
    const family = preferenceFamilyOf(key.name);
    // Un balanceador solo se valora como cookie de sesión: con caducidad no hay nada que afirmar de él.
    const usable = family !== "balancer" || (key.source === "cookie" && key.lifetimeDays === null);
    return family === null || !usable ? [] : [{ key, family }];
  });
  if (candidates.length > MAX_PREFERENCE_KEYS) return [];
  return candidates.map(({ key, family }) => Object.freeze({
    source: key.source,
    name: key.name,
    domain: key.domain,
    missing: Object.freeze(gapsOf(key, family, visible, sent, siteHostname)),
    category: categoryOf(family, unquoted(key.value)),
    persistence: persistenceOf(key),
  }));
}

function gapsOf(
  key: PreferenceKeyReading,
  family: Family,
  visible: PreferenceVisibleState,
  sent: SentPayloads,
  siteHostname: string,
): PreferenceGap[] {
  const value = unquoted(key.value);
  const gaps: PreferenceGap[] = [];
  if (!isAllowedValue(family, key.name, value)) gaps.push("value_not_preference");
  if (!isFirstParty(key.domain, siteHostname)) gaps.push("not_first_party");
  if (!sent.complete || wasSent(sent, family, key, value)) gaps.push("sent_in_request");
  if (family !== "balancer" && !matchesVisible(family, value, visible)) gaps.push("no_visible_match");
  return gaps;
}

function unquoted(value: string): string {
  return value.length >= 2 && value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;
}

function isAllowedValue(family: Family, name: string, value: string): boolean {
  if (family === "language") return LANGUAGE_VALUE.test(value);
  if (family === "balancer") return SERVER_LABEL.test(value);
  const lower = value.toLowerCase();
  return THEME_VALUES.has(lower) || (/dark/iu.test(name) && BOOLEAN_VALUES.has(lower));
}

function isFirstParty(domain: string, siteHostname: string): boolean {
  const own = normalizeCookieDomain(domain);
  const site = normalizeTrackerHostname(siteHostname);
  if (own === null || site === null) return false;
  return hostBelongsToDomain(own, site) || (own.includes(".") && hostBelongsToDomain(site, own));
}

function categoryOf(family: Family, value: string): PreferenceCategory | null {
  if (family === "balancer") return null;
  const lower = value.toLowerCase();
  const candidate = family === "language" ? primarySubtag(lower) : lower;
  return PREFERENCE_CATEGORIES.find((category) => category === candidate) ?? null;
}

function persistenceOf(key: PreferenceKeyReading): PreferencePersistence {
  if (key.source === "local_storage") return "none";
  if (key.source === "session_storage" || key.lifetimeDays === null) return "session";
  return key.lifetimeDays > DAYS_IN_YEAR ? "over_year" : "up_to_year";
}

function matchesVisible(family: "theme" | "language", value: string, visible: PreferenceVisibleState): boolean {
  const lower = value.toLowerCase();
  if (family === "language") {
    return primarySubtag(visible.documentLanguage) === primarySubtag(lower) && lower !== "";
  }
  const dark = visible.themeMarkers.some((marker) => /dark/u.test(marker));
  if (lower === "dark" || lower === "true") return dark;
  if (dark) return false;
  return visible.themeControl || visible.themeMarkers.some((marker) => /light/u.test(marker));
}

function primarySubtag(language: string): string {
  return language.toLowerCase().split(/[-_]/u)[0] ?? "";
}

/**
 * `true` si alguna petición puede llevar la preferencia: el nombre de la clave en la cabecera Cookie, en el nombre de otra
 * cabecera o como parámetro; un parámetro habitual de la familia con el mismo valor o, con nombres distintivos (8
 * caracteres o más), el nombre en cualquier parte de la URL o el cuerpo. `Accept-Language` es del navegador, no cuenta.
 * En una cookie (preferencia o balanceador) solo se contrasta con terceros.
 */
function wasSent(sent: SentPayloads, family: Family, { name, source }: PreferenceKeyReading, value: string): boolean {
  const wantedName = name.toLowerCase();
  const wantedValue = value.toLowerCase();
  const observed = sent.payloads.filter((payload) => source !== "cookie" || !payload.firstParty);
  return observed.some(({ url, body, cookieHeader, headerNames }) =>
    cookieNames(cookieHeader).includes(wantedName) ||
    headerNames.some((header) => header === wantedName || header === `x-${wantedName}`) ||
    [queryOf(url), body ?? ""].some((part) => {
    const text = safeDecode(part).toLowerCase();
    if (wantedName.length >= 8 && (text.includes(wantedName) || safeDecode(url).toLowerCase().includes(wantedName))) return true;
    return [...new URLSearchParams(part)].some(([param, sentValue]) =>
      param.toLowerCase() === wantedName || (FAMILY_PARAMS[family].test(param) && sentValue.toLowerCase() === wantedValue));
  }));
}

function cookieNames(header: string | null): string[] {
  return (header ?? "").split(";").map((pair) => pair.split("=")[0]!.trim().toLowerCase());
}

function queryOf(url: string): string {
  const at = url.indexOf("?");
  return at === -1 ? "" : url.slice(at + 1);
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
