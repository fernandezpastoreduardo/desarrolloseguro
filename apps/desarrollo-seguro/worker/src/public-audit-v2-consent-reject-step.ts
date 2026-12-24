import type { CDPSession } from "playwright";
import { executePublicAuditConsentControlActionV1 } from "./public-audit-consent-control-action-v1.js";
import {
  capturePublicAuditConsentUiV1,
  type PublicAuditConsentUiCaptureV1,
} from "./public-audit-consent-ui-capture-v1.js";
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
import { locatePublicAuditV2RejectControl, type PublicAuditV2RejectControlLocation } from "./public-audit-v2-consent-reject-locator.js";
import { isPublicAuditV2ControlShown } from "./public-audit-v2-consent-reject-visibility.js";
import { createDivAwareConsentControlPage } from "./public-audit-v2-div-control-page.js";
import {
  validateConsentLunaRejectProposal,
  type PublicAuditV2ConsentLunaInterpreter,
} from "./public-audit-v2-consent-luna-fallback.js";
import { processConsentLunaBudget, type ConsentLunaBudget } from "./public-audit-v2-consent-luna-limits.js";
import { findConsentContainerOpeners } from "./public-audit-v2-consent-opener.js";
import { readDivRejectControlTargets, type DivRejectControlTarget } from "./public-audit-v2-div-control-reader.js";

/**
 * Paso posterior al rechazo del consentimiento. Es el único módulo de V2 que hace clic: captura el árbol de
 * accesibilidad, localiza el control de rechazo de forma determinista, hace un único clic (la acción V1 lo revalida),
 * espera a que la página se calme y vuelve a leer cookies, almacenamiento y peticiones de terceros posteriores al clic.
 * Nunca devuelve textos de la página, URL ni valores: solo estados cerrados y proyecciones de metadatos.
 */

/** Intención única admitida por la acción V1: el control elegido debe ser de rechazo. */
const REJECT_INTENT = "reject_consent";

/**
 * Captura del paso de rechazo: sin captura de pantalla y solo con botones y enlaces. El banner puede llegar tarde en
 * el árbol de accesibilidad de páginas grandes; con la proyección estándar su límite de 256 nodos lo ocultaba.
 */
const REJECT_CAPTURE_OPTIONS = {
  includeDomIds: true,
  includeScreenshot: false,
  projection: "reject_controls",
} as const;

/**
 * Opciones de captura del paso. Con el localizador v2 se pide además la medición de visibilidad de botones y enlaces
 * (`includeMeasures`); con la bandera apagada la captura es exactamente la de siempre, sin medición.
 */
function rejectCaptureOptions(settings: RejectStepSettings): typeof REJECT_CAPTURE_OPTIONS & { includeMeasures?: true } {
  return settings.locatorV2 ? { ...REJECT_CAPTURE_OPTIONS, includeMeasures: true } : REJECT_CAPTURE_OPTIONS;
}

/** Diagnóstico seguro de una captura no completa: solo estado, causa cerrada y recuento. Nunca datos de la página. */
export type PublicAuditV2RejectCaptureDiagnostic = {
  type: "public_audit_v2_reject_capture";
  stage: "before_click" | "before_verify";
  /** Estado de la captura; el diagnóstico solo se emite cuando no es `complete`. */
  status: PublicAuditConsentUiCaptureV1["status"];
  causeCode: PublicAuditConsentUiCaptureV1["causeCode"];
  projectedNodes: number;
};

/** Escritor del diagnóstico. Por defecto escribe una línea JSON en stderr, como el resto de diagnósticos del worker. */
export type PublicAuditV2RejectDiagnosticWriter = (diagnostic: PublicAuditV2RejectCaptureDiagnostic) => void;

const writeStderrDiagnostic: PublicAuditV2RejectDiagnosticWriter = (diagnostic) => {
  process.stderr.write(`${JSON.stringify(diagnostic)}\n`);
};

/**
 * Opciones de la fábrica. `retryDelayMs` (750 ms por defecto) solo se cambia en pruebas. `locatorV2` (apagado por defecto)
 * activa el segundo nivel, el descarte de controles ocultos medidos y los reintentos; lo fija el ejecutor desde
 * `DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED` (ver `public-audit-v2-consent-locator-config.ts`).
 */
export type PublicAuditV2RejectStepOptions = {
  retryDelayMs?: number;
  locatorV2?: boolean;
  /** Respaldo con Luna (spec 2026-12-24). Apagado salvo `enabled: true`. Ningún entrypoint lo pasa todavía: sin cablear. */
  consentLuna?: ConsentLunaSettings;
};

/** Respaldo con Luna: bandera, intérprete inyectado y presupuesto (por defecto, el del proceso). */
type ConsentLunaSettings = { enabled: boolean; interpret: PublicAuditV2ConsentLunaInterpreter; budget?: ConsentLunaBudget };

type RejectStepSettings = { retryDelayMs: number; locatorV2: boolean; consentLuna: ConsentLunaSettings | undefined };

/** Intentos antes del clic: 1 inicial y 2 reintentos (spec «Recuperación acotada antes del clic»). */
const MAX_LOCATE_ATTEMPTS = 3;
const DEFAULT_LOCATE_RETRY_DELAY_MS = 750;
/** Estados previos al clic que se reintentan. Nunca se reintenta tras un clic. */
const RETRYABLE_BEFORE_CLICK: ReadonlyArray<PublicAuditV2AfterReject["status"]> = ["control_not_found", "control_ambiguous", "capture_failed"];

/** Fábrica inyectable en el entrypoint: crea el paso posterior al rechazo para una observación. */
export function createPublicAuditV2RejectAfterObserve(
  now: () => Date = () => new Date(),
  writeDiagnostic: PublicAuditV2RejectDiagnosticWriter = writeStderrDiagnostic,
  options: PublicAuditV2RejectStepOptions = {},
): PublicAuditV2AfterObserve {
  const settings: RejectStepSettings = {
    retryDelayMs: options.retryDelayMs ?? DEFAULT_LOCATE_RETRY_DELAY_MS,
    locatorV2: options.locatorV2 === true,
    consentLuna: options.consentLuna,
  };
  return (context) => runRejectStep(context, now, writeDiagnostic, settings);
}

async function runRejectStep(
  context: PublicAuditV2AfterObserveContext,
  now: () => Date,
  writeDiagnostic: PublicAuditV2RejectDiagnosticWriter,
  settings: RejectStepSettings,
): Promise<PublicAuditV2AfterReject> {
  const deadline = performance.now() + context.remainingMs;
  let session: CDPSession;
  try {
    session = await context.context.newCDPSession(context.page);
  } catch {
    return { status: "capture_failed" };
  }
  try {
    return await rejectAndRead(context, session, deadline, now, writeDiagnostic, settings);
  } finally {
    await session.detach().catch(() => undefined);
  }
}

type LocatedControl = {
  capture: PublicAuditConsentUiCaptureV1;
  divTargets: ReadonlyArray<DivRejectControlTarget>;
  nodes: PublicAuditConsentUiCaptureV1["nodes"];
  location: Extract<PublicAuditV2RejectControlLocation, { status: "found" }>;
  node: PublicAuditConsentUiCaptureV1["nodes"][number];
};
type LocateOutcome = {
  kind: "located";
  located: LocatedControl;
} | {
  kind: "failed";
  status: "capture_failed" | "control_not_found" | "control_ambiguous" | "click_not_applied" | "click_uncertain";
  /** Última captura completa sin rechazo, para buscar el control de apertura sin volver a capturar. */
  snapshot?: { capture: PublicAuditConsentUiCaptureV1; divTargets: ReadonlyArray<DivRejectControlTarget>; nodes: PublicAuditConsentUiCaptureV1["nodes"] };
};

/** Intención del clic de apertura de opciones (segundo nivel). Solo admitida en ese paso. */
const OPEN_INTENT = "open_consent_options";

/**
 * Rechazo en segundo nivel (spec 2026-12-24). Solo si el localizador no encuentra rechazo y la captura tiene exactamente un
 * control de apertura del vocabulario aprobado: un clic de apertura, una captura nueva y, si hay un único rechazo, el
 * localizador habitual. Nunca hay un segundo clic de apertura.
 */
async function openSecondLevel(
  context: PublicAuditV2AfterObserveContext,
  session: CDPSession,
  deadline: number,
  outcome: LocateOutcome,
  writeDiagnostic: PublicAuditV2RejectDiagnosticWriter,
  settings: RejectStepSettings,
): Promise<LocateOutcome> {
  if (outcome.kind === "located" || outcome.status !== "control_not_found" || outcome.snapshot === undefined) return outcome;
  const { page, signal } = context;
  if (signal.aborted || deadline - performance.now() <= 0) return outcome;

  const { capture, nodes } = outcome.snapshot;
  let divTargets = outcome.snapshot.divTargets;
  // Solo controles de apertura dentro de un contenedor de consentimiento detectado (fallo cerrado).
  const openers = await findConsentContainerOpeners(page, nodes);
  const opener = openers.length === 1 ? openers[0] : undefined;
  if (opener === undefined) return outcome;

  const action = await executePublicAuditConsentControlActionV1({
    page: createDivAwareConsentControlPage({ page, session, viewport: () => capture.viewport, targets: () => divTargets }),
    currentCapture: { ...capture, nodes },
    selection: { intent: OPEN_INTENT, role: opener.role, label: opener.label, nodeIndex: opener.nodeIndex },
    allowedIntents: [OPEN_INTENT],
    expectedPhase: "before_consent",
    captureCurrent: async () => {
      const current = await capturePublicAuditConsentUiV1({ page, session, ...rejectCaptureOptions(settings) });
      if (current.status !== "complete") writeDiagnostic(captureDiagnostic("before_verify", current));
      divTargets = await readDivRejectControlTargets(session, current.viewport);
      return { ...current, nodes: withDivTargets(current.nodes, divTargets) };
    },
    signal,
  });
  if (action.status === "not_applied") return { kind: "failed", status: "click_not_applied" };
  if (action.status === "uncertain") return { kind: "failed", status: "click_uncertain" };
  // Tras la apertura: una sola captura nueva. Sin rechazo visible, el resultado es control_not_found.
  return await captureAndLocate(context, session, writeDiagnostic, settings);
}

/** Una pasada de captura, lectura de candidatos sin rol y localización. No hace clic. */
async function captureAndLocate(
  context: PublicAuditV2AfterObserveContext,
  session: CDPSession,
  writeDiagnostic: PublicAuditV2RejectDiagnosticWriter,
  settings: RejectStepSettings,
): Promise<LocateOutcome> {
  const { page } = context;
  const capture = await capturePublicAuditConsentUiV1({ page, session, ...rejectCaptureOptions(settings) });
  if (capture.status !== "complete") {
    writeDiagnostic(captureDiagnostic("before_click", capture));
    return { kind: "failed", status: "capture_failed" };
  }

  // Controles sin rol (DIV con texto de consentimiento dentro de un contenedor de cookies visible): se añaden como nodos de
  // botón verificados en la página. Un fallo de lectura de esos candidatos no aborta: simplemente no aportan candidatos.
  const divTargets = await readDivRejectControlTargets(session, capture.viewport);
  const nodes = withDivTargets(settings.locatorV2 ? shownNodes(capture.nodes, capture.viewport) : capture.nodes, divTargets);
  const location = locatePublicAuditV2RejectControl(nodes);
  if (location.status === "not_found") {
    return { kind: "failed", status: "control_not_found", snapshot: { capture, divTargets, nodes } };
  }
  if (location.status === "ambiguous") return { kind: "failed", status: "control_ambiguous" };
  const node = nodes[location.nodeIndex];
  if (node === undefined) return { kind: "failed", status: "capture_failed" };
  return { kind: "located", located: { capture, divTargets, nodes, location, node } };
}

/**
 * Reintenta la captura y la localización antes del clic, como mucho `MAX_LOCATE_ATTEMPTS` veces, con pausa de
 * `retryDelayMs`. No reintenta si el presupuesto no alcanza para la pausa ni si la observación se ha detenido.
 */
async function locateWithRetries(
  context: PublicAuditV2AfterObserveContext,
  session: CDPSession,
  deadline: number,
  writeDiagnostic: PublicAuditV2RejectDiagnosticWriter,
  settings: RejectStepSettings,
): Promise<LocateOutcome> {
  // Sin el localizador v2 hay una sola pasada de captura y localización, como en la rama principal.
  const maxAttempts = settings.locatorV2 ? MAX_LOCATE_ATTEMPTS : 1;
  const { retryDelayMs } = settings;
  let outcome = await captureAndLocate(context, session, writeDiagnostic, settings);
  for (let attempt = 1; outcome.kind === "failed" && attempt < maxAttempts; attempt++) {
    if (!RETRYABLE_BEFORE_CLICK.includes(outcome.status)) break;
    if (context.signal.aborted || deadline - performance.now() <= retryDelayMs) break;
    await new Promise<void>((resolve) => setTimeout(resolve, retryDelayMs));
    if (context.signal.aborted) break;
    outcome = await captureAndLocate(context, session, writeDiagnostic, settings);
  }
  return outcome;
}

/**
 * Respaldo con Luna (spec 2026-12-24). Solo tras `control_not_found` o `control_ambiguous`, sin clic previo, con una captura
 * completa con pantalla y una única llamada. Una propuesta válida sustituye al localizador determinista; cualquier otro caso
 * conserva el resultado anterior sin clic.
 */
async function locateWithConsentLuna(
  context: PublicAuditV2AfterObserveContext,
  session: CDPSession,
  deadline: number,
  outcome: LocateOutcome,
  writeDiagnostic: PublicAuditV2RejectDiagnosticWriter,
  settings: RejectStepSettings,
): Promise<LocateOutcome> {
  const luna = settings.consentLuna;
  if (outcome.kind === "located" || luna === undefined || !luna.enabled) return outcome;
  if (outcome.status !== "control_not_found" && outcome.status !== "control_ambiguous") return outcome;
  const remainingMs = deadline - performance.now();
  if (context.signal.aborted || remainingMs <= 0) return outcome;

  const capture = await capturePublicAuditConsentUiV1({ page: context.page, session, ...rejectCaptureOptions(settings), includeScreenshot: true });
  if (capture.status !== "complete" || capture.screenshot === null) {
    writeDiagnostic(captureDiagnostic("before_click", capture));
    return outcome;
  }
  // Una única reserva por análisis, con la captura dentro del tope de bytes y del cupo diario. Sin reserva, no hay llamada.
  const reservation = (luna.budget ?? processConsentLunaBudget).forAnalysis().reserve(capture.screenshot.byteLength);
  if (!reservation.ok) return outcome;
  const interpretation = await luna.interpret(capture, { signal: context.signal, timeoutMs: remainingMs });
  const proposal = validateConsentLunaRejectProposal(interpretation, capture);
  const node = proposal === null ? undefined : capture.nodes[proposal.nodeIndex];
  if (proposal === null || node === undefined) return outcome;
  return {
    kind: "located",
    located: {
      capture,
      divTargets: [],
      nodes: capture.nodes,
      location: { status: "found", nodeIndex: proposal.nodeIndex, role: proposal.role },
      node,
    },
  };
}

async function rejectAndRead(
  context: PublicAuditV2AfterObserveContext,
  session: CDPSession,
  deadline: number,
  now: () => Date,
  writeDiagnostic: PublicAuditV2RejectDiagnosticWriter,
  settings: RejectStepSettings,
): Promise<PublicAuditV2AfterReject> {
  const { page, signal } = context;
  const retried = await locateWithRetries(context, session, deadline, writeDiagnostic, settings);
  const opened = settings.locatorV2 ? await openSecondLevel(context, session, deadline, retried, writeDiagnostic, settings) : retried;
  const outcome = await locateWithConsentLuna(context, session, deadline, opened, writeDiagnostic, settings);
  if (outcome.kind === "failed") return { status: outcome.status };
  const { capture, nodes, location, node } = outcome.located;
  let divTargets = outcome.located.divTargets;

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
      page: createDivAwareConsentControlPage({
        page,
        session,
        viewport: () => capture.viewport,
        targets: () => divTargets,
      }),
      currentCapture: { ...capture, nodes },
      selection: { intent: REJECT_INTENT, role: location.role, label: node.text, nodeIndex: location.nodeIndex },
      allowedIntents: [REJECT_INTENT],
      expectedPhase: "before_consent",
      captureCurrent: async () => {
        const current = await capturePublicAuditConsentUiV1({ page, session, ...rejectCaptureOptions(settings) });
        if (current.status !== "complete") writeDiagnostic(captureDiagnostic("before_verify", current));
        divTargets = await readDivRejectControlTargets(session, current.viewport);
        return { ...current, nodes: withDivTargets(current.nodes, divTargets) };
      },
      signal,
    });
    if (action.status === "not_applied") return { status: "click_not_applied" };
    if (action.status === "uncertain") return { status: "click_uncertain" };

    watch.markLoaded();
    const loadOutcome = await watch.waitForLoad();
    if (loadOutcome !== "loaded") return { status: "reading_failed" };
    const quiet = await watch.waitForQuiet();
    return await withCookielessAfterReject(context, await readAfterClick(context, watch, quiet, clickIndex, now));
  } catch {
    // Parada de la observación durante la espera o lectura: el clic pudo ocurrir, pero no hay lectura válida.
    return { status: "reading_failed" };
  } finally {
    watch.dispose();
  }
}

/**
 * Solo tras un rechazo aplicado (lectura `applied`, verificada por la acción de consentimiento) y con la medición sin
 * cookies pedida, añade la prueba «almacenado» posterior al rechazo. Cualquier otro estado no mide nada.
 */
async function withCookielessAfterReject(
  context: PublicAuditV2AfterObserveContext,
  result: PublicAuditV2AfterReject,
): Promise<PublicAuditV2AfterReject> {
  if (result.status !== "applied" || context.measureCookielessAfterReject === undefined) return result;
  return { ...result, cookielessIdentifier: await context.measureCookielessAfterReject() };
}

/**
 * Descarta los botones y enlaces medidos que no se muestran (fuera de pantalla, opacos, invisibles o tapados) y quita la
 * medición de los que sí se muestran, para que el localizador no les aplique el tamaño mínimo de objetivo. Un nodo sin
 * medición (`undefined` o `null`) se conserva tal cual.
 */
function shownNodes(
  nodes: PublicAuditConsentUiCaptureV1["nodes"],
  viewport: PublicAuditConsentUiCaptureV1["viewport"],
): PublicAuditConsentUiCaptureV1["nodes"] {
  return nodes.flatMap((node) => {
    if (node.measure === undefined || node.measure === null) return [node];
    if (!isPublicAuditV2ControlShown(node.measure, viewport)) return [];
    return [{ ...node, measure: undefined }];
  });
}

/** Añade a los nodos de la captura los candidatos sin rol verificados, como botones con su etiqueta del vocabulario. */
function withDivTargets(
  nodes: PublicAuditConsentUiCaptureV1["nodes"],
  targets: ReadonlyArray<DivRejectControlTarget>,
): PublicAuditConsentUiCaptureV1["nodes"] {
  return [...nodes, ...targets.map((target) => ({ role: "button", text: target.label, states: {} }))];
}

function captureDiagnostic(
  stage: PublicAuditV2RejectCaptureDiagnostic["stage"],
  capture: PublicAuditConsentUiCaptureV1,
): PublicAuditV2RejectCaptureDiagnostic {
  return {
    type: "public_audit_v2_reject_capture",
    stage,
    status: capture.status,
    causeCode: capture.causeCode,
    projectedNodes: capture.nodes.length,
  };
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
    // F1: lectura del panel tras el clic. Solo se mide; nunca lanza ni se publica (no hay texto aprobado para esta fase).
    const legitimateInterestOptions = context.readLegitimateInterestOptions === undefined
      ? undefined
      : await context.readLegitimateInterestOptions();
    return {
      status: "applied",
      observedAt: now().toISOString(),
      cookies,
      webStorage,
      thirdPartyRequests: tracker.entries().slice(clickIndex),
      pageLoad,
      pendingRequestCount: pageLoad === "complete" ? 0 : watch.pendingRequestCount,
      ...(legitimateInterestOptions === undefined ? {} : { legitimateInterestOptions }),
    };
  } catch {
    return { status: "reading_failed" };
  }
}
