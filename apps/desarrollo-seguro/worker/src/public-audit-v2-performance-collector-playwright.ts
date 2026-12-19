import { chromium, type Browser, type BrowserContext, type CDPSession, type Page, type Request } from "playwright";
import { isThirdPartyPrivacyHost } from "@desarrolloseguro/core";
import type { BrowserLauncher } from "./public-audit-v2-browser-observation.js";
import { parseObservationProxyUrl } from "./public-audit-v2-browser-proxy.js";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import { installRequestGate, type PrivacyBrowserRequestLedger } from "./privacy-browser-request-recorder.js";
import { applyPerformanceThrottling, type PerformanceCdpCommand } from "./public-audit-v2-performance-collector-throttling.js";
import { PERFORMANCE_CAPTURE_INIT_SCRIPT, PERFORMANCE_CAPTURE_READ_EXPRESSION } from "./public-audit-v2-performance-collector-capture-script.js";
import type {
  PerformanceByteSink,
  PerformanceCaptureReading,
  PerformanceProfileSession,
  PerformanceProfileSessionOptions,
  PerformanceSessionPort,
} from "./public-audit-v2-performance-collector-session.js";
import type { PerformanceCollectorProfileSettings } from "./public-audit-v2-performance-collector-profiles.js";

/**
 * Adaptador de Playwright para el colector de rendimiento V2 (tarea 6). Es la única pieza que toca el navegador:
 * abre un contexto nuevo por perfil, instala la puerta de peticiones (la misma que el resto de V2, con su cupo
 * auxiliar), el script de observación, la limitación CDP y el recuento de bytes por petición terminada.
 *
 * Reglas: el navegador sale solo por el proxy de egreso (`launchPublicAuditV2PerformanceBrowser`), no se pulsa
 * ningún control, no se sirve ningún service worker ni WebSocket, y el contexto se cierra siempre.
 */

const PERFORMANCE_LAUNCH_ARGS = [
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--no-first-run",
  "--disable-dev-shm-usage",
];
const LAUNCH_TIMEOUT_MS = 30_000;
const defaultLauncher: BrowserLauncher = (options) => chromium.launch(options);

/** Lanza Chromium headless con el proxy de egreso obligatorio. Un proxy no válido impide lanzar el navegador. */
export async function launchPublicAuditV2PerformanceBrowser(options: {
  readonly proxyUrl: string;
  readonly launcher?: BrowserLauncher;
}): Promise<Browser> {
  const server = parseObservationProxyUrl(options.proxyUrl);
  if (server === null) throw new Error("performance_collector_proxy_invalid");
  return (options.launcher ?? defaultLauncher)({
    headless: true,
    args: PERFORMANCE_LAUNCH_ARGS,
    timeout: LAUNCH_TIMEOUT_MS,
    proxy: { server, bypass: "<-loopback>" },
  });
}

/** Puerto de sesiones sobre un navegador ya lanzado. Cada sesión abre su propio contexto. */
export function createPlaywrightPerformanceSessionPort(browser: Browser): PerformanceSessionPort {
  return {
    openProfileSession: (options) => PlaywrightProfileSession.open(browser, options),
  };
}

class PlaywrightProfileSession implements PerformanceProfileSession {
  private readonly pendingByteCounts = new Set<Promise<void>>();
  private byteCountFailed = false;

  private constructor(
    private readonly context: BrowserContext,
    private readonly page: Page,
    private readonly cdp: CDPSession,
    private readonly settings: PerformanceCollectorProfileSettings,
    private readonly bytes: PerformanceByteSink,
  ) {}

  static async open(browser: Browser, options: PerformanceProfileSessionOptions): Promise<PerformanceProfileSession> {
    const { settings } = options;
    const context = await browser.newContext({
      viewport: { width: settings.viewport.width, height: settings.viewport.height },
      isMobile: settings.isMobile,
      hasTouch: settings.hasTouch,
      acceptDownloads: false,
      serviceWorkers: "block",
    });
    try {
      // La puerta se usa en modo auxiliar: el cupo que cuenta las peticiones es el del perfil (`options.requests`).
      // El `maxRequests` del constructor no se aplica en ese modo; solo debe ser un entero válido.
      const gate = new PrivacyBrowserRequestGate({
        requestedHostname: options.targetHostname,
        isThirdPartyHost: isThirdPartyPrivacyHost,
        maxRequests: 1,
      });
      gate.enterAuxiliaryBudget(options.requests);
      await installRequestGate(context, gate, emptyLedger());
      const page = await context.newPage();
      await page.addInitScript({ content: PERFORMANCE_CAPTURE_INIT_SCRIPT });
      const cdp = await context.newCDPSession(page);
      const session = new PlaywrightProfileSession(context, page, cdp, settings, options.bytes);
      page.on("requestfinished", (request: Request) => session.countFinishedRequest(request));
      return session;
    } catch (error) {
      await context.close().catch(() => undefined);
      throw error;
    }
  }

  async applyThrottling(): Promise<void> {
    const cdp = this.cdp;
    await applyPerformanceThrottling(
      { send: (method: PerformanceCdpCommand, params?: Record<string, unknown>) => cdp.send(method, params as never) },
      this.settings,
    );
  }

  async navigate(url: string, timeoutMs: number): Promise<void> {
    await this.page.goto(url, { waitUntil: "load", timeout: timeoutMs });
  }

  async waitMs(ms: number): Promise<void> {
    await this.page.waitForTimeout(ms);
  }

  async readCapture(): Promise<PerformanceCaptureReading> {
    await Promise.all([...this.pendingByteCounts]);
    const raw: unknown = await this.page.evaluate(PERFORMANCE_CAPTURE_READ_EXPRESSION);
    return { raw, byteCountsComplete: !this.byteCountFailed };
  }

  async close(): Promise<void> {
    await this.context.close();
  }

  /** Suma cabeceras y cuerpo recibidos de una petición terminada. Si el cupo no admite más, cierra el contexto. */
  private countFinishedRequest(request: Request): void {
    const pending: Promise<void> = request
      .sizes()
      .then(
        (sizes) => {
          const admitted = this.bytes.recordReceivedBytes(sizes.responseBodySize + sizes.responseHeadersSize);
          if (!admitted) void this.context.close().catch(() => undefined);
        },
        () => {
          this.byteCountFailed = true;
        },
      )
      .finally(() => {
        this.pendingByteCounts.delete(pending);
      });
    this.pendingByteCounts.add(pending);
  }
}

function emptyLedger(): PrivacyBrowserRequestLedger {
  return { requestCount: 0, blockedRequestCount: 0, thirdPartyRequestHosts: new Set(), signalHosts: new Set(), overflow: false };
}
