import { ClarityEvidenceRecorder } from "./public-audit-v2-clarity-evidence.js";
import type { PublicAuditV2NoticeProbe } from "./public-audit-v2-notice-probe-types.js";
import { chromium, type Browser, type BrowserContext, type Page, type Request } from "playwright";
import { isThirdPartyPrivacyHost } from "@desarrolloseguro/core";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import { CookielessAuxStages, auxProbeBudgetMs } from "./public-audit-v2-cookieless-aux-budget.js";
import { COOKIELESS_REPEAT_BUDGET_MS } from "./public-audit-v2-cookieless-repeat.js";
import type { PublicAuditTransparencyMeasurementV1 } from "@desarrolloseguro/core";
import { probePublicAuditV2Transparency } from "./public-audit-v2-transparency-probes.js";
import { readPublicAuditV2TransparencyPage, watchPublicAuditV2SiteVendorList } from "./public-audit-v2-transparency-page.js";
import {
  publicAuditV2TransparencyPanelControl,
  readPublicAuditV2DeclaredPanel,
} from "./public-audit-v2-transparency-declared-page.js";
import { PUBLIC_AUDIT_V2_DECLARED_DATA_ENABLED } from "./public-audit-v2-transparency-reading.js";
import { publicAuditV2TransparencyUnmeasured, type PublicAuditV2TransparencyUnmeasured } from "./public-audit-v2-transparency-causes.js";
import { publicAuditV2TransparencyControls } from "./public-audit-v2-transparency-reading.js";
import {
  PUBLIC_AUDIT_V2_TRANSPARENCY_LIMITS,
  publishPublicAuditV2Transparency,
  withinPublicAuditV2TransparencyLimit,
  type PublicAuditV2TransparencyFailure,
  type PublicAuditV2TransparencyReadFacts,
} from "./public-audit-v2-transparency-stage.js";
import { COOKIELESS_AFTER_REJECT_BUDGET_MS } from "./public-audit-v2-cookieless-after-reject.js";
import type { PrivacyBrowserRequestLedger } from "./privacy-browser-request-recorder.js";
import {
  MAX_OBSERVATION_DURATION_MS,
  MAX_OBSERVATION_REQUESTS,
  type PublicAuditV2AfterReject,
  type PublicAuditV2BrowserFailureCode,
  type PublicAuditV2BrowserObservation,
  type PublicAuditV2BrowserPageLoad,
  type PublicAuditV2CookielessIdentifier,
} from "./public-audit-v2-browser-observation-types.js";
import { type DiscardCounter, ThirdPartyRequestTracker } from "./public-audit-v2-browser-request-tracker.js";
import { CONSENT_STAGE_LOAD_VIEWPORT, createGatedObservationContext, closeNewPagesExcept } from "./public-audit-v2-browser-context.js";
import {
  CookielessIdentifierMeasurement,
  type PublicAuditV2CookielessOptions,
} from "./public-audit-v2-cookieless-measurement.js";
import { buildCookielessIdentifier, type CookielessProofs } from "./public-audit-v2-cookieless-result.js";
import { beforeChoiceAbsence } from "./public-audit-v2-before-choice-absence.js";
import { readBeforeChoiceStored } from "./public-audit-v2-before-choice-stored.js";
import { storedIdentifierLeaves } from "./public-audit-v2-request-content.js";
import { BeforeChoiceConnectionLedger } from "./public-audit-v2-connection-ledger.js";
import { MIN_IDENTIFIER_VALUE_LENGTH } from "./public-audit-v2-identifier-fingerprints.js";
import { readStoredIdentifierValues } from "./public-audit-v2-cookieless-stored-values.js";
import { navigationCauseOf, type NavigationCauseCode } from "./public-audit-v2-browser-navigation-cause.js";
import { PageLoadWatch, type QuietOutcome } from "./public-audit-v2-browser-page-load-watch.js";
import { BrowserObservationError } from "./public-audit-v2-browser-state-readers.js";
import { parseObservationProxyUrl } from "./public-audit-v2-browser-proxy.js";
import { parseHttpTarget } from "./public-audit-v2-browser-urls.js";
import { readPublicAuditV2LiOptions, PUBLIC_AUDIT_V2_LI_READ_TIMEOUT_MS } from "./public-audit-v2-li-options-page-reader.js";
import type { PublicAuditV2LiPanelReading } from "./public-audit-v2-li-options-types.js";
import { captureNoticeSnapshot } from "./public-audit-v2-notice-snapshot-capture.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";
import { readStableBrowserState, STABLE_STATE_INTERVAL_MS, STABLE_STATE_MAX_WAIT_MS } from "./public-audit-v2-browser-stable-state.js";
import { captureConsentStageForLoad } from "./public-audit-v2-consent-stage-capture-executor.js";
import { collectPreferenceKeys, SentPayloadRecorder } from "./public-audit-v2-preference-keys-capture.js";
import type { PublicAuditV2ConsentStageCapture } from "./public-audit-v2-consent-stage-transport.js";
import { startConsentNoticeProbe, type ConsentNoticeProbe } from "./public-audit-v2-notice-probe.js";
import type { PublicAuditLunaVisionLoadV1 } from "@desarrolloseguro/core";
import { captureLunaVisionLoadV1, type LunaVisionLoadCaptureResultV1 } from "./public-audit-luna-vision-capture-v1.js";
import type { LunaVisionCapturePortV1 } from "./public-audit-luna-vision-capture-port-v1.js";
import { playwrightLunaVisionCapturePort } from "./public-audit-luna-vision-capture-playwright-v1.js";
import { captureVisualEvidence, visualEvidenceWanted } from "./public-audit-v2-visual-evidence-capture.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import type { PublicAuditV2AfterRejectMeasurement } from "./public-audit-v2-cookieless-after-reject.js";
import type { PublicAuditV2BrowserPhaseEvent } from "./public-audit-v2-browser-progress-line.js";

export { hasIdentifierParam } from "./public-audit-v2-browser-urls.js";

/** Tiempo total de la observación; coincide con `PRIVACY_BROWSER_BUDGET.durationMs` de core. */
export const DEFAULT_OBSERVATION_TIMEOUT_MS = MAX_OBSERVATION_DURATION_MS;
/** Ventana de reposo de red tras el evento `load`: sin peticiones abiertas durante este tiempo. */
export const DEFAULT_QUIET_WINDOW_MS = 1_000;
/** Plazo máximo, desde `load`, para que la red se calme. Si no se cumple, la carga es incompleta. */
export const DEFAULT_QUIET_MAX_WAIT_MS = 30_000;

const LAUNCH_ARGS = [
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--no-first-run",
  "--disable-dev-shm-usage",
];

export type BrowserLaunchOptions = {
  headless: true;
  args: string[];
  /** Tiempo máximo del lanzamiento del navegador, en milisegundos. */
  timeout: number;
  /** Proxy de egreso obligatorio: único camino de salida del navegador. */
  proxy: { server: string; bypass: string };
};

/** Contrato de lanzamiento inyectable; por defecto usa Playwright Chromium. */
export type BrowserLauncher = (options: BrowserLaunchOptions) => Promise<Browser>;

export type ObservePublicAuditV2BeforeChoiceOptions = {
  targetUrl: string;
  /** URL `http://` del proxy de egreso. Obligatoria: sin proxy válido no se lanza ningún navegador. */
  proxyUrl: string;
  signal: AbortSignal;
  launcher?: BrowserLauncher;
  /**
   * Tiempo total de la observación, desde su inicio: manda sobre cualquier otro plazo (navegación, `load` y reposo).
   * Se limita a `MAX_OBSERVATION_DURATION_MS`.
   */
  timeoutMs?: number;
  /**
   * Solo laboratorio: incluye en `loadDetail.pending` el host, el tipo y la antigüedad de las peticiones abiertas. Por
   * defecto el diagnóstico no lleva hosts de terceros, solo el recuento.
   */
  diagnosePendingHosts?: boolean;
  /** Ventana de reposo de red tras `load`. Por defecto `DEFAULT_QUIET_WINDOW_MS`. */
  quietWindowMs?: number;
  /** Plazo máximo del reposo desde `load`, dentro del tiempo total. Por defecto `DEFAULT_QUIET_MAX_WAIT_MS`. */
  quietMaxWaitMs?: number;
  /** Diagnóstico interno de la etapa observe. Solo códigos cerrados y recuentos: nunca URLs ni valores. */
  onDiagnostic?: (diagnostic: PublicAuditV2BrowserObservationDiagnostic) => void;
  /**
   * Paso opcional que se ejecuta tras las lecturas de `before_consent` y antes de cerrar la sesión. Su resultado se
   * devuelve como `afterReject`. Este módulo no interactúa con la página: cualquier interacción vive en el callback.
   * Si el callback lanza, la observación completa falla con `observation_read_failed`.
   */
  afterObserve?: PublicAuditV2AfterObserve;
  /**
   * Captura opcional del snapshot de aviso de consentimiento (V2, T2a). Ausente = no se captura. Si está presente, tras
   * `load` y su reposo se entrega el snapshot a `onSnapshot`; la salida de la observación no cambia. Si la captura falla,
   * la observación completa falla con `observation_read_failed`.
   */
  noticeSnapshot?: { onSnapshot: (snapshot: PublicAuditV2NoticeSnapshot) => void };
  /**
   * Captura visual de Luna (LV2): tres JPEG del viewport de escritorio en los instantes de la carga (sección 3 de la
   * spec de Luna visual). Ausente = no se captura. El resultado, completo o no, se entrega a `onResult`; un fallo de
   * captura no falla la observación. `port` es inyectable; por defecto, el adaptador de Chromium.
   */
  lunaVisionCapture?: {
    load: PublicAuditLunaVisionLoadV1;
    port?: LunaVisionCapturePortV1;
    onResult: (result: LunaVisionLoadCaptureResultV1) => void;
  };
  /**
   * Medición sin cookies (C2a), antes de elegir. Ausente = no se mide y el resultado no trae `cookielessIdentifier`.
   * Solo lee y compara huellas; el catálogo reconoce los hosts de las peticiones de terceros.
   */
  cookieless?: PublicAuditV2CookielessOptions;
  /**
   * Lectura de las opciones de interés legítimo (pieza A). Ausente o `false` = no se lee el panel y el resultado no trae
   * `legitimateInterestOptions`. Solo lee: no interactúa con la página y no puede hacer fallar la observación.
   */
  legitimateInterestOptions?: boolean;
  /**
   * Captura previa a elegir para la etapa de consentimiento (T2b, tarea 2): snapshot del aviso y nodos de control de la carga.
   * Ausente o `false` = no se captura y la observación no trae `consentStageCapture`. Un fallo de lectura falla la observación.
   */
  consentStage?: boolean;
  /**
   * Medición de Transparencia antes de elegir. Ausente o `false` = no se lee nada y el resultado no trae `transparency`.
   * Solo lee; no pulsa ni pide nada, y un fallo de lectura deja las señales sin medir.
   */
  transparency?: boolean;
  /**
   * Sonda pasiva de aviso de consentimiento visible (bandera `DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED`). Solo tiene efecto
   * junto con `consentStage`. Ausente o `false` = no se instala nada y la captura no trae `noticeProbe`.
   */
  consentNotice?: boolean;
  /**
   * Recortes de la primera capa (spec `public-audit-v2-visual-evidence.md`). Solo actúa con la sonda de aviso, cuando no
   * vio aviso y hay cookies no exentas. Un fallo de captura deja la carga sin evidencia; no falla la observación.
   */
  visualEvidence?: boolean;
  /** Registro de los envíos abortados a Clarity antes de elegir (dictamen 49 §4). Solo con `consentStage`. */
  clarityEvidence?: boolean;
  /**
   * Progreso en curso (E-2): se llama con `capture/completed` cuando la lectura previa a elegir está completa y con
   * `consent/started` justo antes del paso posterior al rechazo. Ausente = no se emite nada. Nunca lleva datos observados.
   */
  onPhase?: (event: PublicAuditV2BrowserPhaseEvent) => void;
  now?: () => Date;
};

/** Contexto que recibe el callback `afterObserve`: la misma sesión, el mismo tracker y los mismos topes compartidos. */
export type PublicAuditV2AfterObserveContext = {
  page: Page;
  context: BrowserContext;
  /** Tracker de terceros de la observación previa; sus entradas y su contador de bytes siguen acumulándose. */
  tracker: ThirdPartyRequestTracker;
  /** Contador compartido de entradas descartadas. */
  counter: DiscardCounter;
  /** Señal de parada de la observación (cancelación externa, presupuesto de peticiones o plazo total). */
  signal: AbortSignal;
  /** Tiempo total que queda del presupuesto de la observación, en milisegundos, al invocar el callback. */
  remainingMs: number;
  /**
   * Medición sin cookies tras rechazar (prueba «almacenado»). Solo existe si la observación pidió la medición sin cookies.
   * Pausa el tracker durante su recarga: sus peticiones no entran en las listas de la observación.
   */
  measureCookielessAfterReject?: () => Promise<PublicAuditV2AfterRejectMeasurement>;
  /**
   * Lectura del panel de opciones LI tras el rechazo (F1). Solo existe si la observación pidió las opciones LI. Nunca lanza.
   */
  readLegitimateInterestOptions?: () => Promise<PublicAuditV2LiPanelReading>;
};

export type PublicAuditV2AfterObserve = (context: PublicAuditV2AfterObserveContext) => Promise<PublicAuditV2AfterReject>;

/** Diagnóstico interno de la etapa observe: `pageLoad` y recuento al cerrar, o la causa de un fallo sin respuesta HTTP. */
export type PublicAuditV2BrowserObservationDiagnostic = {
  stage: "observe";
  pageLoad: PublicAuditV2BrowserPageLoad | null;
  pendingRequestCount: number | null;
  causeCode: NavigationCauseCode | null;
  /** Solo diagnóstico interno: por qué una carga no se dio por completa (estado HTTP, `load`, reposo y peticiones abiertas). */
  loadDetail?: {
    statusCode: number;
    /** Segundos pedidos por el sitio en `Retry-After`, si los hay y son un entero. */
    retryAfterSeconds?: number;
    loadOutcome: string;
    quiet: string | null;
    elapsedMs: number;
    pending: { hostname: string; resourceType: string; ageMs: number }[];
  };
};

type Stage = "setup" | "navigate" | "observe";

/** Motivo interno de parada que decide el código de fallo cuando la observación se interrumpe. */
type StopReason = { deadlineExceeded: boolean; budgetExceeded: boolean };

const defaultLauncher: BrowserLauncher = (options) => chromium.launch(options);

/** Lo leído de la carga, a la espera de las comprobaciones posteriores. No sale del ejecutor. */
type PublicAuditV2TransparencyReading = {
  privacyUrl: string | null;
  facts: PublicAuditV2TransparencyReadFacts;
  unread: Awaited<ReturnType<typeof readPublicAuditV2TransparencyPage>>["unread"];
};

/**
 * Observa la portada en un contexto nuevo, sin interactuar con ningún elemento.
 * Nunca lanza excepciones: devuelve status "failed" con un failureCode cerrado.
 */
export async function observePublicAuditV2BeforeChoice(
  options: ObservePublicAuditV2BeforeChoiceOptions,
): Promise<PublicAuditV2BrowserObservation> {
  const now = options.now ?? (() => new Date());
  const target = parseHttpTarget(options.targetUrl);
  if (target === null) return failedObservation("invalid_target", "", 0, now);
  const { hostname: requestedHostname, href } = target;
  const proxyServer = parseObservationProxyUrl(options.proxyUrl);
  if (proxyServer === null) return failedObservation("invalid_proxy", requestedHostname, 0, now);
  const counter: DiscardCounter = { discardedEntries: 0, unreadEntries: 0 };
  if (options.signal.aborted) return failedObservation("observation_aborted", requestedHostname, 0, now);

  const timeoutMs = Math.min(options.timeoutMs ?? DEFAULT_OBSERVATION_TIMEOUT_MS, MAX_OBSERVATION_DURATION_MS);
  const startedAt = performance.now();
  const quietWindowMs = options.quietWindowMs ?? DEFAULT_QUIET_WINDOW_MS;
  const quietMaxWaitMs = options.quietMaxWaitMs ?? DEFAULT_QUIET_MAX_WAIT_MS;
  const launcher = options.launcher ?? defaultLauncher;
  // Parada interna: se dispara con la señal externa, con el tiempo total o con el presupuesto de peticiones.
  const stop = new AbortController();
  const stopReason: StopReason = { deadlineExceeded: false, budgetExceeded: false };
  const forwardExternalAbort = (): void => stop.abort();
  options.signal.addEventListener("abort", forwardExternalAbort, { once: true });
  // Presupuesto total: cubre el lanzamiento, la navegación y la espera de carga. Durante la observación posterior a la
  // respuesta lo corta el vigilante de carga (`PageLoadWatch`), que da la carga por incompleta sin abortar la lectura.
  const deadline = setTimeout(() => {
    if (stage === "observe") return;
    stopReason.deadlineExceeded = true;
    stop.abort();
  }, timeoutMs);
  const gate = new PrivacyBrowserRequestGate({
    requestedHostname,
    isThirdPartyHost: isThirdPartyPrivacyHost,
    maxRequests: MAX_OBSERVATION_REQUESTS,
  });
  const ledger: PrivacyBrowserRequestLedger = {
    requestCount: 0,
    blockedRequestCount: 0,
    thirdPartyRequestHosts: new Set(),
    signalHosts: new Set(),
    overflow: false,
  };
  const cookieless = options.cookieless === undefined ? undefined : new CookielessIdentifierMeasurement(options.cookieless);
  const legitimateInterestRequested = options.legitimateInterestOptions === true;
  // Un único agregado de cupos auxiliares por observación: recarga, contexto limpio y recarga tras rechazar suman juntos.
  const auxStages = new CookielessAuxStages();
  const tracker = new ThirdPartyRequestTracker(
    requestedHostname,
    counter,
    (request, entry) => cookieless?.recordTrackedRequest(request, entry),
    (response, entry) => cookieless?.recordTrackedResponse(response, entry),
  );
  // Conexiones anteriores a la elección (dictamen 50): solo en las cargas de la etapa de consentimiento.
  const connections = options.consentStage === true ? new BeforeChoiceConnectionLedger(requestedHostname) : undefined;
  const session = new BrowserSession();
  // Presupuesto de peticiones: la puerta avisa de cada bloqueo y la observación se detiene al superarlo.
  const enforceRequestBudget = (): void => {
    if (!gate.hasExceededBudget()) return;
    stopReason.budgetExceeded = true;
    stop.abort();
  };
  const onStop = (): void => {
    void session.close();
  };
  stop.signal.addEventListener("abort", onStop, { once: true });
  let stage: Stage = "setup";
  let watch: PageLoadWatch | undefined;
  let noticeProbe: ConsentNoticeProbe | undefined;
  const clarityRecorder = options.clarityEvidence === true && options.consentStage === true
    ? new ClarityEvidenceRecorder(now) : undefined;
  let finishedProbe: PublicAuditV2NoticeProbe | undefined;
  try {
    const browser = await launcher(buildLaunchOptions(proxyServer, timeoutMs));
    session.attachBrowser(browser);
    throwIfAborted(stop.signal);
    const context = await createGatedObservationContext(browser, {
      // Solo las cargas de la etapa de consentimiento fijan el viewport 1350×940; la observación principal no cambia.
      ...(options.consentStage === true ? { viewport: CONSENT_STAGE_LOAD_VIEWPORT } : {}),
      gate,
      ledger,
      onBlocked: (request: Request, reason) => {
        tracker.markBlocked(request, reason);
        connections?.markBlocked(request);
        clarityRecorder?.record(request);
        enforceRequestBudget();
      },
      onCreated: (created) => session.attachContext(created),
    });
    throwIfAborted(stop.signal);
    const page = await context.newPage();
    throwIfAborted(stop.signal);
    closeNewPagesExcept(context, page);
    tracker.attach(page);
    connections?.attach(page);
    // Solo en la etapa de consentimiento: lo enviado se guarda en memoria para contrastar las preferencias.
    const sentRecorder = options.consentStage === true ? new SentPayloadRecorder(requestedHostname) : undefined;
    sentRecorder?.attach(page);
    // Antes de navegar: la copia de la lista solo se lee si la pide el propio sitio durante la carga.
    const vendorListWatch = options.transparency === true ? watchPublicAuditV2SiteVendorList(page) : undefined;
    stage = "navigate";
    // Se espera la respuesta HTTP (commit) y no `load`, para distinguir una navegación sin respuesta de una carga que
    // no llega a `load` dentro del presupuesto. El evento `load` y el reposo de red se miden con `PageLoadWatch`.
    const remainingMs = Math.max(1, timeoutMs - (performance.now() - startedAt));
    const loadWatch = new PageLoadWatch({ budgetMs: remainingMs, quietWindowMs, quietMaxWaitMs, signal: stop.signal });
    watch = loadWatch;
    loadWatch.attach(page);
    // Antes de navegar: el reloj de la sonda de aviso visible empieza justo antes de la petición.
    if (options.consentNotice === true && options.consentStage === true) noticeProbe = await startConsentNoticeProbe(context);
    await clarityRecorder?.start(context);
    const response = await page.goto(href, { waitUntil: "commit", timeout: timeoutMs });
    throwIfAborted(stop.signal);
    if (response === null) throw new BrowserObservationError("navigation_no_response", "navigation_no_response");
    const statusCode = response.status();
    stage = "observe";
    tracker.adoptFinalHostname(page.url());
    loadWatch.expectDocument(response.request());
    const loadOutcome = await loadWatch.waitForLoad();
    if (loadOutcome === "document_failed") {
      // El sitio cortó la portada a mitad: es un fallo de navegación, no una página observada.
      stage = "navigate";
      throw new BrowserObservationError("navigation_failed", "navigation_connection_failed");
    }
    if (options.lunaVisionCapture !== undefined) {
      // Antes del reposo de red: los instantes de la captura se cuentan desde el evento `load`. No añade peticiones.
      const { load, port, onResult } = options.lunaVisionCapture;
      const captured = await captureLunaVisionLoadV1({
        page,
        load,
        loadReached: loadOutcome === "loaded",
        port: port ?? playwrightLunaVisionCapturePort,
        signal: stop.signal,
      });
      onResult(captured);
    }
    const quiet: QuietOutcome | null = loadOutcome === "loaded" ? await loadWatch.waitForQuiet() : null;
    const pageLoad: PublicAuditV2BrowserPageLoad = quiet === "complete" && statusCode < 400 ? "complete" : "incomplete";
    const pendingRequestCount = pageLoad === "complete" ? 0 : loadWatch.pendingRequestCount;
    const retryAfter = Number(response.headers()["retry-after"]);
    const loadDetail = pageLoad === "complete" ? undefined : {
      statusCode,
      ...(Number.isInteger(retryAfter) && retryAfter >= 0 ? { retryAfterSeconds: retryAfter } : {}),
      loadOutcome,
      quiet,
      elapsedMs: Math.round(performance.now() - startedAt),
      pending: options.diagnosePendingHosts === true ? loadWatch.pendingSummary() : [],
    };
    // Antes de las lecturas de cookies: la ventana de 5 s no recarga la página ni añade peticiones.
    const consentStageRequested = options.consentStage === true;
    const transparencyRequested = vendorListWatch !== undefined;
    let snapshot: PublicAuditV2NoticeSnapshot | undefined;
    if (options.noticeSnapshot !== undefined || consentStageRequested || transparencyRequested) {
      ({ snapshot } = await captureNoticeSnapshot({ page, signal: stop.signal, loadReached: loadOutcome === "loaded" }));
      options.noticeSnapshot?.onSnapshot(snapshot);
    }
    let consentStageCapture: PublicAuditV2ConsentStageCapture | undefined;
    if (consentStageRequested) {
      // Un fallo de lectura de esta captura no falla la observación: viaja como fallo cerrado de la etapa.
      consentStageCapture = await captureConsentStageForLoad({ page, context, snapshot, signal: stop.signal });
      if (noticeProbe !== undefined && "snapshot" in consentStageCapture) {
        const probe = await noticeProbe.finish(page);
        consentStageCapture = { ...consentStageCapture, noticeProbe: probe };
        finishedProbe = probe;
        if (options.visualEvidence === true && visualEvidenceWanted(probe, await context.cookies(),
          createDefaultPublicAuditTrackerCatalogV2().classifier, requestedHostname)) {
          const visualEvidence = await captureVisualEvidence(page, now);
          if (visualEvidence !== undefined) consentStageCapture = { ...consentStageCapture, visualEvidence };
        }
      }
    }
    let transparencyReading: PublicAuditV2TransparencyReading | null | undefined;
    let readFailure: PublicAuditV2TransparencyFailure | null = null;
    if (vendorListWatch !== undefined) {
      transparencyReading = await withinPublicAuditV2TransparencyLimit(async () => {
        // Los nodos de control son los mismos que captura la etapa de consentimiento; sin su bandera, se capturan aquí.
        const captured = consentStageCapture ?? await captureConsentStageForLoad({ page, context, snapshot, signal: stop.signal });
        const { privacyUrl, unread, ...read } = await readPublicAuditV2TransparencyPage(page);
        return { privacyUrl, unread, facts: {
          ...read,
          pageComplete: pageLoad === "complete",
          controlNodes: "controlNodes" in captured ? captured.controlNodes : null,
          vendorList: await vendorListWatch.read(),
        } };
      }, PUBLIC_AUDIT_V2_TRANSPARENCY_LIMITS.readMs, (failure) => { readFailure = failure; });
    }
    await tracker.settleByteCounts();
    const { cookies, webStorage } = await readStableBrowserState(page, context, counter, {
      intervalMs: Math.min(STABLE_STATE_INTERVAL_MS, quietWindowMs),
      maxWaitMs: STABLE_STATE_MAX_WAIT_MS,
      signal: stop.signal,
    });
    throwIfAborted(stop.signal);
    const rawCookies = await context.cookies();
    if (sentRecorder !== undefined && consentStageCapture !== undefined && "snapshot" in consentStageCapture) {
      consentStageCapture = await withPreferenceKeys(consentStageCapture, {
        page, cookies: rawCookies, webStorage, sent: await sentRecorder.snapshot(), siteHostname: requestedHostname,
      }, stop.signal);
    }
    // Antes de cualquier recarga o clic: lo registrado hasta aquí es lo anterior a la elección.
    const kept = connections === undefined ? undefined : await storedValuesOf(page, context, rawCookies);
    const beforeChoiceConnections = kept === undefined ? undefined : await connections!.snapshot(
      kept.values, measurementValuesOf(rawCookies, requestedHostname),
      measurementProvidersOf(rawCookies, requestedHostname), rawCookies.some(({ name }) => /^(?:_pk_|mtm_|_mtm)/u.test(name)),
      beforeChoiceAbsence(rawCookies, requestedHostname, kept.read));
    const beforeChoiceStored = connections === undefined ? undefined : await readBeforeChoiceStored({
      page, cookies: rawCookies, siteHostname: requestedHostname,
      classifier: createDefaultPublicAuditTrackerCatalogV2().classifier, recaptchaLoaded: connections.recaptchaLoaded(), readAt: connections.moment(),
    });
    connections?.pause();
    // F0: lectura del panel antes de cualquier elección. Va antes de la medición sin cookies, que recarga la página.
    const legitimateInterestOptions = legitimateInterestRequested
      ? await readPublicAuditV2LiOptions(page, PUBLIC_AUDIT_V2_LI_READ_TIMEOUT_MS)
      : undefined;
    // Antes de la medición sin cookies, que recarga la página: solo cuentan los envíos de la carga limpia.
    const clarityEvidence = await clarityRecorder?.finish(page, finishedProbe, browser.version()) ?? [];
    // Antes de la lista de terceros: la medición cierra con las peticiones `completed` que el tracker tiene en este punto.
    let cookielessIdentifier: PublicAuditV2CookielessIdentifier | undefined;
    if (cookieless !== undefined) {
      const entries = tracker.entries();
      // La recarga y el contexto limpio no son peticiones de la observación: ni sus peticiones ni sus bloqueos entran en ella.
      watch?.dispose();
      // Cada carga auxiliar (recarga y contexto limpio) abre su cupo propio dentro de estas etapas.
      let proofs: CookielessProofs;
      tracker.pause();
      gate.enterAuxiliaryBudget(auxStages);
      try {
        proofs = await cookieless.measureProofs({
          page,
          requestedHostname,
          entries,
          readStoredValues: () => readStoredIdentifierValues(page, context),
          signal: stop.signal,
          quietWindowMs,
          quietMaxWaitMs,
          stages: auxStages,
          budgetMs: auxProbeBudgetMs(COOKIELESS_REPEAT_BUDGET_MS, performance.now() - startedAt),
          openCleanContext: () =>
            createGatedObservationContext(browser, {
              gate,
              ledger,
              onBlocked: enforceRequestBudget,
              onCreated: (created) => session.attachExtraContext(created),
            }),
        });
      } finally {
        gate.exitAuxiliaryBudget();
        tracker.resume();
      }
      cookielessIdentifier = buildCookielessIdentifier(proofs.stored, proofs.repeat);
    }
    if (stopReason.budgetExceeded || tracker.overflowed) throw new BrowserObservationError("request_budget_exceeded");
    if (tracker.readFailed) throw new BrowserObservationError("observation_read_failed");
    throwIfAborted(stop.signal);
    options.onDiagnostic?.({ stage: "observe", pageLoad, pendingRequestCount, causeCode: null, ...(loadDetail ? { loadDetail } : {}) });
    // La lectura previa a elegir ya está completa: no quedan comprobaciones que puedan fallar antes del paso de consentimiento.
    options.onPhase?.({ stage: "capture", code: "completed" });
    // Se captura antes del paso posterior: el callback sigue acumulando peticiones en el mismo tracker.
    const thirdPartyRequests = tracker.entries();
    let transparency: PublicAuditTransparencyMeasurementV1 | undefined;
    let transparencyUnmeasured: PublicAuditV2TransparencyUnmeasured[] | undefined;
    if (transparencyReading !== undefined) {
      let probed = null;
      let probeFailure: PublicAuditV2TransparencyFailure | null = null;
      if (transparencyReading !== null) {
        const reading = transparencyReading;
        const quotas = new CookielessAuxStages();
        gate.enterAuxiliaryBudget(quotas);
        // Cupo de las peticiones de la propia página (enlace de privacidad y ajustes al redimensionar).
        quotas.openStage();
        try {
          // Antes de cualquier elección y con las peticiones de la observación ya cerradas.
          probed = await withinPublicAuditV2TransparencyLimit(() => probePublicAuditV2Transparency({
            page,
            openContext: async () => {
              const quota = quotas.openStage();
              const extra = await createGatedObservationContext(browser, {
                gate, ledger, onBlocked: () => undefined, onCreated: (created) => session.attachExtraContext(created),
              });
              return { context: extra, truncated: () => quota.exhausted };
            },
            privacyUrl: reading.privacyUrl,
            confirmAbsence: reading.facts.privacyLink === "legal_links" || reading.facts.privacyLink === "no_links"
              ? { pageComplete: reading.facts.pageComplete } : null,
            controls: publicAuditV2TransparencyControls(reading.facts.controlNodes),
            budgetMs: auxProbeBudgetMs(PUBLIC_AUDIT_V2_TRANSPARENCY_LIMITS.probeMs, performance.now() - startedAt),
            signal: stop.signal,
          }), PUBLIC_AUDIT_V2_TRANSPARENCY_LIMITS.probeMs + PUBLIC_AUDIT_V2_TRANSPARENCY_LIMITS.probeGraceMs,
            (failure) => { probeFailure = failure; });
        } finally {
          gate.exitAuxiliaryBudget();
        }
      }
      let declared = null;
      if (PUBLIC_AUDIT_V2_DECLARED_DATA_ENABLED && transparencyReading !== null) {
        const reading = transparencyReading;
        const quotas = new CookielessAuxStages();
        gate.enterAuxiliaryBudget(quotas);
        try {
          const panel = await withinPublicAuditV2TransparencyLimit(() => readPublicAuditV2DeclaredPanel({
            url: page.url(),
            control: publicAuditV2TransparencyPanelControl(reading.facts.controlNodes),
            openContext: async () => {
              quotas.openStage();
              return { context: await createGatedObservationContext(browser, {
                gate, ledger, onBlocked: () => undefined, onCreated: (created) => session.attachExtraContext(created),
              }) };
            },
            budgetMs: auxProbeBudgetMs(PUBLIC_AUDIT_V2_TRANSPARENCY_LIMITS.declaredMs, performance.now() - startedAt),
            signal: stop.signal,
          }), PUBLIC_AUDIT_V2_TRANSPARENCY_LIMITS.declaredMs + PUBLIC_AUDIT_V2_TRANSPARENCY_LIMITS.probeGraceMs,
            // Sin respuesta, la lista dice que el panel no se leyó.
            () => undefined);
          declared = { panel };
        } finally {
          gate.exitAuxiliaryBudget();
        }
      }
      let interpretFailed = false;
      transparency = publishPublicAuditV2Transparency(transparencyReading?.facts ?? null, probed, now().toISOString(),
        () => { interpretFailed = true; }, declared);
      transparencyUnmeasured = publicAuditV2TransparencyUnmeasured(transparency, {
        read: readFailure, probe: probeFailure, interpretFailed, unread: transparencyReading?.unread ?? [],
        pageComplete: transparencyReading?.facts.pageComplete === true,
        controlsRead: transparencyReading?.facts.controlNodes != null,
        privacyProbe: probed?.privacyProbe ?? null, documentCheckFailed: probed?.documentCheckFailed === true,
      });
    }
    // Paso posterior opcional (p. ej. rechazo del consentimiento). Sin callback, la salida no cambia.
    if (options.afterObserve) options.onPhase?.({ stage: "consent", code: "started" });
    const afterReject = options.afterObserve
      ? await options.afterObserve({
          page,
          context,
          tracker,
          counter,
          signal: stop.signal,
          remainingMs: Math.max(0, timeoutMs - (performance.now() - startedAt)),
          ...(legitimateInterestRequested ? {
            readLegitimateInterestOptions: () => readPublicAuditV2LiOptions(page, PUBLIC_AUDIT_V2_LI_READ_TIMEOUT_MS),
          } : {}),
          ...(cookieless === undefined ? {} : {
            measureCookielessAfterReject: () => measureCookielessAfterReject(cookieless, {
              page, context, tracker, gate, requestedHostname, signal: stop.signal, quietWindowMs, quietMaxWaitMs,
              stages: auxStages,
              budgetMs: auxProbeBudgetMs(COOKIELESS_AFTER_REJECT_BUDGET_MS, performance.now() - startedAt),
            }),
          }),
        })
      : undefined;
    return {
      status: "observed",
      failureCode: null,
      requestedHostname,
      observedAt: now().toISOString(),
      pageLoad,
      pendingRequestCount,
      cookies,
      webStorage,
      thirdPartyRequests,
      discardedEntries: counter.discardedEntries,
      unreadEntries: counter.unreadEntries,
      ...(afterReject === undefined ? {} : { afterReject }),
      ...(cookielessIdentifier === undefined ? {} : { cookielessIdentifier }),
      ...(legitimateInterestOptions === undefined ? {} : { legitimateInterestOptions }),
      ...(consentStageCapture === undefined ? {} : { consentStageCapture }),
      ...(beforeChoiceConnections === undefined ? {} : { beforeChoiceConnections }),
      ...(beforeChoiceStored === undefined ? {} : { beforeChoiceStored }),
      ...(clarityEvidence.length === 0 ? {} : { clarityEvidence }),
      ...(transparency === undefined ? {} : { transparency }),
      ...(transparencyUnmeasured === undefined ? {} : { transparencyUnmeasured }),
    };
  } catch (error) {
    const failureCode = classifyFailure(error, stage, stopReason, options.signal);
    const causeCode = internalCauseFor(failureCode, stage, error, stopReason);
    if (causeCode !== null) options.onDiagnostic?.({ stage: "observe", pageLoad: null, pendingRequestCount: null, causeCode });
    return failedObservation(failureCode, requestedHostname, counter.discardedEntries, now);
  } finally {
    clearTimeout(deadline);
    noticeProbe?.dispose();
    watch?.dispose();
    options.signal.removeEventListener("abort", forwardExternalAbort);
    stop.signal.removeEventListener("abort", onStop);
    await session.close();
  }
}

/**
 * Añade las preferencias valoradas. Si su lectura falla, el campo queda ausente y esas claves siguen como no reconocidas:
 * no falla la observación. La cancelación sí se propaga.
 */
async function withPreferenceKeys(
  capture: Extract<PublicAuditV2ConsentStageCapture, { snapshot: unknown }>,
  input: Parameters<typeof collectPreferenceKeys>[0],
  signal: AbortSignal,
): Promise<PublicAuditV2ConsentStageCapture> {
  try {
    return { ...capture, preferenceKeys: await collectPreferenceKeys(input) };
  } catch (error) {
    if (signal.aborted) throw error;
    return capture;
  }
}

/**
 * Prueba «almacenado» tras rechazar, con su cupo propio. El tracker y el gate principal quedan en pausa o fuera del
 * cupo durante la recarga: sus peticiones y bytes no entran en la observación; ambos se restauran siempre.
 */
async function measureCookielessAfterReject(
  cookieless: CookielessIdentifierMeasurement,
  input: {
    page: Page;
    context: BrowserContext;
    tracker: ThirdPartyRequestTracker;
    gate: PrivacyBrowserRequestGate;
    requestedHostname: string;
    signal: AbortSignal;
    quietWindowMs: number;
    quietMaxWaitMs: number;
    budgetMs: number;
    stages: CookielessAuxStages;
  },
): Promise<PublicAuditV2AfterRejectMeasurement> {
  input.tracker.pause();
  input.gate.enterAuxiliaryBudget(input.stages);
  try {
    return await cookieless.measureAfterReject({
      page: input.page,
      requestedHostname: input.requestedHostname,
      readStoredValues: () => readStoredIdentifierValues(input.page, input.context),
      wasBlocked: (request) => input.tracker.wasBlocked(request),
      readMeasurementValues: async () =>
        [...measurementValuesOf(await input.context.cookies(input.page.url()), input.requestedHostname).keys()],
      signal: input.signal,
      quietWindowMs: input.quietWindowMs,
      quietMaxWaitMs: input.quietMaxWaitMs,
      stages: input.stages,
      budgetMs: input.budgetMs,
    });
  } finally {
    input.gate.exitAuxiliaryBudget();
    input.tracker.resume();
  }
}

/**
 * Causa interna del fallo, si la tiene: un timeout durante el arranque del navegador (`setup_timeout`) o un fallo de
 * navegación sin respuesta. Nunca sale al resultado público.
 */
function internalCauseFor(
  failureCode: PublicAuditV2BrowserFailureCode,
  stage: Stage,
  error: unknown,
  stopReason: StopReason,
): NavigationCauseCode | null {
  if (stage === "setup") {
    return failureCode === "browser_launch_failed" && (stopReason.deadlineExceeded || isTimeoutError(error)) ? "setup_timeout" : null;
  }
  const navigationFailed = failureCode === "navigation_timeout" || failureCode === "navigation_failed" || failureCode === "navigation_no_response";
  return navigationFailed && stage === "navigate" ? navigationCauseFor(error, stopReason) : null;
}

/** Causa interna de un fallo de navegación: la parada por plazo gana sobre el error que provoca el cierre. */
function navigationCauseFor(error: unknown, stopReason: StopReason): NavigationCauseCode {
  if (stopReason.deadlineExceeded) return "navigation_deadline_exceeded";
  if (error instanceof BrowserObservationError && error.causeCode !== null) return error.causeCode;
  return navigationCauseOf(error);
}

/**
 * Posee el navegador y el contexto para cerrarlos una sola vez, en cualquier momento del ciclo.
 * Cerrar extrae las referencias: un cierre posterior no hace nada, y un navegador devuelto tras una
 * señal abortada se cierra en el `finally` de la observación.
 */
class BrowserSession {
  private browser: Browser | undefined;
  private context: BrowserContext | undefined;
  /** Contextos auxiliares (prueba «repetido»): se cierran junto con la sesión aunque la prueba siga en curso. */
  private readonly extraContexts = new Set<BrowserContext>();

  attachBrowser(browser: Browser): void {
    this.browser = browser;
  }

  attachContext(context: BrowserContext): void {
    this.context = context;
  }

  attachExtraContext(context: BrowserContext): void {
    this.extraContexts.add(context);
  }

  async close(): Promise<void> {
    const { context, browser } = this;
    this.context = undefined;
    this.browser = undefined;
    const extras = [...this.extraContexts];
    this.extraContexts.clear();
    await Promise.all(extras.map((extra) => extra.close().catch(() => undefined)));
    await context?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
  }
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new BrowserObservationError("observation_aborted");
}

/** Cierra cualquier página del contexto que no sea la auditada (popups y ventanas abiertas por la portada). */
function failedObservation(
  failureCode: PublicAuditV2BrowserFailureCode,
  requestedHostname: string,
  discardedEntries: number,
  now: () => Date,
): PublicAuditV2BrowserObservation {
  return {
    status: "failed",
    failureCode,
    requestedHostname,
    observedAt: now().toISOString(),
    pageLoad: null,
    pendingRequestCount: null,
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
    discardedEntries,
  };
}

/** El motivo de parada tiene prioridad: el error que provoca el cierre no decide el código. */
function classifyFailure(
  error: unknown,
  stage: Stage,
  stopReason: StopReason,
  externalSignal: AbortSignal,
): PublicAuditV2BrowserFailureCode {
  if (stopReason.budgetExceeded) return "request_budget_exceeded";
  if (stopReason.deadlineExceeded) return stage === "setup" ? "browser_launch_failed" : "navigation_timeout";
  if (externalSignal.aborted) return "observation_aborted";
  if (error instanceof BrowserObservationError) return error.failureCode;
  // Un plazo agotado durante el arranque es un fallo de lanzamiento, no de navegación (`setup_timeout` como causa interna).
  if (stage === "setup") return "browser_launch_failed";
  // Sin respuesta HTTP del documento principal: un timeout de navegación es navigation_timeout; cualquier otro error
  // inmediato de red (conexión rechazada, DNS, proxy inalcanzable) es navigation_failed.
  if (stage === "navigate") return isTimeoutError(error) ? "navigation_timeout" : "navigation_failed";
  return "observation_read_failed";
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

function buildLaunchOptions(proxyServer: string, timeoutMs: number): BrowserLaunchOptions {
  return {
    headless: true,
    args: [...LAUNCH_ARGS],
    timeout: timeoutMs,
    proxy: { server: proxyServer, bypass: "<-loopback>" },
  };
}

/** Valores de las cookies que el catálogo documenta por nombre como de analítica o publicidad. Solo en memoria. */
function measurementValuesOf(
  cookies: readonly { name: string; domain: string; value: string }[],
  siteHostname: string,
): Map<string, "analytics" | "advertising"> {
  const { classifier } = createDefaultPublicAuditTrackerCatalogV2();
  const values = new Map<string, "analytics" | "advertising">();
  for (const { name, domain, value } of cookies) {
    const found = classifier.classifyTrackerCookie(name, domain.replace(/^\./u, ""), siteHostname);
    if (!found.recognized || value.length < MIN_IDENTIFIER_VALUE_LENGTH) continue;
    if (found.category !== "analytics" && found.category !== "advertising") continue;
    values.set(value, found.category);
    // Los envíos de Google Analytics llevan solo el identificador, sin el prefijo de versión de la cookie.
    const bare = /^GA1\.\d\.(.+)$/u.exec(value)?.[1];
    if (bare !== undefined) values.set(bare, found.category);
  }
  return values;
}

/** Valores de cookies y almacenamiento, solo en memoria, para reconocer los que viajan en una petición. */
/** El proveedor de cada uno de esos valores. */
function measurementProvidersOf(
  cookies: readonly { name: string; domain: string; value: string }[],
  siteHostname: string,
): Map<string, string> {
  const { classifier } = createDefaultPublicAuditTrackerCatalogV2();
  const providers = new Map<string, string>();
  for (const cookie of cookies) {
    const found = classifier.classifyTrackerCookie(cookie.name, cookie.domain.replace(/^\./u, ""), siteHostname);
    if (found.providerId === null) continue;
    for (const value of measurementValuesOf([cookie], siteHostname).keys()) providers.set(value, found.providerId);
  }
  return providers;
}

async function storedValuesOf(
  page: Page,
  context: BrowserContext,
  cookies: readonly { value: string }[],
): Promise<{ values: Set<string>; read: boolean }> {
  // Sin lectura del almacenamiento quedan las cookies: nunca se afirma menos identificación de la observada.
  const storage = await readStoredIdentifierValues(page, context).catch(() => null);
  return { values: new Set(storedIdentifierLeaves([...cookies.map(({ value }) => value), ...storage ?? []])), read: storage !== null };
}
