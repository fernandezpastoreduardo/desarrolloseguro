/**
 * Paso de evidencia de captura a las reglas de rastreadores (Adobe Analytics y Microsoft Ads UET/ID sync).
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-capture-wiring.md
 *
 * Reconstruye, a partir del evento ya saneado, una URL sintética con los nombres presentes (valor de
 * marcador `1`) y la pasa a las reglas aprobadas, que no se modifican. Nunca publica valores.
 * Con el flag apagado devuelve lista vacía. Nunca lanza.
 */

import { classifyAdobeAnalyticsRequest, type AdobeAnalyticsClassification } from "./privacy-tracker-adobe-analytics.js";
import { classifyMicrosoftAdsIdSyncRequest, type MicrosoftAdsIdSyncClassification } from "./privacy-tracker-microsoft-ads-id-sync.js";
import { TRACKER_CAPTURE_ENABLED_BY_DEFAULT } from "./privacy-tracker-query-params.js";

export type TrackerRecognitionEvent = {
  phaseAtStart: string;
  url: string;
  hostname: string;
  trackerQueryParams?: readonly string[] | null;
};

export type TrackerRecognition = {
  phaseAtStart: string;
  hostname: string;
  adobeAnalytics: AdobeAnalyticsClassification | null;
  microsoftAds: MicrosoftAdsIdSyncClassification | null;
};

export type TrackerRecognitionOptions = { enabled?: boolean };

/** Devuelve las clasificaciones de los eventos con alguna regla reconocida. Sin flag, lista vacía. */
export function recognizeTrackerRequests(
  events: readonly TrackerRecognitionEvent[],
  options: TrackerRecognitionOptions = {},
): TrackerRecognition[] {
  if (!(options.enabled ?? TRACKER_CAPTURE_ENABLED_BY_DEFAULT)) return [];
  const recognitions: TrackerRecognition[] = [];
  for (const event of events) {
    const syntheticUrl = syntheticRecognitionUrl(event);
    if (syntheticUrl === null) continue;
    const adobeAnalytics = classifyAdobeAnalyticsRequest(syntheticUrl);
    const microsoftAds = classifyMicrosoftAdsIdSyncRequest(syntheticUrl);
    if (adobeAnalytics === null && microsoftAds === null) continue;
    recognitions.push({ phaseAtStart: event.phaseAtStart, hostname: event.hostname, adobeAnalytics, microsoftAds });
  }
  return recognitions;
}

/** URL sintética: origen y ruta saneados más un marcador por cada nombre presente. Null si no es válida. */
function syntheticRecognitionUrl(event: TrackerRecognitionEvent): string | null {
  const names = event.trackerQueryParams ?? [];
  if (names.length === 0) return null;
  try {
    const url = new URL(event.url);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.search = names.map((name) => `${encodeURIComponent(name)}=1`).join("&");
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}
