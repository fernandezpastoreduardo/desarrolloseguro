import type { CDPSession } from "playwright";
import {
  executePublicAuditConsentControlActionV1,
  type PublicAuditConsentControlActionCauseV1,
  type PublicAuditConsentControlActionResultV1,
} from "./public-audit-consent-control-action-v1.js";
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
  PublicAuditV2ClickEvidence, PublicAuditV2AfterReject,
  PublicAuditV2BrowserPageLoad,
} from "./public-audit-v2-browser-observation-types.js";
import { PageLoadWatch } from "./public-audit-v2-browser-page-load-watch.js";
import { projectCookies, readWebStorage } from "./public-audit-v2-browser-state-readers.js";
import {
  resolvePublicAuditV2ConsentLocatorV2Enabled,
  resolvePublicAuditV2ConsentSecondLayerEnabled,
} from "./public-audit-v2-browser-config.js";
import { describePublicAuditV2RejectAmbiguity } from "./public-audit-v2-consent-reject-ambiguity.js";
import {
  isPublicAuditV2RejectControlCandidateNode,
  locatePublicAuditV2RejectControl,
  type PublicAuditV2RejectControlLocation,
} from "./public-audit-v2-consent-reject-locator.js";
import {
  searchPublicAuditV2FrameRejectControls,
  type PublicAuditV2FrameSearch,
} from "./public-audit-v2-consent-reject-frame.js";
import { findConsentContainerOpeners } from "./public-audit-v2-consent-opener.js";
import {
  hasPerPurposeControls,
  isSecondLayerRejectCandidate,
  rejectExpressionOf,
  restrictSecondLayerReject,
} from "./public-audit-v2-consent-second-layer.js";
import {
  equivalentOptionKindOf,
  excludesAllNonNecessaryOf,
  explainedExclusionsOf,
  locateEquivalentOption,
  readNoticeTextAround,
  PUBLIC_AUDIT_V2_EQUIVALENT_LABEL_CHARS,
} from "./public-audit-v2-consent-equivalent-option.js";
import { readCmpConsentScope, readCmpName, type PublicAuditV2CmpScope } from "./public-audit-v2-consent-cmp-scope.js";
import { createDivAwareConsentControlPage } from "./public-audit-v2-div-control-page.js";
import { readDivRejectControlTargets, type DivRejectControlTarget } from "./public-audit-v2-div-control-reader.js";

/**
 * Paso posterior al rechazo del consentimiento. Es el único módulo de V2 que hace clic: captura el árbol de
 * accesibilidad, localiza el control de rechazo de forma determinista, hace un único clic (la acción V1 lo revalida),
 * espera a que la página se calme y vuelve a leer cookies, almacenamiento y peticiones de terceros posteriores al clic.
 * Nunca devuelve textos de la página, URL ni valores: solo estados cerrados y proyecciones de metadatos.
 */

/** Intención única admitida por la acción V1: el control elegido debe ser de rechazo. */
const REJECT_INTENT = "reject_consent";
/** Intención del clic que abre las opciones (segunda capa). Solo se usa con la bandera del localizador V2. */
const OPEN_INTENT = "open_consent_options";
/** Intención del clic en «solo técnicas/funcionales» cuando no hay rechazo en ninguna capa. No es un rechazo. */
const EQUIVALENT_INTENT = "select_equivalent_option";

/**
 * Captura del paso de rechazo: sin captura de pantalla y solo con botones y enlaces. El banner puede llegar tarde en
 * el árbol de accesibilidad de páginas grandes; con la proyección estándar su límite de 256 nodos lo ocultaba.
 */
const REJECT_CAPTURE_OPTIONS = {
  includeDomIds: true,
  includeBackendNodeIds: true,
  includeScreenshot: false,
  projection: "reject_controls",
} as const;

const isSecondLayerOrEquivalentCandidate = (node: PublicAuditConsentUiCaptureV1["nodes"][number]): boolean =>
  isSecondLayerRejectCandidate(node) || equivalentOptionKindOf(node) !== null;

/**
 * Opciones de captura del paso. Con la bandera del localizador V2 (CUB2) encendida, además se mide la visibilidad, la
 * cobertura y el mecanismo de los botones y enlaces candidatos. Apagada, son exactamente las de siempre.
 */
function rejectCaptureOptions(locatorV2: boolean, secondLayerEnabled: boolean) {
  return locatorV2
    ? { ...REJECT_CAPTURE_OPTIONS, measureControls: {
      select: secondLayerEnabled ? isSecondLayerOrEquivalentCandidate : isPublicAuditV2RejectControlCandidateNode,
    } }
    : REJECT_CAPTURE_OPTIONS;
}

/**
 * Hay avisos que aparecen segundos después de `load`: antes de concluir que no hay control, la búsqueda se repite. Son 5 s
 * como mucho y solo cuando aún no se ha encontrado.
 */
const LATE_SEARCH_ATTEMPTS = 10;
const LATE_SEARCH_INTERVAL_MS = 500;

/** Opciones de la fábrica del paso. Sin valor explícito, la bandera se lee del entorno del proceso. */
export type PublicAuditV2RejectStepOptions = { consentLocatorV2?: boolean; consentSecondLayer?: boolean };

/** Diagnóstico seguro de una captura no completa: solo estado, causa cerrada y recuento. Nunca datos de la página. */
export type PublicAuditV2RejectCaptureDiagnostic = {
  type: "public_audit_v2_reject_capture";
  stage: "before_click" | "before_verify";
  /** Estado de la captura; el diagnóstico solo se emite cuando no es `complete`. */
  status: PublicAuditConsentUiCaptureV1["status"];
  causeCode: PublicAuditConsentUiCaptureV1["causeCode"];
  projectedNodes: number;
};

/**
 * B5: diagnóstico del paso de clic. Conserva la causa cerrada de la acción (`causeCode`) y, si no hay control, solo
 * recuentos de la proyección. Nunca textos, etiquetas ni valores de la página. `causeCode` es null sin acción.
 */
export type PublicAuditV2RejectStepDiagnostic = {
  type: "public_audit_v2_reject_step";
  /** `search_inconclusive`: no se localizó control, pero la búsqueda no cubrió la página; se devuelve `capture_failed`. */
  outcome: "control_not_found" | "search_inconclusive" | "click_not_applied" | "click_uncertain";
  causeCode: PublicAuditConsentControlActionCauseV1 | "div_candidates_unread" | "child_frame_not_examined" | null;
  /** Nodos proyectados (incluidos los candidatos sin rol verificados). */
  projectedNodes: number;
  /** Nodos de la proyección con rol de botón o enlace. */
  controlNodes: number;
};

/** Rechazo pulsado en la segunda capa: solo la expresión cerrada del vocabulario (o el identificador de CMP conocido). */
export type PublicAuditV2SecondLayerDiagnostic = {
  type: "public_audit_v2_reject_step";
  outcome: "second_layer_reject_clicked";
  expression: string | null;
};

export type PublicAuditV2RejectDiagnostic =
  | PublicAuditV2RejectCaptureDiagnostic
  | PublicAuditV2RejectStepDiagnostic
  | PublicAuditV2SecondLayerDiagnostic;

/** Escritor del diagnóstico. Por defecto escribe una línea JSON en stderr, como el resto de diagnósticos del worker. */
export type PublicAuditV2RejectDiagnosticWriter = (diagnostic: PublicAuditV2RejectDiagnostic) => void;

const writeStderrDiagnostic: PublicAuditV2RejectDiagnosticWriter = (diagnostic) => {
  process.stderr.write(`${JSON.stringify(diagnostic)}\n`);
};

/** Fábrica inyectable en el entrypoint: crea el paso posterior al rechazo para una observación. */
export function createPublicAuditV2RejectAfterObserve(
  now: () => Date = () => new Date(),
  writeDiagnostic: PublicAuditV2RejectDiagnosticWriter = writeStderrDiagnostic,
  options: PublicAuditV2RejectStepOptions = {
    consentLocatorV2: resolvePublicAuditV2ConsentLocatorV2Enabled(process.env),
    consentSecondLayer: resolvePublicAuditV2ConsentSecondLayerEnabled(process.env),
  },
): PublicAuditV2AfterObserve {
  const locatorV2 = options.consentLocatorV2 === true;
  const secondLayerEnabled = locatorV2 && options.consentSecondLayer === true;
  return (context) => runRejectStep(context, now, writeDiagnostic, locatorV2, secondLayerEnabled);
}

async function runRejectStep(
  context: PublicAuditV2AfterObserveContext,
  now: () => Date,
  writeDiagnostic: PublicAuditV2RejectDiagnosticWriter,
  locatorV2: boolean,
  secondLayerEnabled: boolean,
): Promise<PublicAuditV2AfterReject> {
  const deadline = performance.now() + context.remainingMs;
  let session: CDPSession;
  try {
    session = await context.context.newCDPSession(context.page);
  } catch {
    return { status: "capture_failed" };
  }
  try {
    return await rejectAndRead(context, session, deadline, now, writeDiagnostic, locatorV2, secondLayerEnabled);
  } finally {
    await session.detach().catch(() => undefined);
  }
}

async function rejectAndRead(
  context: PublicAuditV2AfterObserveContext,
  session: CDPSession,
  deadline: number,
  now: () => Date,
  writeDiagnostic: PublicAuditV2RejectDiagnosticWriter,
  locatorV2: boolean,
  secondLayerEnabled: boolean,
): Promise<PublicAuditV2AfterReject> {
  const { page, signal } = context;
  const captureOptions = rejectCaptureOptions(locatorV2, secondLayerEnabled);
  const clickControl = async (
    intent: string,
    found: { nodeIndex: number; role: "button" | "link" },
  ): Promise<PublicAuditConsentControlActionResultV1> => {
    const node = nodes[found.nodeIndex];
    if (node === undefined) return { status: "not_applied", causeCode: "consent_control_stale" };
    let selected = node.backendNodeId ?? null;
    return executePublicAuditConsentControlActionV1({
      page: createDivAwareConsentControlPage({
        page,
        session,
        viewport: () => capture.viewport,
        targets: () => divTargets,
        selectedBackendNodeId: () => selected,
      }),
      currentCapture: { ...capture, nodes },
      selection: { intent, role: found.role, label: node.text, nodeIndex: found.nodeIndex },
      allowedIntents: [intent],
      expectedPhase: "before_consent",
      captureCurrent: async () => {
        const current = await capturePublicAuditConsentUiV1({ page, session, ...captureOptions });
        if (current.status !== "complete") writeDiagnostic(captureDiagnostic("before_verify", current));
        divTargets = await readDivRejectControlTargets(session, current.viewport);
        selected = current.nodes[found.nodeIndex]?.backendNodeId ?? null;
        return { ...current, nodes: withDivTargets(current.nodes, divTargets) };
      },
      signal,
    });
  };

  let capture!: PublicAuditConsentUiCaptureV1;
  let divReadFailed = false;
  let divTargets: DivRejectControlTarget[] = [];
  let nodes!: PublicAuditConsentUiCaptureV1["nodes"];
  let location!: PublicAuditV2RejectControlLocation;
  let frames!: PublicAuditV2FrameSearch;
  let secondLayer = false;
  /** Hay un rechazo sin «todo» que no se pulsa por los controles por finalidad. */
  let blocked = false;
  /** Captura y localiza, repitiendo mientras el aviso pueda tardar. Falso si una captura no es completa. */
  const search = async (): Promise<boolean> => {
    capture = await capturePublicAuditConsentUiV1({ page, session, ...captureOptions });
    for (let attempt = 1; ; attempt += 1) {
      if (capture.status !== "complete") {
        writeDiagnostic(captureDiagnostic("before_click", capture));
        return false;
      }
      // Controles sin rol (DIV con texto de consentimiento dentro de un contenedor de cookies visible): se añaden como nodos de
      // botón verificados en la página. Un fallo de lectura de esos candidatos no aborta: simplemente no aportan candidatos.
      divReadFailed = false;
      divTargets = await readDivRejectControlTargets(session, capture.viewport, () => { divReadFailed = true; });
      nodes = withDivTargets(capture.nodes, divTargets);
      // CUB2: con la bandera encendida la visibilidad medida se evalúa contra el viewport de la captura; apagada, el
      // localizador y la descripción usan `null` como siempre (sin viewport, ningún nodo medido cuenta).
      const restricted = secondLayer
        ? restrictSecondLayerReject(nodes, await hasPerPurposeControls(page))
        : { nodes, blocked: false };
      blocked = restricted.blocked;
      location = restricted.blocked
        ? { status: "ambiguous" }
        : locatePublicAuditV2RejectControl(restricted.nodes, locatorV2 ? capture.viewport : null);
      // El documento principal manda; los marcos solo se miran si en él no hay control.
      frames = location.status === "not_found"
        ? await searchPublicAuditV2FrameRejectControls(page)
        : { controls: [], unexamined: false };
      if (location.status !== "not_found" || frames.controls.length > 0 || attempt >= LATE_SEARCH_ATTEMPTS ||
          signal.aborted || deadline - performance.now() <= LATE_SEARCH_INTERVAL_MS) break;
      await page.waitForTimeout(LATE_SEARCH_INTERVAL_MS);
      capture = await capturePublicAuditConsentUiV1({ page, session, ...captureOptions });
    }
    return true;
  };
  /** Sin rechazo: selecciona la opción equivalente, si la hay dentro del aviso, y anota lo que queda. */
  async function withEquivalentOption(result: PublicAuditV2AfterReject): Promise<PublicAuditV2AfterReject> {
    if (!secondLayerEnabled || result.status === "applied" || signal.aborted || deadline - performance.now() <= 0) return result;
    const candidate = locateEquivalentOption(nodes);
    if (candidate === null || candidate.label.length > PUBLIC_AUDIT_V2_EQUIVALENT_LABEL_CHARS) return result;
    const noticeText = await readNoticeTextAround(page, candidate.label);
    if (noticeText === null) return result;
    const read = await withClickEvidence(await clickAndRead(() => clickControl(EQUIVALENT_INTENT, candidate)),
      candidate.label, secondLayer ? "second_layer" : "first_layer");
    let cmpScope: PublicAuditV2CmpScope | null = null;
    if (read.status === "applied") {
      try {
        cmpScope = await page.evaluate(readCmpConsentScope);
      } catch {
        cmpScope = null; // La API del CMP falló: queda «no se sabe», que nunca resta.
      }
    }
    return {
      ...result,
      equivalentOption: {
        kind: candidate.kind,
        buttonLabel: candidate.label,
        layer: secondLayer ? "second" : "first",
        ...explainedExclusionsOf(noticeText),
        nonNecessaryExcluded: excludesAllNonNecessaryOf(noticeText),
        cmpScope,
        outcome: read.status === "applied"
          ? {
              status: "applied", observedAt: read.observedAt, cookies: read.cookies, webStorage: read.webStorage,
              thirdPartyRequests: read.thirdPartyRequests, pageLoad: read.pageLoad,
              pendingRequestCount: read.pendingRequestCount,
              ...(read.clicked === undefined ? {} : { clicked: read.clicked }),
            }
          : { status: read.status as "click_not_applied" | "click_uncertain" | "reading_failed" },
      },
    };
  }

  if (!await search()) return { status: "capture_failed" };
  // Segunda capa: sin rechazo a la vista, un único clic en «Configurar» (vocabulario aprobado) dentro del contenedor de
  // consentimiento y la misma búsqueda otra vez. Solo se pulsa un rechazo global; nunca aceptar, pagar ni por finalidad.
  if (secondLayerEnabled && location.status === "not_found" && frames.controls.length === 0 && !signal.aborted &&
      deadline - performance.now() > 0) {
    const openers = await findConsentContainerOpeners(page, nodes);
    const opener = openers.length === 1 ? openers[0] : undefined;
    if (opener !== undefined) {
      const opened = await clickControl(OPEN_INTENT, opener);
      if (opened.status !== "applied") {
        const status = opened.status === "not_applied" ? "click_not_applied" : "click_uncertain";
        writeDiagnostic(stepDiagnostic(status, opened.causeCode, nodes));
        return { status, causeCode: opened.causeCode };
      }
      secondLayer = true;
      if (!await search()) return { status: "capture_failed" };
      // En un marco no se comprueba qué controles por finalidad acompañan al rechazo: no se pulsa.
      if (frames.controls.length > 0) return { status: "control_ambiguous" };
    }
  }
  const viewport = locatorV2 ? capture.viewport : null;
  const [frameControl, ...otherFrameControls] = frames.controls;
  if (location.status === "not_found" && frameControl === undefined) {
    // INC56: solo concluye una búsqueda que cubrió la página; si no, es un fallo de lectura.
    const causeCode = divReadFailed ? "div_candidates_unread"
      : frames.unexamined ? "child_frame_not_examined"
      : null;
    writeDiagnostic(stepDiagnostic(causeCode === null ? "control_not_found" : "search_inconclusive", causeCode, nodes));
    if (causeCode !== null) return { status: "capture_failed" };
    return withEquivalentOption({ status: "control_not_found" });
  }
  if (otherFrameControls.length > 0) return { status: "control_ambiguous" };
  if (location.status === "ambiguous") {
    // CUB2: recuento y criterio cerrados (sin textos ni ids). Mismo argumento que el localizador, para que el detalle
    // describa exactamente la decisión tomada. Si no se puede describir, queda el estado solo.
    const ambiguity = describePublicAuditV2RejectAmbiguity(nodes, viewport);
    const result: PublicAuditV2AfterReject = ambiguity === null
      ? { status: "control_ambiguous" }
      : { status: "control_ambiguous", ambiguity };
    return blocked ? withEquivalentOption(result) : result;
  }

  if (deadline - performance.now() <= 0 || signal.aborted) return { status: "reading_failed" };
  // El texto se lee antes del clic: después el aviso suele haberse cerrado.
  const label = location.status === "found"
    ? nodes[location.nodeIndex]?.text ?? ""
    : await frameControl!.label?.().catch(() => "") ?? "";
  const read = await clickAndRead(async () => {
    const action = location.status === "found" ? await clickControl(REJECT_INTENT, location) : await frameControl!.click(signal);
    if (action.status === "applied" && secondLayer && location.status === "found") {
      const clicked = nodes[location.nodeIndex];
      writeDiagnostic({
        type: "public_audit_v2_reject_step",
        outcome: "second_layer_reject_clicked",
        expression: clicked === undefined ? null : rejectExpressionOf(clicked),
      });
    }
    return action;
  });
  if (read.status !== "applied") return read;
  const mechanism = location.status !== "found" ? "frame" : secondLayer ? "second_layer" : "first_layer";
  return withCookielessAfterReject(context, await withClickEvidence(read, label, mechanism));

  /** Anota en una lectura aplicada qué se pulsó y qué CMP hay; si la API falla, el CMP queda sin reconocer. */
  async function withClickEvidence(
    read: PublicAuditV2AfterReject, text: string, mechanism: PublicAuditV2ClickEvidence["mechanism"],
  ): Promise<PublicAuditV2AfterReject> {
    if (read.status !== "applied") return read;
    let cmp: PublicAuditV2ClickEvidence["cmp"] = null;
    try {
      const name: unknown = await page.evaluate(readCmpName);
      if (name === "cookiebot" || name === "cookieyes" || name === "onetrust") cmp = name;
    } catch {
      cmp = null;
    }
    const label = text.replace(/\s+/gu, " ").trim().slice(0, 128).trim();
    return { ...read, clicked: { label: label === "" ? null : label, mechanism, cmp } };
  }

  /** Un clic y la lectura posterior de cookies, almacenamiento y terceros. */
  async function clickAndRead(click: () => Promise<PublicAuditConsentControlActionResultV1>): Promise<PublicAuditV2AfterReject> {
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
      const action = await click();
      if (action.status === "not_applied") {
        writeDiagnostic(stepDiagnostic("click_not_applied", action.causeCode, nodes));
        return { status: "click_not_applied", causeCode: action.causeCode };
      }
      if (action.status === "uncertain") {
        writeDiagnostic(stepDiagnostic("click_uncertain", action.causeCode, nodes));
        return { status: "click_uncertain", causeCode: action.causeCode };
      }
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
  const { attemptedProviders, blockedProviders, ...cookielessIdentifier } = await context.measureCookielessAfterReject();
  return {
    ...result, cookielessIdentifier,
    ...(attemptedProviders === undefined ? {} : { cookielessAttemptedProviders: attemptedProviders }),
    ...(blockedProviders === undefined ? {} : { cookielessBlockedProviders: blockedProviders }),
  };
}

/** Añade a los nodos de la captura los candidatos sin rol verificados, como botones con su etiqueta del vocabulario. */
function withDivTargets(
  nodes: PublicAuditConsentUiCaptureV1["nodes"],
  targets: ReadonlyArray<DivRejectControlTarget>,
): PublicAuditConsentUiCaptureV1["nodes"] {
  return [...nodes, ...targets.map((target) => ({ role: "button", text: target.label, states: {} }))];
}

function stepDiagnostic(
  outcome: PublicAuditV2RejectStepDiagnostic["outcome"],
  causeCode: PublicAuditV2RejectStepDiagnostic["causeCode"],
  nodes: PublicAuditConsentUiCaptureV1["nodes"],
): PublicAuditV2RejectStepDiagnostic {
  return {
    type: "public_audit_v2_reject_step",
    outcome,
    causeCode,
    projectedNodes: nodes.length,
    controlNodes: nodes.filter((node) => node.role === "button" || node.role === "link").length,
  };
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
