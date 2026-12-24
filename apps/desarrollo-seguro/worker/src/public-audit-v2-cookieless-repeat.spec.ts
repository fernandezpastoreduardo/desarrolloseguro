import { EventEmitter } from "node:events";
import type { BrowserContext, Page, Request, Response } from "playwright";
import { describe, expect, it, vi } from "vitest";

import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import { ThirdPartyRequestTracker } from "./public-audit-v2-browser-request-tracker.js";
import { CookielessAuxStages } from "./public-audit-v2-cookieless-aux-budget.js";
import { CookielessIdentifierMeasurement, type CookielessProofInput } from "./public-audit-v2-cookieless-measurement.js";
import { runCookielessProofProbe } from "./public-audit-v2-cookieless-repeat.js";
import type { CookielessLoadRecorder } from "./public-audit-v2-cookieless-load-recorder.js";
import type { PublicAuditV2CookielessDiagnostic } from "./public-audit-v2-cookieless-diagnostics.js";
import type { StoredValuesReader } from "./public-audit-v2-cookieless-stored-values.js";
import { isRealNetworkResponse } from "./public-audit-v2-network-response.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

vi.mock("./public-audit-v2-identifier-purpose-rules-table.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./public-audit-v2-identifier-purpose-rules-table.js")>()),
  IDENTIFIER_PURPOSE_RULES: (await import("./public-audit-v2-identifier-rules-test-fixture.js")).TEST_IDENTIFIER_PURPOSE_RULES,
}));

/*
 * Prueba «repetido» (C2b) con páginas y contextos falsos: los eventos de red se emiten a mano, así se comprueban
 * presupuesto, fallos, cierre del contexto limpio y el criterio de respuesta real sin depender de Chromium.
 */

const HOST = "scan-fixture.example.net";
const START_URL = `https://${HOST}/`;
const PROVIDER_URL = (value: string) => `https://www.google-analytics.com/g/collect?cid=${value}`;
const CATALOG = createDefaultPublicAuditTrackerCatalogV2();

type Navigation = {
  reload: (page: FakePage) => Promise<void>;
  goto: (page: FakePage, url: string) => Promise<void>;
};

class FakePage extends EventEmitter {
  constructor(private currentUrl: string, private readonly navigation: Navigation) {
    super();
  }

  url(): string {
    return this.currentUrl;
  }

  async reload(): Promise<null> {
    await this.navigation.reload(this);
    return null;
  }

  async goto(url: string): Promise<null> {
    this.currentUrl = url;
    await this.navigation.goto(this, url);
    return null;
  }
}

class FakeContext extends EventEmitter {
  closed = false;
  readonly pages: FakePage[] = [];

  constructor(private readonly navigation: Navigation | "fail-new-page") {
    super();
  }

  async newPage(): Promise<FakePage> {
    if (this.navigation === "fail-new-page") throw new Error("new page failed");
    const page = new FakePage(START_URL, this.navigation);
    this.pages.push(page);
    return page;
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

/** Petición viva con su respuesta: emite `request`, `response` y `requestfinished` como Playwright. */
function emitProviderRequest(page: EventEmitter, url: string, status = 200, headers: Record<string, string> = {}): void {
  const request = {
    url: () => url,
    resourceType: () => "image",
    sizes: async () => ({ responseBodySize: 0, responseHeadersSize: 0 }),
  } as unknown as Request;
  const response = { status: () => status, headers: () => headers, request: () => request } as unknown as Response;
  page.emit("request", request);
  page.emit("response", response);
  page.emit("requestfinished", request);
}

function loadWith(page: EventEmitter, requests: Array<{ url: string; status?: number; headers?: Record<string, string> }>): void {
  for (const item of requests) emitProviderRequest(page, item.url, item.status, item.headers);
  page.emit("load");
}

const never = (): Promise<void> => new Promise<void>(() => undefined);

type Scenario = {
  firstUrls: string[];
  reload?: (page: FakePage) => Promise<void>;
  clean?: "fail-new-page" | ((page: FakePage, url: string) => Promise<void>);
  /** Lector de valores guardados; por defecto no hay ninguno. Se llama antes de la recarga. */
  readStored?: StoredValuesReader;
  budgetMs?: number;
  quietMaxWaitMs?: number;
  signal?: AbortSignal;
  stages?: CookielessAuxStages;
};

/**
 * Ejecuta las pruebas sobre una primera carga con `firstUrls`. Devuelve la prueba «repetido» (`outcome`), la prueba
 * «almacenado» (`stored`), el contexto limpio y los diagnósticos.
 */
async function runProbe(scenario: Scenario) {
  const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];
  const measurement = new CookielessIdentifierMeasurement({ catalog: CATALOG, writeDiagnostic: (value) => diagnostics.push(value) });
  const firstPage = new FakePage(START_URL, { reload: async () => undefined, goto: async () => undefined });
  const entries: PublicAuditV2BrowserThirdPartyRequest[] = [];
  const firstTracker = new ThirdPartyRequestTracker(HOST, { discardedEntries: 0, unreadEntries: 0 }, (request, entry) => {
    entries.push(entry);
    measurement.recordTrackedRequest(request, entry);
  }, (response, entry) => measurement.recordTrackedResponse(response, entry));
  firstTracker.attach(firstPage as unknown as Page);
  loadWith(firstPage, scenario.firstUrls.map((url) => ({ url })));

  const cleanNavigation: Navigation = {
    reload: async () => undefined,
    goto: scenario.clean === undefined || scenario.clean === "fail-new-page" ? async () => undefined : scenario.clean,
  };
  const contexts: FakeContext[] = [];
  const cleanContext = new FakeContext(scenario.clean === "fail-new-page" ? "fail-new-page" : cleanNavigation);
  contexts.push(cleanContext);
  const input: CookielessProofInput = {
    page: firstPage as unknown as Page,
    requestedHostname: HOST,
    entries: firstTracker.entries(),
    readStoredValues: scenario.readStored ?? (async () => []),
    openCleanContext: async () => cleanContext as unknown as BrowserContext,
    signal: scenario.signal ?? new AbortController().signal,
    quietWindowMs: 5,
    stages: scenario.stages ?? new CookielessAuxStages(),
    quietMaxWaitMs: scenario.quietMaxWaitMs ?? 1_000,
    budgetMs: scenario.budgetMs ?? 2_000,
  };
  // La recarga usa el mismo escenario: la página primera responde a `reload` con las peticiones que indique el test.
  firstPage.reload = async () => {
    await (scenario.reload ?? (async (page: FakePage) => loadWith(page, scenario.firstUrls.map((url) => ({ url })))))(firstPage);
    return null;
  };
  const proofs = await measurement.measureProofs(input);
  return { outcome: proofs.repeat, stored: proofs.stored, diagnostics, cleanContext, contexts, cleanPages: cleanContext.pages };
}

describe("prueba «repetido» (C2b)", () => {
  it("reports a provider whose identifier repeats on reload and is absent from a clean context", async () => {
    const value = "ds-repeat-cid-0001";
    const { outcome, diagnostics, cleanContext } = await runProbe({
      firstUrls: [PROVIDER_URL(value)],
      clean: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-clean-other-22") }]),
    });

    expect(outcome).toEqual({ status: "completed", providerIds: ["google-analytics"], fingerprintsByProvider: { "google-analytics": [expect.any(String)] } });
    expect(diagnostics).toEqual([]);
    expect(cleanContext.closed).toBe(true);
  });

  it("does not report a provider whose identifier changes on every load", async () => {
    const { outcome } = await runProbe({
      firstUrls: [PROVIDER_URL("ds-first-load-0001")],
      reload: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-reload-load-0002") }]),
      clean: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-clean-load-0003") }]),
    });

    expect(outcome).toEqual({ status: "completed", providerIds: [], fingerprintsByProvider: {} });
  });

  it("does not report a fixed site parameter that also appears in the clean context", async () => {
    const fixed = "ds-site-fixed-0001";
    const { outcome } = await runProbe({
      firstUrls: [PROVIDER_URL(fixed)],
      reload: async (page) => loadWith(page, [{ url: PROVIDER_URL(fixed) }]),
      clean: async (page) => loadWith(page, [{ url: PROVIDER_URL(fixed) }]),
    });

    expect(outcome).toEqual({ status: "completed", providerIds: [], fingerprintsByProvider: {} });
  });

  it("does not count an HSTS internal redirect as a valid request", async () => {
    const value = "ds-repeat-cid-0002";
    const { outcome } = await runProbe({
      firstUrls: [PROVIDER_URL(value)],
      reload: async (page) => loadWith(page, [{ url: PROVIDER_URL(value), status: 307, headers: { "non-authoritative-reason": "HSTS" } }]),
      clean: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-clean-other-0004") }]),
    });

    expect(outcome).toEqual({ status: "completed", providerIds: [], fingerprintsByProvider: {} });
  });

  it("reports not completed as failed when the reload fails, and never opens the clean context", async () => {
    const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];
    const measurement = new CookielessIdentifierMeasurement({ catalog: CATALOG, writeDiagnostic: (value) => diagnostics.push(value) });
    const firstPage = new FakePage(START_URL, { reload: async () => undefined, goto: async () => undefined });
    firstPage.reload = async () => {
      throw new Error("reload exploded");
    };
    let opened = false;
    const { repeat: outcome } = await measurement.measureProofs({
      readStoredValues: async () => [],
      page: firstPage as unknown as Page,
      requestedHostname: HOST,
      entries: [],
      openCleanContext: async () => {
        opened = true;
        return new FakeContext("fail-new-page") as unknown as BrowserContext;
      },
      signal: new AbortController().signal,
      quietWindowMs: 5,
      stages: new CookielessAuxStages(),
      quietMaxWaitMs: 1_000,
      budgetMs: 2_000,
    });

    expect(outcome).toEqual({ status: "failed" });
    expect(opened).toBe(false);
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_reload", causeCode: "reload_failed" }]);
  });

  it("reports failed with a closed cause when the clean context cannot be opened", async () => {
    const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];
    const measurement = new CookielessIdentifierMeasurement({ catalog: CATALOG, writeDiagnostic: (value) => diagnostics.push(value) });
    const firstPage = new FakePage(START_URL, { reload: async (page) => loadWith(page, []), goto: async () => undefined });
    const { repeat: outcome } = await measurement.measureProofs({
      readStoredValues: async () => [],
      page: firstPage as unknown as Page,
      requestedHostname: HOST,
      entries: [],
      openCleanContext: async () => {
        throw new Error("gated context refused");
      },
      signal: new AbortController().signal,
      quietWindowMs: 5,
      stages: new CookielessAuxStages(),
      quietMaxWaitMs: 1_000,
      budgetMs: 2_000,
    });

    expect(outcome).toEqual({ status: "failed" });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_clean_context", causeCode: "clean_context_failed" }]);
  });

  it("closes the clean context even when its load fails", async () => {
    const { outcome, diagnostics, cleanContext } = await runProbe({
      firstUrls: [PROVIDER_URL("ds-repeat-cid-0003")],
      clean: "fail-new-page",
    });

    expect(outcome).toEqual({ status: "failed" });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_clean_context", causeCode: "clean_context_failed" }]);
    expect(cleanContext.closed).toBe(true);
  });

  it("does not reload nor open the clean context when the observation's aggregate auxiliary cap is already reached", async () => {
    // Tope agregado de 1 petición: dos peticiones antes de la prueba lo agotan, así que la etapa de recarga nace agotada.
    const stages = new CookielessAuxStages(300, 1_000_000, 1, 1_000_000);
    stages.openStage();
    stages.countRequest();
    stages.countRequest();
    let reloads = 0;
    const { outcome, diagnostics, cleanPages } = await runProbe({
      firstUrls: [PROVIDER_URL("ds-repeat-aggregate-0021")],
      reload: async () => {
        reloads += 1;
      },
      stages,
    });

    expect(outcome).toEqual({ status: "budget" });
    expect(reloads).toBe(0);
    expect(cleanPages).toEqual([]);
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_reload", causeCode: "budget_exceeded" }]);
  });

  it("reports budget when the reload never settles, within the budget and without waiting for it", async () => {
    const started = performance.now();
    const { outcome, diagnostics, cleanPages } = await runProbe({
      firstUrls: [PROVIDER_URL("ds-repeat-cid-0004")],
      reload: () => never(),
      budgetMs: 80,
    });

    expect(outcome).toEqual({ status: "budget" });
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_reload", causeCode: "budget_exceeded" }]);
    expect(cleanPages).toEqual([]);
  });

  it("reports budget during the clean context load and still closes that context", async () => {
    const { outcome, diagnostics, cleanContext } = await runProbe({
      firstUrls: [PROVIDER_URL("ds-repeat-cid-0005")],
      clean: () => never(),
      budgetMs: 150,
    });

    expect(outcome).toEqual({ status: "budget" });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_clean_context", causeCode: "budget_exceeded" }]);
    expect(cleanContext.closed).toBe(true);
  });

  it("reports an incomplete clean load as failed, because a missing request is not evidence of absence", async () => {
    const { outcome, diagnostics, cleanContext } = await runProbe({
      firstUrls: [PROVIDER_URL("ds-repeat-cid-0006")],
      reload: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-repeat-cid-0006") }]),
      clean: async (page) => {
        // La carga llega a `load` pero deja una petición abierta que nunca termina: el reposo no se completa.
        emitOpenRequest(page);
        page.emit("load");
      },
      quietMaxWaitMs: 30,
    });

    expect(outcome).toEqual({ status: "failed" });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_clean_context", causeCode: "load_incomplete" }]);
    expect(cleanContext.closed).toBe(true);
  });

  it("reports probe_aborted when the observation is stopped", async () => {
    const controller = new AbortController();
    const { outcome, diagnostics } = await runProbe({
      firstUrls: [PROVIDER_URL("ds-repeat-cid-0007")],
      reload: async () => {
        controller.abort();
        await never();
      },
      signal: controller.signal,
      budgetMs: 2_000,
    });

    expect(outcome).toEqual({ status: "failed" });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_reload", causeCode: "probe_aborted" }]);
  });

  it("does not record the reload in the observation tracker once it is paused", () => {
    const counter = { discardedEntries: 0, unreadEntries: 0 };
    const page = new FakePage(START_URL, { reload: async () => undefined, goto: async () => undefined });
    const tracker = new ThirdPartyRequestTracker(HOST, counter);
    tracker.attach(page as unknown as Page);
    tracker.pause();
    emitProviderRequest(page, PROVIDER_URL("ds-paused-cid-0008"));
    tracker.resume();
    emitProviderRequest(page, PROVIDER_URL("ds-live-cid-0009"));
    tracker.detach(page as unknown as Page);
    emitProviderRequest(page, PROVIDER_URL("ds-after-detach-0010"));

    expect(tracker.entries().map((entry) => entry.outcome)).toEqual(["completed"]);
  });
});

describe("prueba «almacenado» con criterio temporal (instantánea antes de la recarga)", () => {
  const STORED_DIAGNOSTIC = (causeCode: PublicAuditV2CookielessDiagnostic["causeCode"]): PublicAuditV2CookielessDiagnostic => ({
    type: "public_audit_v2_cookieless_identifier",
    stage: "stored_values",
    causeCode,
  });

  it("publishes a provider whose reload request carries a value already stored before the reload", async () => {
    const value = "ds-stored-cid-0001";
    const { stored } = await runProbe({
      firstUrls: [PROVIDER_URL(value)],
      readStored: async () => [value],
      clean: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-clean-other-0002") }]),
    });

    expect(stored).toEqual({ status: "completed", providerIds: ["google-analytics"], fingerprintsByProvider: { "google-analytics": [expect.any(String)] } });
  });

  it("does not publish a value that the reload itself writes, even when the reload sends it", async () => {
    const value = "ds-written-late-0003";
    const storage: string[] = [];
    const { stored, outcome, diagnostics } = await runProbe({
      firstUrls: [PROVIDER_URL(value)],
      readStored: async () => [...storage],
      reload: async (page) => {
        storage.push(value);
        loadWith(page, [{ url: PROVIDER_URL(value) }]);
      },
      clean: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-clean-other-0004") }]),
    });

    expect(stored).toEqual({ status: "completed", providerIds: [], fingerprintsByProvider: {} });
    expect(outcome.status).toBe("completed");
    expect(diagnostics).toEqual([]);
  });

  it("does not publish a value in the snapshot when the reload does not send it", async () => {
    const value = "ds-snapshot-only-0005";
    const { stored } = await runProbe({
      firstUrls: [PROVIDER_URL(value)],
      readStored: async () => [value],
      reload: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-reload-other-0006") }]),
      clean: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-clean-other-0007") }]),
    });

    expect(stored).toEqual({ status: "completed", providerIds: [], fingerprintsByProvider: {} });
  });

  it("applies the real-response criterion to the reload: an HSTS internal 307 does not prove storage", async () => {
    const value = "ds-stored-hsts-0008";
    const { stored } = await runProbe({
      firstUrls: [PROVIDER_URL(value)],
      readStored: async () => [value],
      reload: async (page) => loadWith(page, [{ url: PROVIDER_URL(value), status: 307, headers: { "non-authoritative-reason": "HSTS" } }]),
      clean: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-clean-other-0009") }]),
    });

    expect(stored).toEqual({ status: "completed", providerIds: [], fingerprintsByProvider: {} });
  });

  it("reads the snapshot before the reload starts", async () => {
    const order: string[] = [];
    await runProbe({
      firstUrls: [PROVIDER_URL("ds-order-cid-0010")],
      readStored: async () => {
        order.push("read");
        return [];
      },
      reload: async (page) => {
        order.push("reload");
        loadWith(page, []);
      },
      clean: async (page) => loadWith(page, []),
    });

    expect(order).toEqual(["read", "reload"]);
  });

  it("reports stored as failed with a closed diagnostic when the snapshot cannot be read, and still runs the repeat test", async () => {
    const value = "ds-stored-read-0011";
    const { stored, outcome, diagnostics } = await runProbe({
      firstUrls: [PROVIDER_URL(value)],
      readStored: async () => {
        throw new Error(`SecurityError ${value}`);
      },
      reload: async (page) => loadWith(page, [{ url: PROVIDER_URL(value) }]),
      clean: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-clean-other-0012") }]),
    });

    expect(stored).toEqual({ status: "failed" });
    expect(outcome).toEqual({ status: "completed", providerIds: ["google-analytics"], fingerprintsByProvider: { "google-analytics": [expect.any(String)] } });
    expect(diagnostics).toEqual([STORED_DIAGNOSTIC("stored_values_read_failed")]);
    expect(JSON.stringify(diagnostics)).not.toContain(value);
  });

  it("reports stored as failed when the reload fails, without a stored proof", async () => {
    const { stored, outcome } = await runProbe({
      firstUrls: [PROVIDER_URL("ds-stored-reload-0013")],
      readStored: async () => ["ds-stored-reload-0013"],
      reload: async () => {
        throw new Error("reload exploded");
      },
    });

    expect(stored).toEqual({ status: "failed" });
    expect(outcome).toEqual({ status: "failed" });
  });

  it("reports stored as budget when the snapshot never settles within the budget", async () => {
    const { stored, outcome, diagnostics } = await runProbe({
      firstUrls: [PROVIDER_URL("ds-stored-budget-0014")],
      readStored: () => never() as unknown as Promise<string[]>,
      budgetMs: 80,
    });

    expect(stored).toEqual({ status: "budget" });
    expect(outcome).toEqual({ status: "budget" });
    expect(diagnostics).toEqual([STORED_DIAGNOSTIC("budget_exceeded")]);
  });

  it("keeps the stored proof when the clean context fails afterwards, because it is independent evidence", async () => {
    const value = "ds-stored-clean-0015";
    const { stored, outcome } = await runProbe({
      firstUrls: [PROVIDER_URL(value)],
      readStored: async () => [value],
      clean: "fail-new-page",
    });

    expect(stored).toEqual({ status: "completed", providerIds: ["google-analytics"], fingerprintsByProvider: { "google-analytics": [expect.any(String)] } });
    expect(outcome).toEqual({ status: "failed" });
  });
});

describe("isRealNetworkResponse", () => {
  it.each([
    [200, {}, true],
    [204, {}, true],
    [302, {}, true],
    [307, { "non-authoritative-reason": "HSTS" }, false],
    [404, {}, false],
    [500, {}, false],
    [0, {}, false],
  ])("status %i with headers %j is real: %s", (status, headers, expected) => {
    expect(isRealNetworkResponse(status, headers)).toBe(expected);
  });
});

/** Petición abierta que nunca se cierra: mantiene el reposo de red en curso. */
function emitOpenRequest(page: EventEmitter): void {
  const request = {
    url: () => PROVIDER_URL("ds-open-cid-0011"),
    resourceType: () => "image",
    sizes: async () => ({ responseBodySize: 0, responseHeadersSize: 0 }),
  } as unknown as Request;
  page.emit("request", request);
}

/** Petición viva de un proveedor con bytes recibidos declarados: solo cuenta para el cupo de bytes de la prueba. */
function emitSizedRequest(page: EventEmitter, url: string, bytes: number): void {
  const request = {
    url: () => url,
    resourceType: () => "fetch",
    sizes: async () => ({ responseBodySize: bytes, responseHeadersSize: 0 }),
  } as unknown as Request;
  const response = { status: () => 200, headers: () => ({}), request: () => request } as unknown as Response;
  page.emit("request", request);
  page.emit("response", response);
  page.emit("requestfinished", request);
}

describe("presupuesto propio de la prueba «repetido» (degrada solo esta prueba)", () => {
  it("degrades both proofs to budget when the reload overflows its own byte budget, with a closed diagnostic", async () => {
    const value = "ds-overflow-reload-0001";
    const { outcome, stored, diagnostics, cleanPages } = await runProbe({
      firstUrls: [PROVIDER_URL(value)],
      readStored: async () => [value],
      stages: new CookielessAuxStages(300, 100),
      reload: async (page) => {
        emitSizedRequest(page, PROVIDER_URL(value), 200);
        page.emit("load");
      },
    });

    expect(outcome).toEqual({ status: "budget" });
    expect(stored).toEqual({ status: "budget" });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_reload", causeCode: "budget_exceeded" }]);
    expect(cleanPages).toHaveLength(0);
  });

  it("keeps a completed stored proof when the clean context overflows its own budget", async () => {
    const value = "ds-overflow-clean-0001";
    const { outcome, stored, diagnostics, cleanContext } = await runProbe({
      firstUrls: [PROVIDER_URL(value)],
      readStored: async () => [value],
      stages: new CookielessAuxStages(300, 100),
      reload: async (page) => loadWith(page, [{ url: PROVIDER_URL(value) }]),
      clean: async (page) => {
        emitSizedRequest(page, PROVIDER_URL("ds-overflow-clean-other"), 200);
        page.emit("load");
      },
    });

    expect(stored).toMatchObject({ status: "completed", providerIds: ["google-analytics"] });
    expect(outcome).toEqual({ status: "budget" });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_clean_context", causeCode: "budget_exceeded" }]);
    expect(cleanContext.closed).toBe(true);
  });

  it("gives the clean context its own cap: bytes that fill the reload do not shorten the clean context", async () => {
    // Cada etapa tiene su cupo: 60 + 60 bytes superan los 100 de un cupo compartido, pero cada carga queda dentro del suyo.
    const value = "ds-per-stage-reload-0001";
    const { outcome, stored, diagnostics, cleanContext } = await runProbe({
      firstUrls: [PROVIDER_URL(value)],
      readStored: async () => [value],
      stages: new CookielessAuxStages(300, 100),
      reload: async (page) => {
        emitSizedRequest(page, PROVIDER_URL(value), 60);
        page.emit("load");
      },
      clean: async (page) => {
        emitSizedRequest(page, PROVIDER_URL("ds-per-stage-clean-other"), 60);
        page.emit("load");
      },
    });

    expect(stored).toMatchObject({ status: "completed", providerIds: ["google-analytics"] });
    expect(outcome.status).toBe("completed");
    expect(diagnostics).toEqual([]);
    expect(cleanContext.closed).toBe(true);
  });

  it("does not read, reload or open a context when the probe has no time left", async () => {
    let reads = 0;
    let reloads = 0;
    const { outcome, stored, diagnostics, contexts } = await runProbe({
      firstUrls: [PROVIDER_URL("ds-no-time-0001")],
      budgetMs: 0,
      readStored: async () => {
        reads += 1;
        return [];
      },
      reload: async (page) => {
        reloads += 1;
        loadWith(page, []);
      },
    });

    expect(outcome).toEqual({ status: "budget" });
    expect(stored).toEqual({ status: "budget" });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_reload", causeCode: "budget_exceeded" }]);
    expect(reads).toBe(0);
    expect(reloads).toBe(0);
    expect(contexts).toHaveLength(1);
    expect(contexts[0]?.pages).toHaveLength(0);
  });
});

describe("registro de la recarga no fiable (repeated y stored juntos)", () => {
  it("reports both proofs failed and never opens the clean context when the reload recorder is not reliable", async () => {
    const page = new EventEmitter() as EventEmitter & { url: () => string; reload: () => Promise<null> };
    page.url = () => START_URL;
    page.reload = async () => {
      page.emit("load");
      return null;
    };
    const unreliableRecorder = {
      failed: true,
      recordTrackedRequest: () => undefined,
      recordTrackedResponse: () => undefined,
      fingerprintsByProvider: () => new Map(),
    } as unknown as CookielessLoadRecorder;
    let cleanContextsOpened = 0;

    const proofs = await runCookielessProofProbe({
      page: page as unknown as Page,
      requestedHostname: HOST,
      firstLoad: new Map([["google-analytics", ["fingerprint-first-load"]]]),
      readStoredFingerprints: async () => ["fingerprint-first-load"],
      createRecorder: () => unreliableRecorder,
      openCleanContext: async () => {
        cleanContextsOpened += 1;
        throw new Error("clean context must not open");
      },
      signal: new AbortController().signal,
      emit: () => undefined,
      quietWindowMs: 5,
      quietMaxWaitMs: 1_000,
      budgetMs: 5_000,
      stages: new CookielessAuxStages(),
    });

    expect(proofs).toEqual({ stored: { status: "failed" }, repeat: { status: "failed" } });
    expect(cleanContextsOpened).toBe(0);
  });
});
