// Lectura de señales de Didomi en la página y en la red (especificación:
// agentic-guidelines/desarrollo-seguro/didomi-procedure-custom-domains-v1.md, secciones 1, 2 y 8).
// Solo lee presencia de objetos y nombres de cookie: nunca valores de cookie ni contenido de la configuración.

import type { BrowserContext, Page, Response } from "playwright";
import {
  DIDOMI_SIGNAL_COOKIE_NAMES,
  type DidomiSignalObservation,
} from "./privacy-didomi-detection.js";
import { classifyDidomiSdkOrigin, type DidomiSdkOriginKind } from "./privacy-didomi-sdk-origin.js";

export interface DidomiPageProbe {
  readonly sdkGlobal: boolean;
  readonly configObject: boolean;
  // Heurística provisional: la cola didomiOnReady existe, el SDK está y la cola está vacía (callbacks ejecutados).
  readonly sdkEventFired: boolean;
}

export interface DidomiResponseRecord {
  readonly url: string;
  readonly initiator: string;
  readonly responseStatus: number;
  readonly capturedAt: string;
  readonly sdkOrigin: DidomiSdkOriginKind;
}

const MAX_RECORDED_DIDOMI_RESPONSES = 50;

export async function readDidomiPageProbe(page: Page): Promise<DidomiPageProbe> {
  return page.evaluate(() => {
    const w = window as unknown as { Didomi?: unknown; didomiConfig?: unknown; didomiOnReady?: unknown };
    const sdkGlobal = w.Didomi !== undefined;
    return {
      sdkGlobal,
      configObject: typeof w.didomiConfig === "object" && w.didomiConfig !== null,
      sdkEventFired: sdkGlobal && Array.isArray(w.didomiOnReady) && w.didomiOnReady.length === 0,
    };
  });
}

// Convierte la lectura de la página en señales de tipo distinto (sin marca de sesión: la pone el orquestador).
export function interpretDidomiProbe(probe: DidomiPageProbe): DidomiSignalObservation[] {
  const signals: DidomiSignalObservation[] = [];
  if (probe.sdkGlobal) signals.push({ kind: "sdk_global" });
  if (probe.sdkEventFired && probe.sdkGlobal) signals.push({ kind: "sdk_event" });
  if (probe.configObject) signals.push({ kind: "config_object" });
  return signals;
}

// Cookies del catálogo que aparecen tras la lectura base. Si el SDK ya estaba inicializado
// en la base, no se puede afirmar el orden: la cookie no cuenta como creada tras init.
export function cookieSignalsCreatedAfterInit(input: {
  readonly baselineNames: readonly string[];
  readonly currentNames: readonly string[];
  readonly sdkInitAtBaseline: boolean;
}): DidomiSignalObservation[] {
  const baseline = new Set(input.baselineNames);
  const catalog = DIDOMI_SIGNAL_COOKIE_NAMES as readonly string[];
  const created = new Set(input.currentNames.filter((name) => !baseline.has(name) && catalog.includes(name)));
  return [...created].map((cookieName) => ({
    kind: "cookie_created_after_init",
    afterSdkInit: !input.sdkInitAtBaseline,
    cookieName,
  }));
}

export async function readCookieNames(context: BrowserContext, pageUrl: string): Promise<string[]> {
  const cookies = await context.cookies(pageUrl);
  return cookies.map((cookie) => cookie.name);
}

// Una respuesta es candidata si viene de Didomi o de un dominio propio con «didomi» en la ruta.
export function classifyDidomiResponseUrl(url: string, pageHost: string | undefined): DidomiSdkOriginKind | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const origin = classifyDidomiSdkOrigin({ sdkHost: parsed.hostname, pageHost });
  if (origin === "didomi_host") return origin;
  if (origin === "first_party_custom_domain" && /didomi/iu.test(parsed.pathname)) return origin;
  return null;
}

// Solo origen + ruta: sin query, fragmento ni credenciales (pueden llevar identificadores o tokens).
// Devuelve null si no es http(s); el llamador deja "" y la evidencia lo rechaza con missing_field.
export function sanitizeUrlForEvidence(raw: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  return `${parsed.origin}${parsed.pathname}`;
}

// Registra respuestas candidatas durante la navegación. Sin contenido: URL saneada, iniciador, estado y fecha.
export function attachDidomiResponseRecorder(page: Page, pageHost: string | null): DidomiResponseRecord[] {
  const records: DidomiResponseRecord[] = [];
  // null (host de página desconocido) se trata como undefined: la clasificación devuelve null y no se registra.
  const knownPageHost = pageHost ?? undefined;
  page.on("response", (response: Response) => {
    if (records.length >= MAX_RECORDED_DIDOMI_RESPONSES) return;
    const rawUrl = response.url();
    const sdkOrigin = classifyDidomiResponseUrl(rawUrl, knownPageHost);
    if (sdkOrigin === null) return;
    records.push({
      url: sanitizeUrlForEvidence(rawUrl) ?? "",
      initiator: sanitizeUrlForEvidence(frameUrlOf(response)) ?? "",
      responseStatus: response.status(),
      capturedAt: new Date().toISOString(),
      sdkOrigin,
    });
  });
  return records;
}

function frameUrlOf(response: Response): string {
  try {
    return response.request().frame()?.url() ?? "";
  } catch {
    return "";
  }
}
