/**
 * Hecho medido «aviso de consentimiento visible al entrar» para el informe (spec
 * `public-audit-v2-consent-notice-visibility.md`). Función pura: recibe las dos cargas iniciales con la sonda del
 * ejecutor y devuelve el valor publicable. Solo mide: no decide qué se acredita, resta ni topa.
 *
 * Reglas de consolidación de las dos cargas:
 * - Sin sonda en ninguna carga (bandera apagada): `undefined`, el informe no cambia.
 * - Una carga sin sonda o con lectura fallida: `undetermined` (sin discordancia).
 * - `yes` en una y `no` en la otra: `undetermined` con `loadsAgree: false`.
 * - `yes` en las dos: instante mayor, «sin desplazarse» solo si en las dos, opciones comunes.
 * - Coherencia con los demás detectores (mismo catálogo y vocabulario): si la sonda no vio aviso pero el detector de controles
 *   de la etapa localizó aceptar, rechazar o configurar con contexto de consentimiento, o el paso de rechazo localizó un control,
 *   o había un elemento superpuesto con texto de cookies o privacidad sin clasificar, el resultado es `undetermined`: nunca
 *   «no vimos ningún aviso» si algún detector vio señales. Con aviso visible, las opciones son la unión de ambos.
 * - Orden de las cookies: el de cada carga si coincide; si no, `undetermined`.
 */
import type {
  PublicAuditPublishedConsentNoticeV2,
  PublishedConsentNoticeOptionV2,
  PublishedConsentNoticeTrackingOrderV2,
} from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import { PUBLISHED_CONSENT_NOTICE_VERSION_V2 } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import { nonExemptCategoryOf } from "./public-audit-non-exempt-cookie-categories.js";
import type { TrackerCookieRecognizer } from "./privacy-tracker-catalog.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { readConsentStageControls } from "./public-audit-v2-consent-stage-control-reading.js";
import { COUNTED_CONSENT_CONTROL_KINDS } from "./public-audit-v2-consent-stage-types.js";
import type { PublicAuditV2NoticeProbe } from "./public-audit-v2-notice-probe-types.js";

type LoadReading =
  | { readonly visible: "undetermined" }
  | {
      readonly visible: "yes" | "no";
      readonly observedMs: number;
      readonly firstVisibleMs: number | null;
      readonly withoutScrolling: boolean | null;
      readonly options: readonly PublishedConsentNoticeOptionV2[];
      readonly trackingOrder: PublishedConsentNoticeTrackingOrderV2;
      readonly verified: boolean;
      readonly firstLayer: PublicAuditV2NoticeProbe["firstLayer"];
    };

export function publishConsentNotice(
  loads: readonly [PublicAuditV2BrowserObservation, PublicAuditV2BrowserObservation],
  recognizer: TrackerCookieRecognizer,
  rejectControlLocated = false,
): PublicAuditPublishedConsentNoticeV2 | undefined {
  const probes = loads.map(probeOf);
  if (probes.every((probe) => probe === undefined)) return undefined;
  const readings = loads.map((browser, index) => readLoad(browser, probes[index], recognizer));
  const result = consolidate(readings[0]!, readings[1]!);
  // El paso de rechazo localizó un control: no puede decirse que no había aviso.
  return result.visible === "no" && rejectControlLocated ? { ...UNDETERMINED(true) } : result;
}

function probeOf(browser: PublicAuditV2BrowserObservation): PublicAuditV2NoticeProbe | undefined {
  const capture = browser.consentStageCapture;
  return capture === undefined || !("snapshot" in capture) ? undefined : capture.noticeProbe;
}

function readLoad(
  browser: PublicAuditV2BrowserObservation,
  probe: PublicAuditV2NoticeProbe | undefined,
  recognizer: TrackerCookieRecognizer,
): LoadReading {
  if (probe === undefined || probe.status !== "read" || browser.status !== "observed") return { visible: "undetermined" };
  const site = browser.requestedHostname;
  const isTracking = (name: string, domain: string): boolean => {
    const classification = recognizer.classifyTrackerCookie(name, domain, site);
    return classification.recognized && nonExemptCategoryOf(classification.category) !== null;
  };
  const seenAt = new Map(probe.cookieFirstSeen.map((cookie) => [`${cookie.name}\u0000${cookie.domain}`, cookie.atMs]));
  // Una cookie de seguimiento que está en la observación pero la sonda no vio a tiempo se cuenta en el instante final.
  const trackingTimes = browser.cookies
    .filter((cookie) => isTracking(cookie.name, cookie.domain))
    .map((cookie) => seenAt.get(`${cookie.name}\u0000${cookie.domain}`) ?? probe.observedMs);
  const firstTracking = trackingTimes.length === 0 ? null : Math.min(...trackingTimes);
  const detected = detectorOptionsOf(browser);
  if (probe.firstVisibleMs === null && (probe.unclassifiedOverlay || detected.length > 0)) return { visible: "undetermined" };
  const visible = probe.firstVisibleMs === null ? "no" : "yes";
  // Único punto que decide las ausencias: sin la carga completa y verificada, «no visto» es «no se sabe».
  const verified = browser.egressUnverified !== true && browser.pageLoad === "complete";
  if (visible === "no" && !verified) return { visible: "undetermined" };
  const order = orderOf(firstTracking, probe.firstVisibleMs);
  return {
    visible,
    observedMs: probe.observedMs,
    firstVisibleMs: probe.firstVisibleMs,
    withoutScrolling: probe.withoutScrolling,
    options: NOTICE_OPTION_ORDER.filter((option) => probe.options.includes(option) || detected.includes(option)),
    trackingOrder: !verified && order === "no_tracking_cookies" ? "undetermined" : order,
    verified,
    firstLayer: probe.firstLayer,
  };
}

const NOTICE_OPTION_ORDER = ["accept", "reject", "configure", "pay"] as const;

/** Opciones que el detector de controles de la etapa (mismo vocabulario que el rechazo) localizó con contexto de consentimiento. */
function detectorOptionsOf(browser: PublicAuditV2BrowserObservation): PublishedConsentNoticeOptionV2[] {
  const capture = browser.consentStageCapture;
  if (capture === undefined || !("controlNodes" in capture)) return [];
  const { consentControls } = readConsentStageControls({ controlNodes: capture.controlNodes, viewport: null });
  const found = new Set<PublishedConsentNoticeOptionV2>();
  for (const kind of consentControls) {
    if (!(COUNTED_CONSENT_CONTROL_KINDS as readonly string[]).includes(kind)) continue;
    found.add(kind === "accept" ? "accept" : kind === "reject" ? "reject" : "configure");
  }
  return NOTICE_OPTION_ORDER.filter((option) => found.has(option));
}

function orderOf(firstTracking: number | null, firstVisible: number | null): PublishedConsentNoticeTrackingOrderV2 {
  if (firstTracking === null) return "no_tracking_cookies";
  if (firstVisible === null) return "tracking_without_notice";
  return firstTracking < firstVisible ? "tracking_before_notice" : "tracking_after_notice";
}

const UNDETERMINED = (loadsAgree: boolean): PublicAuditPublishedConsentNoticeV2 => ({
  version: PUBLISHED_CONSENT_NOTICE_VERSION_V2,
  visible: "undetermined",
  appearedAfterMs: null,
  observedMs: 0,
  visibleWithoutScrolling: null,
  options: [],
  trackingOrder: "undetermined",
  loadsAgree,
});

type ReadOrder = { readonly trackingOrder: PublishedConsentNoticeTrackingOrderV2; readonly verified: boolean };

/**
 * Si las cargas difieren y alguna no está completa, solo cuenta lo que se llegó a ver (primero en la completa): su «no
 * hay» nunca tapa una cookie vista en la otra. Dos completas que discrepan quedan sin determinar.
 */
function combinedOrder(first: ReadOrder, second: ReadOrder): PublishedConsentNoticeTrackingOrderV2 {
  if (first.trackingOrder === second.trackingOrder) return first.trackingOrder;
  if (first.verified && second.verified) return "undetermined";
  const seen = [first, second].filter((load) => load.trackingOrder.startsWith("tracking_"));
  const decisive = seen.length === 1 ? seen : seen.filter((load) => load.verified);
  return decisive[0]?.trackingOrder ?? "undetermined";
}

function consolidate(first: LoadReading, second: LoadReading): PublicAuditPublishedConsentNoticeV2 {
  if (first.visible === "undetermined" || second.visible === "undetermined") return UNDETERMINED(true);
  if (first.visible !== second.visible) return UNDETERMINED(false);
  const observedMs = Math.min(first.observedMs, second.observedMs);
  const trackingOrder = combinedOrder(first, second);
  if (first.visible === "no") {
    return { ...UNDETERMINED(true), visible: "no", observedMs, trackingOrder };
  }
  return {
    version: PUBLISHED_CONSENT_NOTICE_VERSION_V2,
    visible: "yes",
    appearedAfterMs: Math.max(first.firstVisibleMs ?? 0, second.firstVisibleMs ?? 0),
    observedMs,
    visibleWithoutScrolling: first.withoutScrolling === true && second.withoutScrolling === true,
    options: first.options.filter((option) => second.options.includes(option)),
    trackingOrder,
    loadsAgree: true,
    ...firstLayerOf(first, second),
  };
}

/** Las dos cargas deben coincidir: un rechazo o un «aceptar» que solo sale en una deja la lectura en duda. */
function firstLayerOf(
  first: Exclude<LoadReading, { visible: "undetermined" }>,
  second: Exclude<LoadReading, { visible: "undetermined" }>,
): Pick<PublicAuditPublishedConsentNoticeV2, "firstLayer"> {
  const [a, b] = [first.firstLayer, second.firstLayer];
  if (a === undefined || b === undefined) return {};
  const agree = a.rejection === b.rejection && a.substitute === b.substitute && first.options.includes("accept") === second.options.includes("accept");
  // Un «rechazar» visto en cualquiera de las dos cargas impide afirmar que no lo hay.
  const rejectSeen = first.options.includes("reject") || second.options.includes("reject");
  const rejection = agree && !(a.rejection === "none" && rejectSeen) ? a.rejection : "unclear";
  return { firstLayer: {
    // «No ofrece rechazar» es una ausencia: sin las dos cargas completas y verificadas, la capa no consta leída.
    readComplete: a.readComplete && b.readComplete && (rejection !== "none" || (first.verified && second.verified)),
    rejection,
    ...(agree && a.substitute !== undefined ? { substitute: a.substitute } : {}),
    acknowledgeOnly: a.acknowledgeOnly && b.acknowledgeOnly,
    // Basta que una carga lo lea: es texto del aviso, y ante la duda no concluye.
    ...(agree && a.rejection === "clear" && (a.onlyNecessaryContradicted === true || b.onlyNecessaryContradicted === true)
      ? { onlyNecessaryContradicted: true as const } : {}),
  } };
}

/** Con aviso en las dos cargas, en una las cookies de seguimiento lo precedieron y en la otra no (dictamen 45). */
export function consentNoticeOrderDiscordantBefore(
  loads: readonly [PublicAuditV2BrowserObservation, PublicAuditV2BrowserObservation],
  recognizer: TrackerCookieRecognizer,
): boolean {
  const [first, second] = loads.map((browser) => readLoad(browser, probeOf(browser), recognizer));
  return first!.visible === "yes" && second!.visible === "yes" && first!.trackingOrder !== second!.trackingOrder &&
    [first!.trackingOrder, second!.trackingOrder].includes("tracking_before_notice");
}
