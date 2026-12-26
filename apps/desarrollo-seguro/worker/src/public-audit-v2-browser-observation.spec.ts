import { readFileSync } from "node:fs";
import type { Browser } from "playwright";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_OBSERVATION_TIMEOUT_MS,
  DEFAULT_QUIET_MAX_WAIT_MS,
  DEFAULT_QUIET_WINDOW_MS,
  hasIdentifierParam,
  observePublicAuditV2BeforeChoice,
  type BrowserLaunchOptions,
  type BrowserLauncher,
} from "./public-audit-v2-browser-observation.js";
import type { PublicAuditV2AfterReject } from "./public-audit-v2-browser-observation-types.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { collectPublicAuditV2LiPanelControls } from "./public-audit-v2-li-options-panel-collector.js";
import type { PublicAuditV2AfterObserveContext } from "./public-audit-v2-browser-observation.js";
import { COOKIELESS_AUX_HARD_DEADLINE_MS, COOKIELESS_AUX_MAX_REQUESTS } from "./public-audit-v2-cookieless-aux-budget.js";
import type { PublicAuditV2CookielessDiagnostic } from "./public-audit-v2-cookieless-diagnostics.js";
import {
  MAX_COOKIES,
  MAX_OBSERVATION_DURATION_MS,
  MAX_OBSERVATION_RECEIVED_BYTES,
  MAX_OBSERVATION_REQUESTS,
  MAX_STORAGE_KEYS,
  MAX_THIRD_PARTY_REQUESTS,
} from "./public-audit-v2-browser-observation-types.js";

const SECRET_COOKIE = "SECRET_COOKIE_VALUE_7f3a";
const SECRET_STORAGE = "SECRET_STORAGE_VALUE_91bc";
const SECRET_QUERY = "SECRET_QUERY_VALUE_55";
const FIXED_NOW = new Date("2026-12-16T10:00:00.000Z");
const now = (): Date => FIXED_NOW;
const EMPTY_STORAGE = { localKeys: [], sessionKeys: [], indexedDbNames: [] };
const PROXY_URL = "http://127.0.0.1:3128";

type Listener = (arg: unknown) => void;

class FakeRequest {
  constructor(
    private readonly address: string,
    private readonly type = "script",
    private readonly bytes = 0,
    private readonly verb = "GET",
    private readonly body: Buffer | null = null,
  ) {}
  postDataBuffer(): Buffer | null {
    return this.body;
  }
  url(): string {
    return this.address;
  }
  method(): string {
    return this.verb;
  }
  resourceType(): string {
    return this.type;
  }
  async sizes(): Promise<{ responseBodySize: number; responseHeadersSize: number }> {
    return { responseBodySize: this.bytes, responseHeadersSize: 0 };
  }
}

type RouteHandler = (route: FakeRoute) => Promise<void>;

/** Ruta falsa de Playwright: registra si la petición se continuó o se abortó. */
class FakeRoute {
  readonly outcomes: string[] = [];
  constructor(private readonly request_: FakeRequest) {}
  request(): FakeRequest {
    return this.request_;
  }
  async fallback(): Promise<void> {
    this.outcomes.push("fallback");
  }
  async abort(reason?: string): Promise<void> {
    this.outcomes.push(`abort:${reason ?? ""}`);
  }
}

class FakeResponse {
  constructor(private readonly request_: FakeRequest, private readonly code: number) {}
  request(): FakeRequest {
    return this.request_;
  }
  status(): number {
    return this.code;
  }
  headers(): Record<string, string> {
    return {};
  }
}

class FakeFrame {
  constructor(private readonly address: string, private readonly payload: unknown, private readonly error?: Error) {}
  url(): string {
    return this.address;
  }
  async evaluate(): Promise<unknown> {
    if (this.error) throw this.error;
    return this.payload;
  }
}

/** Página falsa: registra cualquier intento de interacción en `interactions`. */
class FakePage {
  readonly listeners = new Map<string, Listener[]>();
  readonly interactions: string[] = [];
  readonly gotoCalls: Array<{ url: string; options: unknown }> = [];
  /** URL de la página principal tras la navegación; por defecto la solicitada, o la que el test fije (redirección). */
  finalUrl = "";
  closed = false;
  /** Código HTTP de la respuesta del documento principal; `null` simula una navegación sin respuesta. */
  statusCode: number | null = 200;
  /** Si `false`, la página nunca dispara `load` (simula un recurso colgado). */
  loadEvent = true;

  /** Número de recargas de la página (prueba sin cookies). */
  reloads = 0;

  constructor(
    private readonly frameList: FakeFrame[],
    private readonly onGoto: (page: FakePage) => Promise<void>,
    private readonly contextEmit: (event: string, arg: unknown) => void,
    private readonly onReload: (page: FakePage) => Promise<void> = async () => undefined,
  ) {}

  on(event: string, listener: Listener): void {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
  }
  emit(event: string, arg: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(arg);
  }
  async goto(url: string, options: unknown): Promise<FakeResponse | null> {
    this.gotoCalls.push({ url, options });
    this.finalUrl = url;
    await this.onGoto(this);
    if (this.loadEvent) this.emit("load", undefined);
    if (this.statusCode === null) return null;
    return new FakeResponse(new FakeRequest(url, "document"), this.statusCode);
  }
  /** Recarga: peticiones que el test emite, luego `load` como en el navegador. */
  async reload(): Promise<FakeResponse> {
    this.reloads += 1;
    await this.onReload(this);
    this.emit("load", undefined);
    return new FakeResponse(new FakeRequest(this.finalUrl, "document"), 200);
  }
  /** Lectura de almacenamiento de la página: vacía, salvo que el test la sustituya. */
  async evaluate(): Promise<{ local: string[]; session: string[] }> {
    return { local: [], session: [] };
  }
  url(): string {
    return this.finalUrl;
  }
  frames(): FakeFrame[] {
    return this.frameList;
  }
  /** Abre una ventana nueva desde el contexto (popup o la propia página auditada). */
  openPage(page: unknown): void {
    this.contextEmit("page", page);
  }
  async close(): Promise<void> {
    this.closed = true;
  }
  click(): void {
    this.interactions.push("click");
  }
  fill(): void {
    this.interactions.push("fill");
  }
  type(): void {
    this.interactions.push("type");
  }
  press(): void {
    this.interactions.push("press");
  }
  check(): void {
    this.interactions.push("check");
  }
  tap(): void {
    this.interactions.push("tap");
  }
  hover(): void {
    this.interactions.push("hover");
  }
  dispatchEvent(): void {
    this.interactions.push("dispatchEvent");
  }
  selectOption(): void {
    this.interactions.push("selectOption");
  }
}

type HarnessOptions = {
  cookies?: unknown[];
  cookiesError?: Error;
  frames?: FakeFrame[];
  onGoto?: (page: FakePage) => Promise<void>;
  launchError?: Error;
  gotoError?: Error;
  /** Código HTTP del documento principal; `null` para una navegación sin respuesta. Por defecto 200. */
  status?: number | null;
  /** `false` para que la página no dispare `load`. Por defecto `true`. */
  loadEvent?: boolean;
  /** Peticiones que emite cada recarga de la página, a través de la puerta del contexto principal. */
  onReload?: (page: FakePage) => Promise<void>;
};

function createHarness(options: HarnessOptions = {}) {
  const frames = options.frames ?? [new FakeFrame("https://example.es/", EMPTY_STORAGE)];
  const contextListeners = new Map<string, Listener[]>();
  const contextEmit = (event: string, arg: unknown): void => {
    for (const listener of contextListeners.get(event) ?? []) listener(arg);
  };
  const page = new FakePage(
    frames,
    async (current) => {
      if (options.gotoError) throw options.gotoError;
      await options.onGoto?.(current);
    },
    contextEmit,
    async (current) => options.onReload?.(current),
  );
  page.statusCode = options.status === undefined ? 200 : options.status;
  page.loadEvent = options.loadEvent ?? true;
  const routes: { handler?: RouteHandler } = {};
  const context = {
    cookies: vi.fn(async () => {
      if (options.cookiesError) throw options.cookiesError;
      return options.cookies ?? [];
    }),
    close: vi.fn(async () => undefined),
    newPage: vi.fn(async () => page),
    on: vi.fn((event: string, listener: Listener) => {
      contextListeners.set(event, [...(contextListeners.get(event) ?? []), listener]);
    }),
    route: vi.fn(async (_pattern: string, handler: RouteHandler) => {
      routes.handler = handler;
    }),
    routeWebSocket: vi.fn(async () => undefined),
  };
  const browser = {
    newContext: vi.fn(async () => context),
    close: vi.fn(async () => undefined),
  };
  const launches: BrowserLaunchOptions[] = [];
  const launcher = vi.fn(async (launchOptions: BrowserLaunchOptions) => {
    launches.push(launchOptions);
    if (options.launchError) throw options.launchError;
    return browser as unknown as Browser;
  });
  /** Simula una petición que la puerta intercepta; devuelve la ruta para comprobar si se continuó o abortó. */
  const intercept = async (request: FakeRequest): Promise<FakeRoute> => {
    const route = new FakeRoute(request);
    if (!routes.handler) throw new Error("route_not_installed");
    await routes.handler(route);
    return route;
  };
  return { page, context, browser, launcher, launches, intercept };
}

function observe(
  harness: ReturnType<typeof createHarness>,
  overrides: Partial<Parameters<typeof observePublicAuditV2BeforeChoice>[0]> = {},
) {
  return observePublicAuditV2BeforeChoice({
    targetUrl: "https://example.es/",
    proxyUrl: PROXY_URL,
    signal: new AbortController().signal,
    launcher: harness.launcher as unknown as BrowserLauncher,
    quietWindowMs: 0,
    quietMaxWaitMs: 200,
    now,
    ...overrides,
  });
}

function thirdPartyCookieWith(extra: Record<string, unknown>) {
  return {
    name: "sid_public",
    value: SECRET_COOKIE,
    domain: ".Example.ES",
    path: "/",
    expires: -1,
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    ...extra,
  };
}

describe("observePublicAuditV2BeforeChoice", () => {
  it("never calls interaction methods on the page", async () => {
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("request", new FakeRequest("https://tracker.example.org/t.js?id=1"));
      },
      cookies: [thirdPartyCookieWith({})],
    });
    const result = await observe(harness);
    expect(result.status).toBe("observed");
    expect(harness.page.interactions).toEqual([]);
  });

  it("projects only the allowed cookie fields and never includes the cookie value", async () => {
    const harness = createHarness({
      cookies: [
        thirdPartyCookieWith({}),
        thirdPartyCookieWith({ name: "persistent", expires: 1_900_000_000, sameSite: "Strict", httpOnly: false, secure: false }),
        thirdPartyCookieWith({ name: "none_site", sameSite: "None" }),
      ],
    });
    const result = await observe(harness);
    expect(result.status).toBe("observed");
    expect(result.cookies).toEqual([
      { name: "sid_public", domain: "example.es", secure: true, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown" },
      { name: "persistent", domain: "example.es", secure: false, httpOnly: false, sameSite: "strict", session: false, setBy: "unknown" },
      { name: "none_site", domain: "example.es", secure: true, httpOnly: true, sameSite: "none", session: true, setBy: "unknown" },
    ]);
    expect(JSON.stringify(result)).not.toContain(SECRET_COOKIE);
    expect(Object.keys(result.cookies[0]!).sort()).toEqual(
      ["domain", "httpOnly", "name", "sameSite", "secure", "session", "setBy"],
    );
  });

  it("reads storage key names only, even when the frame payload carries values", async () => {
    const harness = createHarness({
      frames: [
        new FakeFrame("https://example.es/", {
          localKeys: ["consent_state"],
          sessionKeys: ["visit"],
          indexedDbNames: ["app-db", null],
          value: SECRET_STORAGE,
        }),
        new FakeFrame("about:blank", EMPTY_STORAGE),
        new FakeFrame("https://cdn.example.net/frame.html", { localKeys: ["pixel"], sessionKeys: [], indexedDbNames: [] }),
      ],
    });
    const result = await observe(harness);
    expect(result.status).toBe("observed");
    expect(result.webStorage).toEqual([
      { storageKind: "local_storage", keyName: "consent_state", hostname: "example.es" },
      { storageKind: "session_storage", keyName: "visit", hostname: "example.es" },
      { storageKind: "indexed_db", keyName: "app-db", hostname: "example.es" },
      { storageKind: "local_storage", keyName: "pixel", hostname: "cdn.example.net" },
    ]);
    expect(result.discardedEntries).toBe(1);
    expect(JSON.stringify(result)).not.toContain(SECRET_STORAGE);
  });

  it("records third-party requests with outcomes and identifier flags, never URLs", async () => {
    const completed = new FakeRequest(`https://tracker.example.org/pixel.gif?uid=${SECRET_QUERY}`, "image");
    const failed = new FakeRequest("https://ads.example.com/a.js?utm_source=x", "script");
    const pending = new FakeRequest("https://cdn.example.net/lib.js?GCLID=abc", "script");
    const sameHost = new FakeRequest("https://example.es/app.js?uid=mine", "script");
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("request", sameHost);
        page.emit("request", completed);
        page.emit("response", new FakeResponse(completed, 200));
        page.emit("request", failed);
        page.emit("requestfailed", failed);
        page.emit("request", pending);
      },
    });
    const result = await observe(harness);
    expect(result.thirdPartyRequests).toEqual([
      { hostname: "tracker.example.org", resourceType: "image", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
      { hostname: "ads.example.com", resourceType: "script", statusCode: null, outcome: "failed", hasIdentifierParam: false },
      { hostname: "cdn.example.net", resourceType: "script", statusCode: null, outcome: "pending", hasIdentifierParam: true },
    ]);
    expect(JSON.stringify(result)).not.toContain(SECRET_QUERY);
    expect(JSON.stringify(result)).not.toContain("utm_source");
  });

  it("marks only the Clarity collect endpoint, without keeping the path or query", async () => {
    const script = new FakeRequest("https://www.clarity.ms/tag/abc123", "script");
    const collect = new FakeRequest(`https://k.clarity.ms/collect?x=${SECRET_QUERY}`, "xhr");
    const lookalike = new FakeRequest("https://cdn.example.net/collect", "xhr");
    const harness = createHarness({
      onGoto: async (page) => {
        for (const request of [script, collect, lookalike]) page.emit("request", request);
      },
    });
    const result = await observe(harness);
    expect(result.thirdPartyRequests.map((request) => request.documentedEndpoint)).toEqual([undefined, "clarity_collect", undefined]);
    expect(JSON.stringify(result)).not.toContain(SECRET_QUERY);
    expect(JSON.stringify(result)).not.toContain("tag/abc123");
  });

  it("counts requests with invalid hostnames as discarded without listing them", async () => {
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("request", new FakeRequest("data:image/png;base64,AAAA", "image"));
        page.emit("request", new FakeRequest("http://127.0.0.1/ip.js", "script"));
      },
    });
    const result = await observe(harness);
    expect(result.status).toBe("observed");
    expect(result.discardedEntries).toBe(2);
    expect(result.thirdPartyRequests).toEqual([]);
  });

  it("detects identifier parameters from the closed list only", () => {
    expect(hasIdentifierParam("https://t.example.org/p?UID=1")).toBe(true);
    expect(hasIdentifierParam("https://t.example.org/p?fbclid=1")).toBe(true);
    expect(hasIdentifierParam("https://t.example.org/p?cd=1")).toBe(false);
    expect(hasIdentifierParam("https://t.example.org/p?id=5&uid=7")).toBe(true);
    expect(hasIdentifierParam("https://t.example.org/p?utm_source=a&page=2")).toBe(false);
    expect(hasIdentifierParam("https://t.example.org/p")).toBe(false);
  });

  it("fails with request_budget_exceeded instead of truncating third-party requests", async () => {
    const harness = createHarness({
      onGoto: async (page) => {
        for (let index = 0; index <= MAX_THIRD_PARTY_REQUESTS; index += 1) {
          page.emit("request", new FakeRequest(`https://t${index}.example.org/a.js`));
        }
      },
    });
    const result = await observe(harness);
    expect(result).toMatchObject({ status: "failed", failureCode: "request_budget_exceeded", cookies: [], webStorage: [], thirdPartyRequests: [] });
  });

  it("accepts exactly MAX_THIRD_PARTY_REQUESTS third-party requests", async () => {
    const harness = createHarness({
      onGoto: async (page) => {
        for (let index = 0; index < MAX_THIRD_PARTY_REQUESTS; index += 1) {
          page.emit("request", new FakeRequest(`https://t${index}.example.org/a.js`));
        }
      },
    });
    const result = await observe(harness);
    expect(result.status).toBe("observed");
    expect(result.thirdPartyRequests).toHaveLength(MAX_THIRD_PARTY_REQUESTS);
  });

  it("fails with request_budget_exceeded when cookies or storage keys exceed their limits", async () => {
    const cookies = Array.from({ length: MAX_COOKIES + 1 }, (_, index) => thirdPartyCookieWith({ name: `c${index}` }));
    const cookieResult = await observe(createHarness({ cookies }));
    expect(cookieResult).toMatchObject({ status: "failed", failureCode: "request_budget_exceeded" });

    const localKeys = Array.from({ length: MAX_STORAGE_KEYS + 1 }, (_, index) => `k${index}`);
    const storageResult = await observe(
      createHarness({ frames: [new FakeFrame("https://example.es/", { localKeys, sessionKeys: [], indexedDbNames: [] })] }),
    );
    expect(storageResult).toMatchObject({ status: "failed", failureCode: "request_budget_exceeded", webStorage: [] });
  });

  it("does not launch a browser when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const harness = createHarness();
    const result = await observe(harness, { signal: controller.signal });
    expect(result).toMatchObject({ status: "failed", failureCode: "observation_aborted", requestedHostname: "example.es" });
    expect(harness.launcher).not.toHaveBeenCalled();
  });

  it("aborts while waiting for the network to settle, closes browser and context, and reports observation_aborted", async () => {
    const controller = new AbortController();
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("request", new FakeRequest("https://cdn.example.net/slow.js"));
        setTimeout(() => controller.abort(), 10);
      },
    });
    const result = await observe(harness, { signal: controller.signal, quietWindowMs: 10_000, quietMaxWaitMs: 10_000 });
    expect(result).toMatchObject({ status: "failed", failureCode: "observation_aborted" });
    expect(harness.context.close).toHaveBeenCalledTimes(1);
    expect(harness.browser.close).toHaveBeenCalledTimes(1);
  });

  it("closes a browser returned after the signal aborted during the launch, and never opens a context", async () => {
    const controller = new AbortController();
    const browser = { newContext: vi.fn(), close: vi.fn(async () => undefined) };
    let releaseLaunch: (value: Browser) => void = () => undefined;
    const launcher = vi.fn(() => {
      controller.abort();
      return new Promise<Browser>((resolve) => {
        releaseLaunch = resolve;
      });
    });
    const pending = observePublicAuditV2BeforeChoice({
      targetUrl: "https://example.es/",
      proxyUrl: PROXY_URL,
      signal: controller.signal,
      launcher: launcher as unknown as BrowserLauncher,
      quietWindowMs: 0,
      quietMaxWaitMs: 200,
      now,
    });
    releaseLaunch(browser as unknown as Browser);
    const result = await pending;
    expect(result).toMatchObject({ status: "failed", failureCode: "observation_aborted" });
    expect(browser.newContext).not.toHaveBeenCalled();
    expect(browser.close).toHaveBeenCalledTimes(1);
  });

  it("closes context and browser in finally after a navigation timeout", async () => {
    const timeout = new Error("page.goto: Timeout 30000ms exceeded.");
    timeout.name = "TimeoutError";
    const harness = createHarness({ gotoError: timeout });
    const result = await observe(harness);
    expect(result).toMatchObject({ status: "failed", failureCode: "navigation_timeout" });
    expect(harness.context.close).toHaveBeenCalledTimes(1);
    expect(harness.browser.close).toHaveBeenCalledTimes(1);
  });

  it("maps an immediate network error without response to navigation_failed with a closed internal cause, and passes the timeout to goto", async () => {
    const harness = createHarness({ gotoError: new Error("net::ERR_NAME_NOT_RESOLVED at https://example.es/") });
    const onDiagnostic = vi.fn();
    const result = await observe(harness, { timeoutMs: 1234, onDiagnostic });
    expect(result).toMatchObject({ status: "failed", failureCode: "navigation_failed", pageLoad: null, pendingRequestCount: null });
    expect(harness.page.gotoCalls).toEqual([{ url: "https://example.es/", options: { waitUntil: "commit", timeout: 1234 } }]);
    expect(onDiagnostic).toHaveBeenCalledWith({ stage: "observe", pageLoad: null, pendingRequestCount: null, causeCode: "navigation_dns_failed" });
    expect(JSON.stringify(result)).not.toContain("ERR_NAME");
    expect(harness.context.close).toHaveBeenCalledTimes(1);
  });

  it("maps launch errors to browser_launch_failed without throwing", async () => {
    const harness = createHarness({ launchError: new Error("executable missing") });
    const result = await observe(harness);
    expect(result).toMatchObject({ status: "failed", failureCode: "browser_launch_failed", requestedHostname: "example.es" });
  });

  it("records setup_timeout as the internal cause when the browser launch times out, without leaking the raw error", async () => {
    const timeout = new Error("browserType.launch: Timeout 1234ms exceeded at /private/path");
    timeout.name = "TimeoutError";
    const onDiagnostic = vi.fn();
    const harness = createHarness({ launchError: timeout });
    const result = await observe(harness, { onDiagnostic });
    expect(result).toMatchObject({ status: "failed", failureCode: "browser_launch_failed", pageLoad: null, pendingRequestCount: null });
    expect(onDiagnostic).toHaveBeenCalledWith({ stage: "observe", pageLoad: null, pendingRequestCount: null, causeCode: "setup_timeout" });
    expect(JSON.stringify(result)).not.toContain("private/path");
  });

  it("maps a launch that outlives the whole budget to browser_launch_failed with setup_timeout, not navigation_timeout", async () => {
    const onDiagnostic = vi.fn();
    const launcher = vi.fn(() => new Promise<Browser>((_resolve, reject) => setTimeout(() => reject(new Error("closed")), 200)));
    const result = await observe(createHarness(), {
      launcher: launcher as unknown as BrowserLauncher,
      timeoutMs: 20,
      quietMaxWaitMs: 0,
      onDiagnostic,
    });
    expect(result).toMatchObject({ status: "failed", failureCode: "browser_launch_failed", pageLoad: null, pendingRequestCount: null });
    expect(onDiagnostic).toHaveBeenCalledWith({ stage: "observe", pageLoad: null, pendingRequestCount: null, causeCode: "setup_timeout" });
  });

  it("passes the timeout to the browser launch, so a hung launch cannot outlive the observation budget", async () => {
    const harness = createHarness();
    await observe(harness, { timeoutMs: 1234 });
    expect(harness.launches[0]).toMatchObject({ timeout: 1234 });
  });

  it("creates the context without downloads and with service workers blocked", async () => {
    const harness = createHarness();
    await observe(harness);
    expect(harness.browser.newContext).toHaveBeenCalledWith({ acceptDownloads: false, serviceWorkers: "block" });
  });

  it("closes pages opened by the audited page and leaves the audited page open", async () => {
    const popup = { close: vi.fn(async () => undefined) };
    const harness = createHarness({
      onGoto: async (page) => {
        page.openPage(popup);
        page.openPage(page);
      },
    });
    const result = await observe(harness);
    expect(result.status).toBe("observed");
    expect(popup.close).toHaveBeenCalledTimes(1);
    expect(harness.page.closed).toBe(false);
  });

  it("maps a failing cookie read after the load to observation_read_failed", async () => {
    const harness = createHarness({ cookiesError: new Error("Target page, context or browser has been closed") });
    const result = await observe(harness);
    expect(result).toMatchObject({ status: "failed", failureCode: "observation_read_failed" });
    expect(harness.context.close).toHaveBeenCalledTimes(1);
    expect(harness.browser.close).toHaveBeenCalledTimes(1);
  });

  it("ignores a frame that cannot expose its storage and counts it as discarded, keeping the audited page facts", async () => {
    const harness = createHarness({
      frames: [
        new FakeFrame("https://example.es/", { localKeys: ["theme"], sessionKeys: [], indexedDbNames: [] }),
        new FakeFrame("https://sandbox.example.net/", EMPTY_STORAGE, new Error("SecurityError: access denied")),
      ],
    });
    const result = await observe(harness);
    expect(result).toMatchObject({
      status: "observed",
      webStorage: [expect.objectContaining({ keyName: "theme" })],
      discardedEntries: 1,
    });
  });

  it.each([
    "ftp://example.es/",
    "https://127.0.0.1/",
  ])("returns invalid_target with an empty hostname for %s without launching", async (targetUrl) => {
    const harness = createHarness();
    const result = await observe(harness, { targetUrl });
    expect(result).toMatchObject({ status: "failed", failureCode: "invalid_target", requestedHostname: "" });
    expect(harness.launcher).not.toHaveBeenCalled();
  });

  it.each([
    ["an empty string", ""],
    ["a socks5 proxy", "socks5://127.0.0.1:1080"],
    ["an https proxy", "https://127.0.0.1:3128"],
    ["a proxy with credentials", "http://user:secret@127.0.0.1:3128"],
    ["a proxy with a path", "http://127.0.0.1:3128/egress"],
    ["a proxy with a query", "http://127.0.0.1:3128/?x=1"],
    ["a proxy without host", "http://"],
    ["a malformed proxy", "http//127.0.0.1"],
  ])("rejects %s as invalid_proxy before launching any browser", async (_label, proxyUrl) => {
    const harness = createHarness();
    const result = await observe(harness, { proxyUrl });
    expect(result).toMatchObject({ status: "failed", failureCode: "invalid_proxy", requestedHostname: "example.es" });
    expect(harness.launcher).not.toHaveBeenCalled();
  });

  it("launches headless with the validated proxy, loopback bypass and the observation budget", async () => {
    const harness = createHarness();
    await observe(harness, { proxyUrl: "http://proxy.internal:3128/" });
    expect(harness.launches[0]).toMatchObject({
      headless: true,
      timeout: DEFAULT_OBSERVATION_TIMEOUT_MS,
      proxy: { server: "http://proxy.internal:3128", bypass: "<-loopback>" },
    });
  });

  it("caps the observation timeout at the core budget, never above PRIVACY_BROWSER_BUDGET.durationMs", async () => {
    const harness = createHarness();
    await observe(harness, { timeoutMs: MAX_OBSERVATION_DURATION_MS * 10 });
    expect(harness.launches[0]).toMatchObject({ timeout: MAX_OBSERVATION_DURATION_MS });
    expect(DEFAULT_OBSERVATION_TIMEOUT_MS).toBe(120_000);
    expect(MAX_OBSERVATION_REQUESTS).toBe(1_000);
    expect(MAX_OBSERVATION_RECEIVED_BYTES).toBe(64 * 1024 * 1024);
  });

  it("installs the request gate on the context before the page is created", async () => {
    const harness = createHarness();
    await observe(harness);
    expect(harness.context.route).toHaveBeenCalledWith("**/*", expect.any(Function));
    expect(harness.context.route.mock.invocationCallOrder[0]).toBeLessThan(harness.context.newPage.mock.invocationCallOrder[0]!);
  });

  it("fails with navigation_timeout when the whole observation exceeds its deadline, and closes the browser", async () => {
    const onDiagnostic = vi.fn();
    const harness = createHarness({
      onGoto: () => new Promise<void>((_resolve, reject) => setTimeout(() => reject(new Error("closed")), 200)),
    });
    // Con quietMaxWaitMs a 0 el tope de seguridad coincide con timeoutMs: la parada por plazo gana sobre el error.
    const result = await observe(harness, { timeoutMs: 20, quietMaxWaitMs: 0, onDiagnostic });
    expect(result).toMatchObject({ status: "failed", failureCode: "navigation_timeout" });
    expect(onDiagnostic).toHaveBeenCalledWith(expect.objectContaining({ causeCode: "navigation_deadline_exceeded" }));
    expect(harness.browser.close).toHaveBeenCalledTimes(1);
  });

  it("lists the requests blocked by method as attempts, even when the request event arrives after the block", async () => {
    const blockedAfterEvent = new FakeRequest("https://tracker.example.org/a.js", "script", 0, "POST");
    const blockedBeforeEvent = new FakeRequest("https://ads.example.com/b.js", "script", 0, "POST");
    const allowed = new FakeRequest("https://cdn.example.net/lib.js", "script");
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("request", blockedAfterEvent);
        await harness.intercept(blockedAfterEvent);
        await harness.intercept(blockedBeforeEvent);
        page.emit("request", blockedBeforeEvent);
        page.emit("request", allowed);
        await harness.intercept(allowed);
      },
    });
    const result = await observe(harness);
    expect(result.status).toBe("observed");
    expect(result.thirdPartyRequests).toEqual([
      ...["tracker.example.org", "ads.example.com"].map((hostname) =>
        ({ hostname, resourceType: "script", statusCode: null, outcome: "blocked", hasIdentifierParam: false })),
      { hostname: "cdn.example.net", resourceType: "script", statusCode: null, outcome: "pending", hasIdentifierParam: false },
    ]);
    expect(result.discardedEntries).toBe(0);
  });

  it.each(["before", "after"])("keeps the blocked Clarity upload as an attempt, blocked %s the request event", async (order) => {
    const body = Buffer.from(JSON.stringify({ e: ["0.8.0", 1, 0, 0, "p", SECRET_QUERY, "s1", 1, 1, 0, 0, ""], a: [] }));
    const upload = new FakeRequest("https://k.clarity.ms/collect", "xhr", 0, "POST", body);
    const routes: FakeRoute[] = [];
    const harness = createHarness({
      onGoto: async (page) => {
        if (order === "after") page.emit("request", upload);
        routes.push(await harness.intercept(upload));
        if (order === "before") page.emit("request", upload);
        page.emit("requestfailed", upload);
      },
    });
    const result = await observe(harness);
    expect(routes[0]?.outcomes).toEqual(["abort:blockedbyclient"]);
    expect(result.thirdPartyRequests).toEqual([{
      hostname: "k.clarity.ms", resourceType: "xhr", statusCode: null, outcome: "blocked", hasIdentifierParam: false,
      documentedEndpoint: "clarity_collect", attemptedCategories: ["user_session_ids"],
    }]);
    expect(JSON.stringify(result)).not.toContain(SECRET_QUERY);
  });

  it("aborts blocked requests with blockedbyclient and continues the allowed ones", async () => {
    const blocked = new FakeRequest("https://tracker.example.org/x", "script", 0, "POST");
    const allowed = new FakeRequest("https://cdn.example.net/x.js", "script");
    const routes: FakeRoute[] = [];
    const harness = createHarness({
      onGoto: async () => {
        routes.push(await harness.intercept(blocked), await harness.intercept(allowed));
      },
    });
    await observe(harness);
    const [blockedRoute, allowedRoute] = routes;
    expect(blockedRoute?.outcomes).toEqual(["abort:blockedbyclient"]);
    expect(allowedRoute?.outcomes).toEqual(["fallback"]);
  });

  it("fails with request_budget_exceeded when the gate passes the core request budget", async () => {
    const harness = createHarness({
      onGoto: async () => {
        for (let index = 0; index <= MAX_OBSERVATION_REQUESTS; index += 1) {
          await harness.intercept(new FakeRequest(`https://example.es/asset-${index}.js`));
        }
      },
    });
    const result = await observe(harness);
    expect(result).toMatchObject({ status: "failed", failureCode: "request_budget_exceeded" });
    expect(harness.browser.close).toHaveBeenCalledTimes(1);
  });

  it("fails with request_budget_exceeded when the received bytes exceed the core budget", async () => {
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("requestfinished", new FakeRequest("https://example.es/big.bin", "fetch", MAX_OBSERVATION_RECEIVED_BYTES));
        page.emit("requestfinished", new FakeRequest("https://example.es/more.bin", "fetch", 1));
      },
    });
    const result = await observe(harness);
    expect(result).toMatchObject({ status: "failed", failureCode: "request_budget_exceeded" });
  });

  it("stamps observedAt with the injected clock in UTC ISO format", async () => {
    const result = await observe(createHarness());
    expect(result.observedAt).toBe("2026-12-16T10:00:00.000Z");
  });
});

/*
 * Cargas auxiliares sin cookies con su cupo propio: el desbordamiento o el tope de tiempo degradan solo la prueba que
 * lo sufre; la carga principal y las filas ya medidas se conservan y el contador principal no cambia. Sin navegador.
 */
describe("observePublicAuditV2BeforeChoice: presupuesto propio de las pruebas sin cookies", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Recarga que agota el cupo de peticiones: el test emite más peticiones que el cupo admite. */
  function overflowingReload(harness: () => ReturnType<typeof createHarness>): () => Promise<void> {
    return async () => {
      for (let index = 0; index <= COOKIELESS_AUX_MAX_REQUESTS; index += 1) {
        await harness().intercept(new FakeRequest(`https://example.es/reload-${index}.js`));
      }
    };
  }

  it("degrades only the reload proof when its request budget overflows, and keeps the main load", async () => {
    const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("request", new FakeRequest("https://tracker.example.org/t.js?id=1"));
      },
      onReload: overflowingReload(() => harness),
    });

    const result = await observe(harness, {
      cookieless: { catalog: createDefaultPublicAuditTrackerCatalogV2(), writeDiagnostic: (value) => diagnostics.push(value) },
    });

    // La carga principal se mide antes de las pruebas: la petición del tracker sigue abierta y así queda registrada.
    expect(result).toMatchObject({
      status: "observed",
      pageLoad: "incomplete",
      pendingRequestCount: 1,
      discardedEntries: 0, unreadEntries: 0,
      cookielessIdentifier: { status: "not_measured_budget", completedProofs: [], providers: [] },
    });
    expect(result.thirdPartyRequests).toEqual([expect.objectContaining({ hostname: "tracker.example.org", outcome: "pending" })]);
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_reload", causeCode: "budget_exceeded" }]);
  });

  it("degrades only the after-reject proof when its request budget overflows, and keeps the observation and the main gate", async () => {
    const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];
    const routeOutcomesAfterProof: string[] = [];
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("request", new FakeRequest("https://tracker.example.org/t.js?id=1"));
      },
      onReload: overflowingReload(() => harness),
    });

    const result = await observe(harness, {
      cookieless: { catalog: createDefaultPublicAuditTrackerCatalogV2(), writeDiagnostic: (value) => diagnostics.push(value) },
      afterObserve: async (context) => {
        if (context.measureCookielessAfterReject === undefined) throw new Error("cookieless_measurement_missing");
        const identifier = await context.measureCookielessAfterReject();
        // Una petición posterior de la página principal sigue admitida: el cupo auxiliar no consumió el principal.
        const route = await harness.intercept(new FakeRequest("https://example.es/after-reject.js"));
        routeOutcomesAfterProof.push(...route.outcomes);
        return {
          status: "applied",
          observedAt: FIXED_NOW.toISOString(),
          cookies: [],
          webStorage: [],
          thirdPartyRequests: [],
          pageLoad: "complete",
          pendingRequestCount: 0,
          cookielessIdentifier: identifier,
        };
      },
    });

    expect(result).toMatchObject({
      status: "observed",
      afterReject: { status: "applied", cookielessIdentifier: { status: "not_measured_budget", completedProofs: [], providers: [] } },
    });
    expect(result.thirdPartyRequests).toEqual([expect.objectContaining({ hostname: "tracker.example.org" })]);
    expect(routeOutcomesAfterProof).toEqual(["fallback"]);
    expect(diagnostics.filter((value) => value.stage === "after_reject_reload")).toEqual([
      { type: "public_audit_v2_cookieless_identifier", stage: "after_reject_reload", causeCode: "budget_exceeded" },
    ]);
  });

  it("does not start an auxiliary proof once the hard deadline has passed, and reloads nothing", async () => {
    const realNow = performance.now.bind(performance);
    let offset = 0;
    vi.spyOn(performance, "now").mockImplementation(() => realNow() + offset);
    const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];
    const harness = createHarness({
      // La observación ya superó el tope duro cuando empieza la medición sin cookies.
      onGoto: async () => {
        offset = COOKIELESS_AUX_HARD_DEADLINE_MS;
      },
    });

    const result = await observe(harness, {
      cookieless: { catalog: createDefaultPublicAuditTrackerCatalogV2(), writeDiagnostic: (value) => diagnostics.push(value) },
    });

    expect(result).toMatchObject({ status: "observed", cookielessIdentifier: { status: "not_measured_budget", completedProofs: [], providers: [] } });
    expect(harness.page.reloads).toBe(0);
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_reload", causeCode: "budget_exceeded" }]);
  });
});

describe("observePublicAuditV2BeforeChoice page load completeness", () => {
  it("cuts the quiet wait at the total budget and reports an incomplete observed load, never a failure", async () => {
    const onDiagnostic = vi.fn();
    const hanging = new FakeRequest("https://cdn.example.net/hang.js", "fetch");
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("request", hanging);
      },
    });
    // El plazo de reposo (5 s) es mayor que el presupuesto total (60 ms): manda el presupuesto.
    const started = performance.now();
    const result = await observe(harness, { timeoutMs: 60, quietWindowMs: 10, quietMaxWaitMs: 5_000, onDiagnostic });
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(result).toMatchObject({ status: "observed", failureCode: null, pageLoad: "incomplete", pendingRequestCount: 1 });
    expect(onDiagnostic).toHaveBeenCalledWith(expect.objectContaining({ stage: "observe", pageLoad: "incomplete", pendingRequestCount: 1, causeCode: null }));
    expect(harness.browser.close).toHaveBeenCalledTimes(1);
  });

  it("uses 1 000 ms of quiet window and a 30 000 ms maximum wait from load by default", () => {
    expect(DEFAULT_QUIET_WINDOW_MS).toBe(1_000);
    expect(DEFAULT_QUIET_MAX_WAIT_MS).toBe(30_000);
  });

  it("reports a complete load when the page finishes its requests before the quiet window ends", async () => {
    const script = new FakeRequest("https://example.es/app.js", "script", 10);
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("request", script);
        page.emit("requestfinished", script);
      },
    });
    const result = await observe(harness, { quietWindowMs: 20 });
    expect(result).toMatchObject({ status: "observed", failureCode: null, pageLoad: "complete", pendingRequestCount: 0 });
  });

  it("reports an incomplete load with the open request counted when the network never calms down", async () => {
    const hanging = new FakeRequest(`https://cdn.example.net/poll.js?GCLID=${SECRET_QUERY}`, "fetch");
    const harness = createHarness({
      cookies: [thirdPartyCookieWith({})],
      onGoto: async (page) => {
        page.emit("request", hanging);
      },
    });
    const result = await observe(harness, { quietWindowMs: 10, quietMaxWaitMs: 50 });
    expect(result).toMatchObject({
      status: "observed",
      pageLoad: "incomplete",
      pendingRequestCount: 1,
      thirdPartyRequests: [expect.objectContaining({ hostname: "cdn.example.net", outcome: "pending" })],
    });
    expect(result.cookies).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain(SECRET_QUERY);
  });

  it("restarts the quiet window with a request that opens after load and completes before the window ends", async () => {
    const late = new FakeRequest("https://cdn.example.net/late.js", "script", 5);
    const harness = createHarness({
      onGoto: async (page) => {
        setTimeout(() => page.emit("request", late), 20);
        setTimeout(() => {
          page.emit("response", new FakeResponse(late, 200));
          page.emit("requestfinished", late);
        }, 60);
      },
    });
    const result = await observe(harness, { quietWindowMs: 100, quietMaxWaitMs: 5_000 });
    expect(result).toMatchObject({ status: "observed", pageLoad: "complete", pendingRequestCount: 0 });
    expect(result.thirdPartyRequests).toEqual([
      { hostname: "cdn.example.net", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: false },
    ]);
  });

  it.each([
    [399, "complete"],
    [404, "incomplete"],
    [503, "incomplete"],
  ])("gives pageLoad %s for HTTP %i of the main document even when load and quiet window succeed", async (status, pageLoad) => {
    const harness = createHarness({
      status,
      cookies: [thirdPartyCookieWith({})],
      frames: [new FakeFrame("https://example.es/", { localKeys: ["theme"], sessionKeys: [], indexedDbNames: [] })],
    });
    const result = await observe(harness);
    expect(result).toMatchObject({
      status: "observed",
      pageLoad,
      pendingRequestCount: 0,
      webStorage: [expect.objectContaining({ keyName: "theme" })],
    });
    expect(result.cookies).toHaveLength(1);
  });

  it("marks an incomplete load as timed out only when the wait ran out, never for an HTTP error", async () => {
    const hanging = new FakeRequest("https://cdn.example.net/poll.js", "fetch");
    const timedOut = await observe(createHarness({ onGoto: async (page) => { page.emit("request", hanging); } }),
      { quietWindowMs: 10, quietMaxWaitMs: 50 });
    expect(timedOut).toMatchObject({ pageLoad: "incomplete", loadTimedOut: true });
    expect(await observe(createHarness({ loadEvent: false }), { timeoutMs: 200, quietWindowMs: 10 }))
      .toMatchObject({ pageLoad: "incomplete", loadTimedOut: true });
    expect(await observe(createHarness({ status: 503 }))).not.toHaveProperty("loadTimedOut");
    expect(await observe(createHarness({}))).not.toHaveProperty("loadTimedOut");
  });

  it("observes the load as incomplete when load does not arrive within timeoutMs but the document responded", async () => {
    const stuck = new FakeRequest("https://cdn.example.net/stuck.js", "script");
    const onDiagnostic = vi.fn();
    const harness = createHarness({
      loadEvent: false,
      cookies: [thirdPartyCookieWith({})],
      onGoto: async (page) => {
        page.emit("request", stuck);
      },
    });
    const result = await observe(harness, { timeoutMs: 30, quietMaxWaitMs: 200, onDiagnostic });
    expect(result).toMatchObject({
      status: "observed",
      failureCode: null,
      pageLoad: "incomplete",
      thirdPartyRequests: [expect.objectContaining({ hostname: "cdn.example.net", outcome: "pending" })],
    });
    expect(result.pendingRequestCount).toBeGreaterThan(0);
    expect(result.cookies).toHaveLength(1);
    expect(onDiagnostic).toHaveBeenCalledWith(expect.objectContaining({
      stage: "observe",
      pageLoad: "incomplete",
      pendingRequestCount: result.pendingRequestCount,
      causeCode: null,
    }));
    expect(JSON.stringify(onDiagnostic.mock.calls)).not.toContain("cdn.example.net");
  });

  it("fails with navigation_no_response and no page load when goto returns no response object", async () => {
    const onDiagnostic = vi.fn();
    const harness = createHarness({ status: null });
    const result = await observe(harness, { onDiagnostic });
    expect(result).toEqual(expect.objectContaining({
      status: "failed",
      failureCode: "navigation_no_response",
      pageLoad: null,
      pendingRequestCount: null,
      cookies: [],
    }));
    expect(onDiagnostic).toHaveBeenCalledWith({ stage: "observe", pageLoad: null, pendingRequestCount: null, causeCode: "navigation_no_response" });
    expect(Object.keys(result)).not.toContain("causeCode");
  });

  it("records a closed cause for a navigation that never sends headers, without leaking the raw error", async () => {
    const timeout = new Error("page.goto: Timeout 120000ms exceeded at https://example.es/");
    timeout.name = "TimeoutError";
    const onDiagnostic = vi.fn();
    const harness = createHarness({ gotoError: timeout });
    const result = await observe(harness, { onDiagnostic });
    expect(result).toMatchObject({ status: "failed", failureCode: "navigation_timeout", pageLoad: null, pendingRequestCount: null });
    expect(onDiagnostic).toHaveBeenCalledWith(expect.objectContaining({ causeCode: "navigation_timeout_without_headers" }));
    expect(JSON.stringify(result)).not.toContain("Timeout");
  });
});

describe("observePublicAuditV2BeforeChoice hostile and edge inputs", () => {
  it("does not record the hostname of a URL with credentials, nor its userinfo", async () => {
    const leaking = new FakeRequest("https://user:SECRET_USERINFO@tracker.example.org/p.gif?uid=1", "image");
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("request", leaking);
      },
    });
    const result = await observe(harness);
    expect(result.thirdPartyRequests).toEqual([
      expect.objectContaining({ hostname: "tracker.example.org", hasIdentifierParam: true }),
    ]);
    expect(JSON.stringify(result)).not.toContain("SECRET_USERINFO");
  });

  it("skips frames that are not http(s) without reading their storage or counting them as discarded", async () => {
    const evaluated = vi.fn(async () => ({ localKeys: ["SHOULD_NOT_READ"], sessionKeys: [], indexedDbNames: [] }));
    const aboutBlank = { url: () => "about:blank", evaluate: evaluated };
    const harness = createHarness({
      frames: [new FakeFrame("https://example.es/", EMPTY_STORAGE), aboutBlank as unknown as FakeFrame],
    });
    const result = await observe(harness);
    expect(evaluated).not.toHaveBeenCalled();
    expect(result.webStorage).toEqual([]);
    expect(result.discardedEntries).toBe(0);
  });

  it("keeps one cookie per name and domain, the first one, and counts the others as discarded", async () => {
    // Playwright returns one entry per path; both project to the same name and domain (the leading dot is stripped).
    const cookies = [
      thirdPartyCookieWith({ name: "sid", domain: ".example.es", path: "/", secure: true }),
      thirdPartyCookieWith({ name: "sid", domain: "example.es", path: "/admin", secure: false }),
    ];
    const result = await observe(createHarness({ cookies }));
    expect(result.status).toBe("observed");
    expect(result.cookies).toEqual([
      expect.objectContaining({ name: "sid", domain: "example.es", secure: true }),
    ]);
    expect(result.discardedEntries).toBe(1);
  });

  it("keeps one storage fact per kind, key and host when two frames of one host share a key", async () => {
    const harness = createHarness({
      frames: [
        new FakeFrame("https://example.es/", EMPTY_STORAGE),
        new FakeFrame("https://widgets.example.net/a", { localKeys: ["widget"], sessionKeys: [], indexedDbNames: [] }),
        new FakeFrame("https://widgets.example.net/b", { localKeys: ["widget"], sessionKeys: [], indexedDbNames: [] }),
      ],
    });
    const result = await observe(harness);
    expect(result.webStorage).toEqual([{ storageKind: "local_storage", keyName: "widget", hostname: "widgets.example.net" }]);
    expect(result.discardedEntries).toBe(1);
  });

  it("discards requests to the final host of a redirect instead of listing them as third-party", async () => {
    const ownHost = new FakeRequest("https://www.example.es/app.js", "script");
    const harness = createHarness({
      frames: [new FakeFrame("https://www.example.es/", EMPTY_STORAGE)],
      onGoto: async (page) => {
        page.finalUrl = "https://www.example.es/";
        page.emit("request", ownHost);
      },
    });
    const result = await observe(harness);
    expect(result.status).toBe("observed");
    expect(result.thirdPartyRequests.map(({ hostname }) => hostname)).not.toContain("www.example.es");
    expect(result.discardedEntries).toBe(0);
  });

  it("still lists a real third-party host when the page redirects to another host", async () => {
    const tracker = new FakeRequest("https://tracker.example.org/p.gif", "image");
    const harness = createHarness({
      onGoto: async (page) => {
        page.finalUrl = "https://www.example.es/";
        page.emit("request", tracker);
      },
    });
    const result = await observe(harness);
    expect(result.thirdPartyRequests).toEqual([
      expect.objectContaining({ hostname: "tracker.example.org", outcome: "pending" }),
    ]);
  });
});

describe("observePublicAuditV2BeforeChoice afterObserve step", () => {
  const NON_APPLIED: PublicAuditV2AfterReject = { status: "control_not_found" };

  it("keeps the output exactly as before when no step is given: no afterReject key", async () => {
    const harness = createHarness({ cookies: [thirdPartyCookieWith({})] });
    const result = await observe(harness);
    expect(result.status).toBe("observed");
    expect(Object.keys(result).sort()).toEqual(
      ["cookies", "discardedEntries", "failureCode", "observedAt", "pageLoad", "pendingRequestCount", "requestedHostname", "status", "thirdPartyRequests", "unreadEntries", "webStorage"].sort(),
    );
    expect(result).not.toHaveProperty("afterReject");
  });

  it("reports the capture as completed and the consent as started, in that order, before the step runs (E-2)", async () => {
    const events: string[] = [];
    const afterObserve = vi.fn(async () => {
      events.push("afterObserve");
      return NON_APPLIED;
    });
    const harness = createHarness({ cookies: [thirdPartyCookieWith({})] });
    await observe(harness, {
      afterObserve,
      onPhase: (event) => events.push(`${event.stage}:${event.code}`),
    });
    expect(events).toEqual(["capture:completed", "consent:started", "afterObserve"]);
  });

  it("reports only the capture when no step is requested, and nothing when no callback is given (E-2)", async () => {
    const onPhase = vi.fn();
    const harness = createHarness({ cookies: [thirdPartyCookieWith({})] });
    await observe(harness, { onPhase });
    expect(onPhase.mock.calls).toEqual([[{ stage: "capture", code: "completed" }]]);

    const silent = createHarness({ cookies: [thirdPartyCookieWith({})] });
    const result = await observe(silent, { afterObserve: async () => NON_APPLIED });
    expect(result.status).toBe("observed");
    expect(result.afterReject).toEqual(NON_APPLIED);
  });

  it("does not report the capture when the observation fails before the reading is complete (E-2)", async () => {
    const onPhase = vi.fn();
    const harness = createHarness({ cookies: [thirdPartyCookieWith({})] });
    const result = await observe(harness, { onPhase, timeoutMs: 1, signal: AbortSignal.abort() });
    expect(result.status).toBe("failed");
    expect(onPhase).not.toHaveBeenCalled();
  });

  it("attaches the step result as afterReject and runs it before the session is closed", async () => {
    const afterObserve = vi.fn(async () => NON_APPLIED);
    const harness = createHarness({ cookies: [thirdPartyCookieWith({})] });
    const result = await observe(harness, { afterObserve });
    expect(afterObserve).toHaveBeenCalledTimes(1);
    expect(result.status).toBe("observed");
    expect(result.afterReject).toEqual(NON_APPLIED);
    expect(harness.browser.close).toHaveBeenCalled();
  });

  it("passes the live page, context, shared tracker and counter, with a non-aborted signal and a remaining budget", async () => {
    const seen: Array<Record<string, unknown>> = [];
    const afterObserve = vi.fn(async (ctx: Record<string, unknown>) => {
      seen.push(ctx);
      return NON_APPLIED;
    });
    const harness = createHarness();
    await observe(harness, { afterObserve, timeoutMs: 60_000 });
    const ctx = seen[0] as {
      page: unknown; context: unknown; tracker: { entries(): unknown[] }; counter: { discardedEntries: number };
      signal: AbortSignal; remainingMs: number;
    };
    expect(ctx.page).toBe(harness.page);
    expect(ctx.context).toBe(harness.context);
    expect(typeof ctx.tracker.entries).toBe("function");
    expect(ctx.counter).toEqual({ discardedEntries: 0, unreadEntries: 0 });
    expect(ctx.signal.aborted).toBe(false);
    expect(ctx.remainingMs).toBeGreaterThan(0);
    expect(ctx.remainingMs).toBeLessThanOrEqual(60_000);
  });

  it("keeps before_consent third-party requests frozen: requests seen by the step stay out of the first reading", async () => {
    let seenByStep: unknown[] = [];
    const harness = createHarness({
      onGoto: async (page) => {
        page.emit("request", new FakeRequest("https://early.example.org/a.js"));
      },
    });
    const result = await observe(harness, {
      afterObserve: async ({ tracker }) => {
        harness.page.emit("request", new FakeRequest("https://late.example.net/b.js"));
        seenByStep = tracker.entries();
        return NON_APPLIED;
      },
    });
    expect(result.thirdPartyRequests.map(({ hostname }) => hostname)).toEqual(["early.example.org"]);
    expect(seenByStep.map((entry) => (entry as { hostname: string }).hostname)).toEqual(["early.example.org", "late.example.net"]);
  });

  it("does not run the step when the first observation fails", async () => {
    const afterObserve = vi.fn(async () => NON_APPLIED);
    const harness = createHarness({ gotoError: Object.assign(new Error("net::ERR_NAME_NOT_RESOLVED"), { name: "Error" }) });
    const result = await observe(harness, { afterObserve });
    expect(result.status).toBe("failed");
    expect(afterObserve).not.toHaveBeenCalled();
    expect(result).not.toHaveProperty("afterReject");
  });

  it("turns a throwing step into observation_read_failed without leaking its message", async () => {
    const harness = createHarness({ cookies: [thirdPartyCookieWith({})] });
    const result = await observe(harness, {
      afterObserve: async () => {
        throw new Error("https://leak.example.net/?secret=SECRET_QUERY_VALUE_55");
      },
    });
    expect(result.status).toBe("failed");
    expect(result.failureCode).toBe("observation_read_failed");
    expect(JSON.stringify(result)).not.toContain("SECRET_QUERY_VALUE_55");
    expect(harness.browser.close).toHaveBeenCalled();
  });

  it("offers the after-reject cookieless measurement only when the cookieless option was given, and resumes the tracker after it", async () => {
    const CATALOG_OPTION = { catalog: createDefaultPublicAuditTrackerCatalogV2() };
    const withoutOption: Array<Record<string, unknown>> = [];
    await observe(createHarness(), {
      afterObserve: async (ctx) => {
        withoutOption.push(ctx);
        return NON_APPLIED;
      },
    });
    expect(withoutOption[0]!.measureCookielessAfterReject).toBeUndefined();

    const harness = createHarness();
    const seen: Array<Record<string, unknown>> = [];
    await observe(harness, {
      cookieless: CATALOG_OPTION,
      afterObserve: async (ctx) => {
        seen.push(ctx);
        return NON_APPLIED;
      },
    });
    const measure = seen[0]!.measureCookielessAfterReject as () => Promise<unknown>;
    expect(typeof measure).toBe("function");
    // Con la página falsa la lectura de almacenamiento no es válida: la prueba responde fallida sin valores y sin lanzar.
    await expect(measure()).resolves.toEqual({ status: "not_measured_failed", completedProofs: [], providers: [] });
  });

  it("contains no interaction calls in the observation or reader modules", () => {
    for (const file of ["public-audit-v2-browser-observation.ts", "public-audit-v2-browser-state-readers.ts"]) {
      const source = readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
      expect(source, file).not.toMatch(/\.(click|fill|type|press|check|tap|hover|dispatchEvent|selectOption|setInputFiles)\(/u);
    }
  });
});

/**
 * Marco falso que responde a la lectura del panel LI (función del colector) con controles y al resto de lecturas con
 * el almacenamiento vacío, como un frame real. Permite probar F0 sin cambiar el resto de la observación.
 */
class PanelFrame {
  constructor(private readonly controls: unknown) {}
  url(): string {
    return "https://example.es/";
  }
  async evaluate(pageFunction?: unknown): Promise<unknown> {
    return pageFunction === collectPublicAuditV2LiPanelControls ? this.controls : EMPTY_STORAGE;
  }
}

describe("observePublicAuditV2BeforeChoice: opciones de interés legítimo (pieza A)", () => {
  const CONTROL = { label: "Activar", context: "Interés legítimo: medición de audiencia", checked: true };

  it("sin la opción pedida, el resultado no trae lectura LI y el paso posterior no recibe lector", async () => {
    let seen: unknown = "unset";
    const harness = createHarness({});
    const result = await observe(harness, {
      afterObserve: async (context: PublicAuditV2AfterObserveContext) => {
        seen = context.readLegitimateInterestOptions;
        return { status: "capture_failed" };
      },
    });
    expect(result.status).toBe("observed");
    expect(result).not.toHaveProperty("legitimateInterestOptions");
    expect(seen).toBeUndefined();
  });

  it("con la opción pedida, lee F0 del panel visible sin interactuar con la página", async () => {
    const harness = createHarness({ frames: [new PanelFrame([CONTROL]) as unknown as FakeFrame] });
    const result = await observe(harness, { legitimateInterestOptions: true });
    expect(result.status).toBe("observed");
    expect(result).toHaveProperty("legitimateInterestOptions", {
      status: "measured",
      options: [{ semantics: "direct", state: "active" }],
    });
    expect(harness.page.interactions).toEqual([]);
  });

  it("un panel que no se puede leer da no evaluable y la observación sigue observada", async () => {
    const harness = createHarness({});
    const result = await observe(harness, { legitimateInterestOptions: true });
    expect(result.status).toBe("observed");
    expect(result).toHaveProperty("legitimateInterestOptions", { status: "not_evaluable", reason: "panel_read_failed" });
  });

  it("con la opción pedida, el paso posterior recibe el lector F1 y responde sin lanzar", async () => {
    let reading: unknown;
    const harness = createHarness({ frames: [new PanelFrame([CONTROL]) as unknown as FakeFrame] });
    await observe(harness, {
      legitimateInterestOptions: true,
      afterObserve: async (context: PublicAuditV2AfterObserveContext) => {
        reading = await context.readLegitimateInterestOptions?.();
        return { status: "capture_failed" };
      },
    });
    expect(reading).toEqual({ status: "measured", options: [{ semantics: "direct", state: "active" }] });
  });
});
