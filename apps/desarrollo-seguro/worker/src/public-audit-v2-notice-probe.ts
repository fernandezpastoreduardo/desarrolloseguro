/**
 * Sonda pasiva de aviso de consentimiento visible (spec `public-audit-v2-consent-notice-visibility.md`), tras la bandera
 * `DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED`. Se instala antes de navegar y no interactúa con la página: observa el DOM
 * renderizado (todos los marcos, shadow DOM abierto) y las cookies mientras la página carga, y al terminar entrega
 * un resumen cerrado (`PublicAuditV2NoticeProbe`). Un fallo de lectura no falla la observación: devuelve `status: "failed"`.
 */
import type { BrowserContext, Frame, Page } from "playwright";
import { CMP_SIGNATURE_CATALOG } from "./public-audit-v2-cmp-signature-catalog.js";
import { NOTICE_CONSENT_ATTRIBUTE_PATTERN } from "./public-audit-v2-notice-vocabulary.js";
import { PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS } from "./public-audit-v2-consent-reject-vocabulary.js";
import { ONLY_NECESSARY_CONTRADICTION_PATTERN } from "./public-audit-v2-consent-equivalent-option.js";
import { REJECT_ID_CONTRADICTION_PATTERN } from "./public-audit-v2-consent-reject-visible-text.js";
import { noticeFirstLayerOf, noticeProbeOptionsOf } from "./public-audit-v2-notice-probe-options.js";
import { buildNoticeProbeScript, NOTICE_PROBE_KEY } from "./public-audit-v2-notice-probe-script.js";
import {
  MAX_NOTICE_PROBE_COOKIES,
  MAX_NOTICE_PROBE_MS,
  MAX_NOTICE_PROBE_NAME_CHARS,
  type NoticeProbeCookieSeen,
  type PublicAuditV2NoticeProbe,
} from "./public-audit-v2-notice-probe-types.js";

const COOKIE_POLL_MS = 150;

type FrameReading = {
  isTop: boolean;
  firstAt: number | null;
  inView: boolean | null;
  texts: string[];
  overlay: boolean;
  frameFirstAt: number | null;
  frameTexts: string[];
  truncated: boolean;
  framed: boolean;
  rejectId: boolean;
  contradicted: boolean;
};

export type ConsentNoticeProbe = {
  /** Detiene el sondeo de cookies y entrega el resumen. No lanza. */
  finish(page: Page): Promise<PublicAuditV2NoticeProbe>;
  /** Detiene el sondeo sin leer (rutas de error). */
  dispose(): void;
};

/** Instala la sonda. Llamar justo antes de la navegación: el reloj de la sonda empieza aquí. */
export async function startConsentNoticeProbe(context: BrowserContext, now: () => number = Date.now): Promise<ConsentNoticeProbe> {
  await context.addInitScript({
    content: buildNoticeProbeScript({
      containerIds: CMP_SIGNATURE_CATALOG.flatMap((entry) => entry.containers.map((container) => container.domId.toLowerCase())),
      attributePattern: NOTICE_CONSENT_ATTRIBUTE_PATTERN.source,
      rejectIds: PUBLIC_AUDIT_V2_REJECT_CONTROL_DOM_IDS,
      rejectIdContradictionPattern: REJECT_ID_CONTRADICTION_PATTERN,
      onlyNecessaryContradictionPattern: ONLY_NECESSARY_CONTRADICTION_PATTERN,
    }),
  });
  const startedAt = now();
  const seen = new Map<string, NoticeProbeCookieSeen>();
  let inFlight = false;
  const sweep = async (): Promise<void> => {
    if (inFlight) return;
    inFlight = true;
    try {
      const at = clampMs(now() - startedAt);
      for (const cookie of await context.cookies()) {
        const key = `${cookie.name}\u0000${cookie.domain}`;
        if (!seen.has(key) && seen.size < MAX_NOTICE_PROBE_COOKIES && cookie.name.length <= MAX_NOTICE_PROBE_NAME_CHARS) {
          seen.set(key, { name: cookie.name, domain: cookie.domain, atMs: at });
        }
      }
    } catch {
      // Un fallo puntual de lectura de cookies no invalida la sonda: la siguiente vuelta lo reintenta.
    } finally {
      inFlight = false;
    }
  };
  const timer = setInterval(() => void sweep(), COOKIE_POLL_MS);
  const dispose = (): void => clearInterval(timer);
  return {
    dispose,
    async finish(page) {
      dispose();
      await sweep();
      const cookieFirstSeen = [...seen.values()];
      const observedMs = clampMs(now() - startedAt);
      try {
        return await summarize(page, startedAt, observedMs, cookieFirstSeen);
      } catch {
        return { status: "failed", observedMs, firstVisibleMs: null, withoutScrolling: null, options: [], unclassifiedOverlay: false, cookieFirstSeen };
      }
    },
  };
}

async function summarize(
  page: Page,
  startedAt: number,
  observedMs: number,
  cookieFirstSeen: NoticeProbeCookieSeen[],
): Promise<PublicAuditV2NoticeProbe> {
  const main = page.mainFrame();
  const readings = new Map<Frame, FrameReading>();
  for (const frame of page.frames()) {
    const reading = await readFrame(frame);
    if (reading !== null) readings.set(frame, reading);
  }
  const mainReading = readings.get(main);
  if (mainReading === undefined) throw new Error("notice_probe_main_unreadable");

  let firstAt = mainReading.firstAt;
  let inView = mainReading.inView;
  const texts = [...mainReading.texts];
  let rejectDomId = mainReading.rejectId;
  let contradicted = mainReading.contradicted;
  let truncated = mainReading.truncated;
  let frameRead = false;
  for (const [frame, reading] of readings) {
    if (frame === main || reading.frameFirstAt === null) continue;
    const view = await iframeVisibility(frame);
    if (view === null) continue;
    texts.push(...reading.frameTexts);
    frameRead = true;
    truncated ||= reading.truncated;
    rejectDomId ||= reading.rejectId;
    contradicted ||= reading.contradicted;
    if (firstAt === null || reading.frameFirstAt < firstAt) {
      firstAt = reading.frameFirstAt;
      inView = view.inView;
    }
  }
  return {
    status: "read",
    observedMs,
    firstVisibleMs: firstAt === null ? null : clampMs(firstAt - startedAt),
    withoutScrolling: firstAt === null ? null : inView === true,
    options: firstAt === null ? [] : noticeProbeOptionsOf(texts),
    unclassifiedOverlay: firstAt === null && mainReading.overlay,
    cookieFirstSeen,
    // Entero: sin recorte de controles y, si el aviso vive en un marco, con ese marco leído.
    ...(firstAt === null ? {} : { firstLayer: noticeFirstLayerOf(texts, {
      readComplete: !truncated && (!mainReading.framed || frameRead), rejectDomId,
      onlyNecessaryContradicted: contradicted,
    }) }),
  };
}

async function readFrame(frame: Frame): Promise<FrameReading | null> {
  try {
    return await frame.evaluate((key) => {
      const probe = (window as unknown as Record<symbol, { scanNow(): void; read(): unknown }>)[Symbol.for(key)];
      if (probe === undefined) return null;
      probe.scanNow();
      return probe.read() as FrameReading;
    }, NOTICE_PROBE_KEY);
  } catch {
    return null;
  }
}

/** Visibilidad del elemento `iframe` de un marco en su documento padre, medida con la misma función que la sonda. */
async function iframeVisibility(frame: Frame): Promise<{ inView: boolean } | null> {
  const parent = frame.parentFrame();
  const handle = await frame.frameElement().catch(() => null);
  if (parent === null || handle === null) return null;
  try {
    return await parent.evaluate(([element, key]) => {
      const probe = (window as unknown as Record<symbol, { visInfo(el: Element): { inView: boolean } | null }>)[Symbol.for(key as string)];
      return probe === undefined ? null : probe.visInfo(element as Element);
    }, [handle, NOTICE_PROBE_KEY] as const);
  } catch {
    return null;
  } finally {
    await handle.dispose().catch(() => undefined);
  }
}

function clampMs(value: number): number {
  return Math.min(MAX_NOTICE_PROBE_MS, Math.max(0, Math.round(value)));
}
