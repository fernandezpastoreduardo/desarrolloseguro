import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { BrowserContext, Page } from "playwright";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { executePublicAuditConsentControlActionV1 } from "./public-audit-consent-control-action-v1.js";
import { capturePublicAuditConsentUiV1, type PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditV2AfterObserveContext } from "./public-audit-v2-browser-observation.js";
import { ThirdPartyRequestTracker } from "./public-audit-v2-browser-request-tracker.js";
import { resolvePublicAuditV2ConsentSecondLayerEnabled } from "./public-audit-v2-browser-config.js";
import { readConsentAncestorsByDomId } from "./public-audit-v2-consent-container-context.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";
import { startRuntimeCoordinator } from "./runtime-coordinator-entrypoint.js";
import type { RuntimeCoordinatorRunner } from "./runtime-coordinator-server.js";

const { spawnMock } = vi.hoisted(() => ({ spawnMock: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: spawnMock }));
vi.mock("./public-audit-consent-ui-capture-v1.js", () => ({ capturePublicAuditConsentUiV1: vi.fn() }));
vi.mock("./public-audit-consent-control-action-v1.js", () => ({ executePublicAuditConsentControlActionV1: vi.fn() }));
vi.mock("./public-audit-v2-consent-container-context.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./public-audit-v2-consent-container-context.js")>()),
  readConsentAncestorsByDomId: vi.fn(),
}));

/* La segunda capa (un clic en «Configurar») tiene bandera propia, apagada por defecto. */
const FLAG = "DS_PUBLIC_AUDIT_V2_CONSENT_SECOND_LAYER_ENABLED";
const LOCATOR = "DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED";

afterEach(() => vi.unstubAllEnvs());

describe("bandera de la segunda capa", () => {
  it("apagada por defecto y solo admite true o false", () => {
    expect(resolvePublicAuditV2ConsentSecondLayerEnabled({})).toBe(false);
    expect(resolvePublicAuditV2ConsentSecondLayerEnabled({ [FLAG]: "false" })).toBe(false);
    expect(resolvePublicAuditV2ConsentSecondLayerEnabled({ [FLAG]: "true" })).toBe(true);
    expect(() => resolvePublicAuditV2ConsentSecondLayerEnabled({ [FLAG]: "1" })).toThrow();
  });
});

describe("paso de rechazo según la bandera de la segunda capa", () => {
  beforeEach(() => {
    vi.mocked(capturePublicAuditConsentUiV1).mockReset();
    vi.mocked(executePublicAuditConsentControlActionV1).mockReset();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue({
      status: "complete", causeCode: null, phase: "before_consent", viewport: { width: 800, height: 600 }, screenshot: null,
      nodes: [{ role: "button", text: "Configurar", states: {}, domId: "open-in" }],
    } as PublicAuditConsentUiCaptureV1);
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });
    vi.mocked(readConsentAncestorsByDomId).mockResolvedValue({
      "open-in": [{ tag: "div", id: "", role: "dialog", classes: "", text: "Usamos cookies" }],
    } as never);
  });

  async function run(): Promise<unknown> {
    const page = Object.assign(new EventEmitter(), {
      frames: () => [], waitForTimeout: async () => undefined, url: () => "https://fixture.example.net/",
      evaluate: async () => false,
    });
    const counter = { discardedEntries: 0, unreadEntries: 0 };
    const context = {
      page: page as unknown as Page,
      context: { newCDPSession: async () => ({ send: async () => ({ nodes: [] }), detach: async () => undefined }) } as unknown as BrowserContext,
      tracker: new ThirdPartyRequestTracker("fixture.example.net", counter),
      counter, signal: new AbortController().signal, remainingMs: 60_000,
    } satisfies PublicAuditV2AfterObserveContext;
    return createPublicAuditV2RejectAfterObserve(undefined, vi.fn())(context);
  }

  it("con el localizador encendido y la segunda capa apagada no hay clic de apertura", async () => {
    vi.stubEnv(LOCATOR, "true");

    await expect(run()).resolves.toEqual({ status: "control_not_found" });
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
    // La medición elige los mismos nodos que antes de existir la segunda capa: «Solo esenciales» generado no se mide.
    const select = (vi.mocked(capturePublicAuditConsentUiV1).mock.calls[0]![0] as unknown as {
      measureControls: { select(node: unknown): boolean };
    }).measureControls.select;
    expect(select({ role: "button", text: "Únicamente imprescindibles", states: {} })).toBe(false);
  });

  it("con las dos encendidas se intenta abrir «Configurar»", async () => {
    vi.stubEnv(LOCATOR, "true");
    vi.stubEnv(FLAG, "true");

    await run();

    expect(vi.mocked(executePublicAuditConsentControlActionV1).mock.calls[0]![0].selection.intent).toBe("open_consent_options");
  });
});

describe("opción «solo técnicas» según la misma bandera", () => {
  beforeEach(() => {
    vi.mocked(capturePublicAuditConsentUiV1).mockReset();
    vi.mocked(executePublicAuditConsentControlActionV1).mockReset();
    vi.mocked(capturePublicAuditConsentUiV1).mockResolvedValue({
      status: "complete", causeCode: null, phase: "before_consent", viewport: { width: 800, height: 600 }, screenshot: null,
      nodes: [{ role: "button", text: "Solo técnicas", states: {}, domId: "tech" }],
    } as PublicAuditConsentUiCaptureV1);
    vi.mocked(executePublicAuditConsentControlActionV1).mockResolvedValue({ status: "not_applied", causeCode: "consent_control_stale" });
  });

  async function run(): Promise<unknown> {
    const page = Object.assign(new EventEmitter(), {
      frames: () => [], waitForTimeout: async () => undefined, url: () => "https://fixture.example.net/",
      evaluate: async () => "Usamos cookies propias y de terceros en este sitio.",
    });
    const counter = { discardedEntries: 0, unreadEntries: 0 };
    return createPublicAuditV2RejectAfterObserve(undefined, vi.fn())({
      page: page as unknown as Page,
      context: {
        newCDPSession: async () => ({ send: async () => ({ nodes: [] }), detach: async () => undefined }),
        cookies: async () => [],
      } as unknown as BrowserContext,
      tracker: new ThirdPartyRequestTracker("fixture.example.net", counter),
      counter, signal: new AbortController().signal, remainingMs: 60_000,
    });
  }

  it("apagada, no se pulsa ni se anota", async () => {
    vi.stubEnv(LOCATOR, "true");

    await expect(run()).resolves.toEqual({ status: "control_not_found" });
    expect(executePublicAuditConsentControlActionV1).not.toHaveBeenCalled();
  });

  it("encendida, se anota como opción equivalente y el rechazo sigue sin encontrarse", async () => {
    vi.stubEnv(LOCATOR, "true");
    vi.stubEnv(FLAG, "true");

    await expect(run()).resolves.toMatchObject({ status: "control_not_found", equivalentOption: { layer: "first" } });
  });
});

/** Docker de mentira: registra los argumentos y deja terminar cada orden. */
function fakeDocker(calls: string[][]): void {
  spawnMock.mockImplementation((_binary: string, raw: string[]) => {
    const args = raw[0] === "--host" ? raw.slice(2) : raw;
    calls.push(args);
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: () => true,
    });
    child.stdin.resume();
    queueMicrotask(() => {
      if (args[0] === "logs") child.stdout.write('{"event":"privacy_proxy_ready","port":3128}\n');
      child.stdout.end();
      child.stderr.end();
      queueMicrotask(() => child.emit("close", 0, null));
    });
    return child;
  });
}

describe("el coordinador lleva la bandera al contenedor del navegador", () => {
  const ENVIRONMENT: NodeJS.ProcessEnv = {
    DS_RUNTIME_COORDINATOR_SOCKET: "/run/desarrollo-seguro/coordinator.sock",
    DS_RUNTIME_COORDINATOR_UID: "1101",
    DS_RUNTIME_COORDINATOR_GID: "1101",
    DS_RUNTIME_EXECUTOR_IMAGE: "development-security-executor:local",
    DS_RUNTIME_BROKER_IMAGE: "development-security-egress-broker:local",
    DS_RUNTIME_PRIVACY_BROWSER_IMAGE: "development-security-privacy-browser:local",
    DS_RUNTIME_PRIVACY_EGRESS_IMAGE: "development-security-privacy-egress:local",
    DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED: "true",
  };

  async function browserArguments(extra: NodeJS.ProcessEnv): Promise<string[]> {
    const calls: string[][] = [];
    fakeDocker(calls);
    let runner!: RuntimeCoordinatorRunner;
    await startRuntimeCoordinator({ ...ENVIRONMENT, ...extra }, {
      listen: async (_socket, created) => {
        runner = created;
        return { close: async () => undefined };
      },
    });
    await runner.observePublicAuditV2Browser!({
      protocolVersion: 1, requestId: "123e4567-e89b-42d3-a456-426614174000", targetUrl: "https://example.org/",
      budget: { timeoutMs: 120_000, maxRequests: 1000, maxReceivedBytes: 67_108_864 },
    } as never, new AbortController().signal).catch(() => undefined);
    const browser = calls.find((args) => args[0] === "run" && !args.includes("--detach"));
    expect(browser).toBeDefined();
    return browser!;
  }

  it("encendida, el contenedor la recibe; apagada o ausente, no", async () => {
    expect(await browserArguments({ [FLAG]: "true" })).toContain(`${FLAG}=true`);
    expect(await browserArguments({})).not.toContain(`${FLAG}=true`);
    expect(await browserArguments({ [FLAG]: "false" })).not.toContain(`${FLAG}=true`);
  });
});
