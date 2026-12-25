/**
 * Captura en el ejecutor de lo necesario para valorar preferencias (CLAVES, punto 2). Lee valores solo de las claves cuyo
 * nombre es candidato, los pasa en memoria a `assessPreferenceKeys` y devuelve solo nombres, dominios y códigos. También
 * recoge en memoria lo enviado en las peticiones de la carga para contrastarlo. Nada de esto se guarda ni se publica.
 */
import type { Cookie, Page, Request } from "playwright";
import type { PublicAuditV2BrowserWebStorageEntry } from "./public-audit-v2-browser-observation-types.js";
import { hostBelongsToDomain, normalizeCookieDomain } from "./privacy-tracker-host-match.js";
import type { PreferenceKeyFinding } from "./public-audit-v2-preference-key-contract.js";
import {
  assessPreferenceKeys,
  preferenceFamilyOf,
  type PreferenceKeyReading,
  type PreferenceVisibleState,
  type SentPayloads,
} from "./public-audit-v2-preference-keys.js";

const MAX_PAYLOADS = 600;
const MAX_PAYLOAD_CHARS = 16_384;
/** Un valor más largo no es una preferencia: se recorta a vacío y no pasa la lista cerrada. */
const MAX_VALUE_CHARS = 64;
const MILLISECONDS_PER_DAY = 86_400_000;

/** Recoge URL, cuerpo y cabeceras de todas las peticiones de la carga. Si algo no cabe, el contraste queda incompleto. */
export class SentPayloadRecorder {
  private readonly pending: Promise<SentPayloads["payloads"][number] | null>[] = [];
  private complete = true;

  constructor(private readonly siteHostname: string) {}

  attach(page: Page): void {
    page.on("request", (request) => this.record(request));
  }

  async snapshot(): Promise<SentPayloads> {
    const read = await Promise.all(this.pending);
    const payloads = read.filter((payload) => payload !== null);
    return { complete: this.complete && payloads.length === read.length, payloads };
  }

  private record(request: Request): void {
    const url = request.url();
    const body = request.postData();
    if (this.pending.length >= MAX_PAYLOADS || url.length > MAX_PAYLOAD_CHARS || (body?.length ?? 0) > MAX_PAYLOAD_CHARS) {
      this.complete = false;
      return;
    }
    // `allHeaders` incluye la cabecera Cookie. Si no se puede leer, esa petición deja el contraste incompleto.
    this.pending.push(request.allHeaders().then((headers) => {
      const hostname = new URL(url).hostname;
      return {
        url,
        body,
        cookieHeader: headers.cookie ?? null,
        headerNames: Object.keys(headers),
        firstParty: hostname !== "" && hostBelongsToDomain(hostname, this.siteHostname),
      };
    }).catch(() => null));
  }
}

export async function collectPreferenceKeys(input: {
  page: Page;
  cookies: readonly Cookie[];
  /** Claves ya enumeradas por la observación; solo se leen las del host de la página principal. */
  webStorage: readonly PublicAuditV2BrowserWebStorageEntry[];
  sent: SentPayloads;
  siteHostname: string;
  now?: () => number;
}): Promise<PreferenceKeyFinding[]> {
  const now = (input.now ?? Date.now)();
  const cookies = input.cookies.flatMap((cookie): PreferenceKeyReading[] => {
    const domain = normalizeCookieDomain(cookie.domain);
    if (domain === null || preferenceFamilyOf(cookie.name) === null) return [];
    const lifetimeDays = typeof cookie.expires !== "number" || cookie.expires === -1
      ? null
      : (cookie.expires * 1000 - now) / MILLISECONDS_PER_DAY;
    return [{ source: "cookie", name: cookie.name, domain, value: bounded(cookie.value), lifetimeDays }];
  });
  const storage = await readStorageValues(input.page, input.webStorage);
  const visible = await readVisibleState(input.page);
  return assessPreferenceKeys([...cookies, ...storage], visible, input.sent, input.siteHostname);
}

function bounded(value: string): string {
  return value.length > MAX_VALUE_CHARS ? "" : value;
}

async function readStorageValues(
  page: Page,
  entries: readonly PublicAuditV2BrowserWebStorageEntry[],
): Promise<PreferenceKeyReading[]> {
  const hostname = new URL(page.url()).hostname;
  const names = entries
    .filter((entry) => entry.storageKind !== "indexed_db" && entry.hostname === hostname)
    .filter((entry) => preferenceFamilyOf(entry.keyName) !== null)
    .map((entry) => ({ source: entry.storageKind as "local_storage" | "session_storage", name: entry.keyName }));
  if (names.length === 0) return [];
  const values = await page.evaluate(({ names: wanted, limit }) => wanted.map(({ source, name }) => {
    const value = (source === "local_storage" ? localStorage : sessionStorage).getItem(name) ?? "";
    return { source, name, value: value.length > limit ? "" : value };
  }), { names, limit: MAX_VALUE_CHARS });
  return values.map((entry) => ({ ...entry, domain: hostname, lifetimeDays: null }));
}

/** Lo visible con lo que se compara la preferencia: idioma del documento, marcas de tema y control de tema. */
async function readVisibleState(page: Page): Promise<PreferenceVisibleState> {
  return page.evaluate(() => {
    const roots = [document.documentElement, document.body].filter((element) => element !== null);
    const attributes = ["data-theme", "data-bs-theme", "data-color-mode", "data-color-scheme", "data-mode"];
    const themeMarkers = roots.flatMap((element) => [
      ...Array.from(element.classList),
      ...attributes.map((name) => element.getAttribute(name) ?? ""),
    ]).filter((marker) => marker !== "").map((marker) => marker.toLowerCase()).slice(0, 64);
    const themeControl = Array.from(document.querySelectorAll<HTMLElement>("button, a, [role='button'], [role='switch']"))
      .some((element) => element.getClientRects().length > 0 && /\b(?:theme|dark|light|tema|oscuro|claro)\b/iu.test(
        `${element.getAttribute("aria-label") ?? ""} ${element.getAttribute("title") ?? ""} ${element.textContent ?? ""}`,
      ));
    return { documentLanguage: document.documentElement.lang, themeMarkers, themeControl };
  });
}
