/**
 * Selector puro de enlaces candidatos a la política de cookies (CP2, R6 y Q9 de la spec public-audit-v2-cookie-policy-evidence).
 *
 * Recibe enlaces ya resueltos a URL absoluta, con su ubicación en la página, y devuelve como mucho uno:
 * prioridad 1 = declaración del CMP reconocido (URL oficial inyectada), 2 = enlace con «cookies» en aviso o pie
 * del mismo sitio, 3 = cualquier otro candidato del mismo sitio. En empate gana el primero del documento y se
 * anota cuántos otros candidatos había. No hace red ni conserva el texto de los enlaces.
 */
import type { RecognizedCmp } from "./public-audit-v2-cookie-policy-cmp-registry.js";

export type PolicyLinkLocation = "notice" | "footer" | "other";

export type PolicyPageLink = {
  /** URL absoluta del enlace (sin resolver aquí). */
  readonly href: string;
  /** Texto visible del enlace. Solo se usa para decidir si es candidato. */
  readonly text: string;
  readonly location: PolicyLinkLocation;
};

export type PolicyLinkPriority = 1 | 2 | 3;

export type PolicyLinkSelection =
  | {
      readonly status: "selected";
      readonly url: string;
      readonly priority: PolicyLinkPriority;
      /** True si había más de un candidato con la misma prioridad (desempate por orden del documento). */
      readonly tieBreak: boolean;
      /** Número de candidatos distintos del elegido. */
      readonly otherCandidatesCount: number;
      /** No había enlace de cookies: es el de privacidad, y solo vale si su texto habla de cookies (CLAVES). */
      readonly privacyLink?: true;
    }
  | { readonly status: "none" };

export type PolicyLinkSelectionInput = {
  /** Nombre de host del sitio auditado, en minúsculas. */
  readonly siteHostname: string;
  readonly recognizedCmps: readonly RecognizedCmp[];
  readonly links: readonly PolicyPageLink[];
};

type CandidateLink = { readonly url: string; readonly priority: PolicyLinkPriority };

const COOKIES_TOKEN = "cookies";
const PRIVACY_TOKENS = /privacidad|privacy|privacitat|pribatutasun|privacidade/iu;

/** Elige el enlace de política de cookies según la prioridad de Q9. */
export function selectCookiePolicyLink(input: PolicyLinkSelectionInput): PolicyLinkSelection {
  const cmpHostnames = new Set(input.recognizedCmps.map((cmp) => cmp.hostname));
  const cookieCandidates = collectCandidates(input, cmpHostnames, mentionsCookies);
  const privacyLink = cookieCandidates.length === 0;
  // Sin enlace de cookies se sigue el de privacidad del propio sitio (aviso o pie antes que otros).
  const candidates = privacyLink ? collectCandidates(input, new Set(), mentionsPrivacy) : cookieCandidates;
  if (candidates.length === 0) return { status: "none" };

  const best = Math.min(...candidates.map((candidate) => candidate.priority)) as PolicyLinkPriority;
  const bestCandidates = candidates.filter((candidate) => candidate.priority === best);
  const chosen = bestCandidates[0];
  return {
    status: "selected",
    url: chosen.url,
    priority: best,
    tieBreak: bestCandidates.length > 1,
    otherCandidatesCount: candidates.length - 1,
    ...(privacyLink ? { privacyLink: true as const } : {}),
  };
}

function collectCandidates(
  input: PolicyLinkSelectionInput,
  cmpHostnames: ReadonlySet<string>,
  mentions: (text: string, url: URL) => boolean,
): CandidateLink[] {
  const candidates: CandidateLink[] = [];
  for (const link of input.links) {
    const url = parseHttpsUrl(link.href);
    if (url === null) continue;
    if (!mentions(link.text, url)) continue;
    const priority = priorityOf(url.hostname, link.location, input.siteHostname, cmpHostnames);
    if (priority === null) continue;
    candidates.push({ url: url.href, priority });
  }
  return candidates;
}

function priorityOf(
  hostname: string,
  location: PolicyLinkLocation,
  siteHostname: string,
  cmpHostnames: ReadonlySet<string>,
): PolicyLinkPriority | null {
  if (cmpHostnames.has(hostname)) return 1;
  if (hostname !== siteHostname.toLowerCase()) return null;
  return location === "notice" || location === "footer" ? 2 : 3;
}

function mentionsCookies(text: string, url: URL): boolean {
  return text.toLowerCase().includes(COOKIES_TOKEN) || url.pathname.toLowerCase().includes(COOKIES_TOKEN);
}

function mentionsPrivacy(text: string, url: URL): boolean {
  return PRIVACY_TOKENS.test(text) || PRIVACY_TOKENS.test(url.pathname);
}

function parseHttpsUrl(href: string): URL | null {
  try {
    const url = new URL(href);
    return url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
