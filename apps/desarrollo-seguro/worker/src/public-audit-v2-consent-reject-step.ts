import type { CDPSession } from "playwright";
import { executePublicAuditConsentControlActionV1 } from "./public-audit-consent-control-action-v1.js";
import { capturePublicAuditConsentUiV1 } from "./public-audit-consent-ui-capture-v1.js";
import {
  DEFAULT_QUIET_MAX_WAIT_MS,
  DEFAULT_QUIET_WINDOW_MS,
  type PublicAuditV2AfterObserve,
  type PublicAuditV2AfterObserveContext,
} from "./public-audit-v2-browser-observation.js";
import type {
  PublicAuditV2AfterReject,
  PublicAuditV2BrowserPageLoad,
} from "./public-audit-v2-browser-observation-types.js";
import { PageLoadWatch } from "./public-audit-v2-browser-page-load-watch.js";
import { projectCookies, readWebStorage } from "./public-audit-v2-browser-state-readers.js";
import { locatePublicAuditV2RejectControl } from "./public-audit-v2-consent-reject-locator.js";

/**
 * Paso posterior al rechazo del consentimiento. Es el único módulo de V2 que hace clic: captura el árbol de
 * accesibilidad, localiza el control de rechazo de forma determinista, hace un único clic (la acción V1 lo revalida),
 * espera a que la página se calme y vuelve a leer cookies, almacenamiento y peticiones de terceros posteriores al clic.
 * Nunca devuelve textos de la página, URL ni valores: solo estados cerrados y proyecciones de metadatos.
 */

/** Intención única admitida por la acción V1: el control elegido debe ser de rechazo. */
const REJECT_INTENT = "reject_consent";

/** Fábrica inyectable en el entrypoint: crea el paso posterior al rechazo para una observación. */
export function createPublicAuditV2RejectAfterObserve(now: () => Date = () => new Date()): PublicAuditV2AfterObserve {
  return (context) => runRejectStep(context, now);
}

async function runRejectStep(context: PublicAuditV2AfterObserveContext, now: () => Date): Promise<PublicAuditV2AfterReject> {
  const deadline = performance.now() + context.remainingMs;
  let session: CDPSession;
  try {
    session = await context.context.newCDPSession(context.page);
  } catch {
    return { status: "capture_failed" };
  }
  try {
    return await rejectAndRead(context, session, deadline, now);
  } finally {
    await session.detach().catch(() => undefined);
  }
}

async function rejectAndRead(
  context: PublicAuditV2AfterObserveContext,
  session: CDPSession,
  deadline: number,
  now: () => Date,
): Promise<PublicAuditV2AfterReject> {
  const { page, signal } = context;
  const capture = await capturePublicAuditConsentUiV1({ page, session, includeDomIds: true });
  if (capture.status !== "complete") return { status: "capture_failed" };

  const location = locatePublicAuditV2RejectControl(capture.nodes);
  if (location.status === "not_found") return { status: "control_not_found" };
  if (location.status === "ambiguous") return { status: "control_ambiguous" };
  const node = capture.nodes[location.nodeIndex];
  if (node === undefined) return { status: "capture_failed" };

  const remainingMs = deadline - performance.now();
  if (remainingMs <= 0 || signal.aborted) return { status: "reading_failed" };

  // El vigilante se crea antes del clic para contar las peticiones que el clic dispara. La página se da por cargada
  // justo después de un clic aplicado, porque un banner puede cerrarse sin navegar y `load` no llegaría.
  const watch = new PageLoadWatch({
    budgetMs: remainingMs,
    quietWindowMs: DEFAULT_QUIET_WINDOW_MS,
    quietMaxWaitMs: DEFAULT_QUIET_MAX_WAIT_MS,
    signal,
  });
  watch.attach(page);
  try {
    // Limitación: el índice es el tamaño del tracker antes del clic. Si una petición anterior se retira después
    // (bloqueo tardío), el corte puede desplazarse una posición.
    const clickIndex = context.tracker.entries().length;
    const action = await executePublicAuditConsentControlActionV1({
      page,
      currentCapture: capture,
      selection: { intent: REJECT_INTENT, role: location.role, label: node.text, nodeIndex: location.nodeIndex },
      allowedIntents: [REJECT_INTENT],
      expectedPhase: "before_consent",
      captureCurrent: () => capturePublicAuditConsentUiV1({ page, session }),
      signal,
    });
    if (action.status === "not_applied") return { status: "click_not_applied" };
    if (action.status === "uncertain") return { status: "click_uncertain" };

    watch.markLoaded();
    const loadOutcome = await watch.waitForLoad();
    if (loadOutcome !== "loaded") return { status: "reading_failed" };
    const quiet = await watch.waitForQuiet();
    return await readAfterClick(context, watch, quiet, clickIndex, now);
  } catch {
    // Parada de la observación durante la espera o lectura: el clic pudo ocurrir, pero no hay lectura válida.
    return { status: "reading_failed" };
  } finally {
    watch.dispose();
  }
}

async function readAfterClick(
  context: PublicAuditV2AfterObserveContext,
  watch: PageLoadWatch,
  quiet: "complete" | "incomplete",
  clickIndex: number,
  now: () => Date,
): Promise<PublicAuditV2AfterReject> {
  const { tracker, counter, page } = context;
  await tracker.settleByteCounts();
  if (context.signal.aborted || tracker.overflowed || tracker.readFailed) return { status: "reading_failed" };
  try {
    const cookies = projectCookies(await context.context.cookies(), counter);
    const webStorage = await readWebStorage(page, counter);
    if (tracker.overflowed || tracker.readFailed) return { status: "reading_failed" };
    const pageLoad: PublicAuditV2BrowserPageLoad = quiet === "complete" ? "complete" : "incomplete";
    return {
      status: "applied",
      observedAt: now().toISOString(),
      cookies,
      webStorage,
      thirdPartyRequests: tracker.entries().slice(clickIndex),
      pageLoad,
      pendingRequestCount: pageLoad === "complete" ? 0 : watch.pendingRequestCount,
    };
  } catch {
    return { status: "reading_failed" };
  }
}
