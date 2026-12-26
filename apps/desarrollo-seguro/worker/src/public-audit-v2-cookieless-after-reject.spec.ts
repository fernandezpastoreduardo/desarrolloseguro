import { EventEmitter } from "node:events";
import { CookielessAuxStages } from "./public-audit-v2-cookieless-aux-budget.js";
import type { Page, Request, Response } from "playwright";
import { describe, expect, it, vi } from "vitest";

import { CookielessIdentifierMeasurement, type CookielessAfterRejectInput } from "./public-audit-v2-cookieless-measurement.js";
import { afterRejectCookielessIdentifier, runStoredProofAfterReject } from "./public-audit-v2-cookieless-after-reject.js";
import type { PublicAuditV2CookielessDiagnostic } from "./public-audit-v2-cookieless-diagnostics.js";
import type { CookielessLoadRecorder } from "./public-audit-v2-cookieless-load-recorder.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

vi.mock("./public-audit-v2-identifier-purpose-rules-table.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./public-audit-v2-identifier-purpose-rules-table.js")>()),
  IDENTIFIER_PURPOSE_RULES: (await import("./public-audit-v2-identifier-rules-test-fixture.js")).TEST_IDENTIFIER_PURPOSE_RULES,
}));

/*
 * Prueba «almacenado» tras rechazar (variante posterior al rechazo) con una página falsa: los eventos de red se emiten a
 * mano. Comprueba la instantánea antes de la recarga, el criterio de respuesta real, los fallos con causa cerrada y el
 * presupuesto propio. No hay prueba «repetido» ni contexto limpio en esta fase.
 */

const HOST = "scan-fixture.example.net";
const START_URL = `https://${HOST}/`;
const PROVIDER_URL = (value: string) => `https://www.google-analytics.com/g/collect?cid=${value}`;
const CATALOG = createDefaultPublicAuditTrackerCatalogV2();

class FakePage extends EventEmitter {
  reloads = 0;
  reloadImpl: (page: FakePage) => Promise<void> = async () => undefined;

  url(): string {
    return START_URL;
  }

  async reload(): Promise<null> {
    this.reloads += 1;
    await this.reloadImpl(this);
    return null;
  }
}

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

type Scenario = {
  readStored?: CookielessAfterRejectInput["readStoredValues"];
  reload?: (page: FakePage) => Promise<void>;
  budgetMs?: number;
  signal?: AbortSignal;
  stages?: CookielessAuxStages;
};

/** Ejecuta la medición tras rechazar sobre una página falsa y devuelve el resultado publicable y los diagnósticos. */
async function runAfterReject(scenario: Scenario) {
  const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];
  const measurement = new CookielessIdentifierMeasurement({ catalog: CATALOG, writeDiagnostic: (value) => diagnostics.push(value) });
  const page = new FakePage();
  page.reloadImpl = scenario.reload ?? (async (current) => loadWith(current, []));
  const input: CookielessAfterRejectInput = {
    page: page as unknown as Page,
    requestedHostname: HOST,
    readStoredValues: scenario.readStored ?? (async () => []),
    signal: scenario.signal ?? new AbortController().signal,
    quietWindowMs: 5,
    stages: scenario.stages ?? new CookielessAuxStages(),
    quietMaxWaitMs: 1_000,
  };
  const identifier = await measurement.measureAfterReject({ ...input, ...(scenario.budgetMs === undefined ? {} : { budgetMs: scenario.budgetMs }) });
  return { identifier, diagnostics, reloads: page.reloads };
}

const NEVER = (): Promise<never> => new Promise<never>(() => undefined);

describe("prueba «almacenado» tras rechazar", () => {
  it("publishes a provider whose reload request carries a value already stored before the reload", async () => {
    const value = "ds-after-stored-0001";
    const { identifier, diagnostics, reloads } = await runAfterReject({
      readStored: async () => [value],
      reload: async (page) => loadWith(page, [{ url: PROVIDER_URL(value) }]),
    });

    expect(reloads).toBe(1);
    expect(identifier).toEqual({ status: "measured", completedProofs: ["stored"], providers: [{ providerId: "google-analytics", proof: "stored" }] });
    expect(diagnostics).toEqual([]);
  });

  it("does not publish a value that the reload itself writes and sends", async () => {
    const value = "ds-after-written-0002";
    const storage: string[] = [];
    const { identifier } = await runAfterReject({
      readStored: async () => [...storage],
      reload: async (page) => {
        storage.push(value);
        loadWith(page, [{ url: PROVIDER_URL(value) }]);
      },
    });

    expect(identifier).toEqual({ status: "measured", completedProofs: ["stored"], providers: [] });
  });

  it("does not publish a value in the snapshot that the reload does not send", async () => {
    const value = "ds-after-snapshot-0003";
    const { identifier } = await runAfterReject({
      readStored: async () => [value],
      reload: async (page) => loadWith(page, [{ url: PROVIDER_URL("ds-after-other-0004") }]),
    });

    expect(identifier).toEqual({ status: "measured", completedProofs: ["stored"], providers: [] });
  });

  it("applies the real-response criterion: an HSTS internal 307 does not prove storage", async () => {
    const value = "ds-after-hsts-0005";
    const { identifier } = await runAfterReject({
      readStored: async () => [value],
      reload: async (page) => loadWith(page, [
        { url: PROVIDER_URL(value), status: 307, headers: { "non-authoritative-reason": "HSTS" } },
      ]),
    });

    expect(identifier).toEqual({ status: "measured", completedProofs: ["stored"], providers: [] });
  });

  it("reports failed without reloading when the snapshot cannot be read, with a closed diagnostic", async () => {
    const { identifier, diagnostics, reloads } = await runAfterReject({
      readStored: async () => {
        throw new Error("storage unreadable");
      },
    });

    expect(identifier).toEqual({ status: "not_measured_failed", completedProofs: [], providers: [] });
    expect(reloads).toBe(0);
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "stored_values", causeCode: "stored_values_read_failed" }]);
  });

  it("reports failed with the after-reject reload stage when the reload throws", async () => {
    const { identifier, diagnostics } = await runAfterReject({
      readStored: async () => ["ds-after-reload-0006"],
      reload: async () => {
        throw new Error("reload exploded");
      },
    });

    expect(identifier).toEqual({ status: "not_measured_failed", completedProofs: [], providers: [] });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "after_reject_reload", causeCode: "reload_failed" }]);
  });

  it("does not read nor reload when the observation's aggregate auxiliary cap is already reached", async () => {
    // Tope agregado de 1 petición: dos peticiones antes de la prueba lo agotan, así que la etapa nace agotada.
    const stages = new CookielessAuxStages(300, 1_000_000, 1, 1_000_000);
    stages.openStage();
    stages.countRequest();
    stages.countRequest();
    let reads = 0;
    const { identifier, diagnostics, reloads } = await runAfterReject({
      readStored: async () => {
        reads += 1;
        return [];
      },
      stages,
    });

    expect(identifier).toEqual({ status: "not_measured_budget", completedProofs: [], providers: [] });
    expect(reads).toBe(0);
    expect(reloads).toBe(0);
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "stored_values", causeCode: "budget_exceeded" }]);
  });

  it("reports budget when the snapshot never settles within the budget, without reloading", async () => {
    const { identifier, diagnostics, reloads } = await runAfterReject({
      readStored: NEVER as unknown as CookielessAfterRejectInput["readStoredValues"],
      budgetMs: 80,
    });

    expect(identifier).toEqual({ status: "not_measured_budget", completedProofs: [], providers: [] });
    expect(reloads).toBe(0);
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "stored_values", causeCode: "budget_exceeded" }]);
  });

  it("reports budget when the reload never settles within its own budget", async () => {
    const { identifier, diagnostics } = await runAfterReject({
      readStored: async () => ["ds-after-budget-0007"],
      reload: NEVER as unknown as (page: FakePage) => Promise<void>,
      budgetMs: 80,
    });

    expect(identifier).toEqual({ status: "not_measured_budget", completedProofs: [], providers: [] });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "after_reject_reload", causeCode: "budget_exceeded" }]);
  });

  it("reports probe_aborted when the observation is stopped", async () => {
    const controller = new AbortController();
    controller.abort();
    const { identifier, diagnostics } = await runAfterReject({
      readStored: async () => ["ds-after-abort-0008"],
      signal: controller.signal,
    });

    expect(identifier).toEqual({ status: "not_measured_failed", completedProofs: [], providers: [] });
    expect(diagnostics.map((diagnostic) => diagnostic.causeCode)).toEqual(["probe_aborted"]);
  });

  it("never writes the value or the fingerprint into its diagnostics", async () => {
    const value = "ds-after-leak-0009";
    const { diagnostics } = await runAfterReject({
      readStored: async () => [value],
      reload: async () => {
        throw new Error(value);
      },
    });

    expect(JSON.stringify(diagnostics)).not.toContain(value);
  });
});

describe("traducción de la prueba tras rechazar a la medición publicable", () => {
  it("maps a completed proof to measured with stored providers only, and failures or budget to no providers", () => {
    expect(afterRejectCookielessIdentifier({
      status: "completed", providerIds: ["google-analytics"], fingerprintsByProvider: { "google-analytics": ["f"] },
    })).toEqual({ status: "measured", completedProofs: ["stored"], providers: [{ providerId: "google-analytics", proof: "stored" }] });
    expect(afterRejectCookielessIdentifier({ status: "completed", providerIds: [], fingerprintsByProvider: {} }))
      .toEqual({ status: "measured", completedProofs: ["stored"], providers: [] });
    expect(afterRejectCookielessIdentifier({ status: "budget" })).toEqual({ status: "not_measured_budget", completedProofs: [], providers: [] });
    expect(afterRejectCookielessIdentifier({ status: "failed" })).toEqual({ status: "not_measured_failed", completedProofs: [], providers: [] });
  });
});

/** Recarga con bytes declarados: solo cuenta para el cupo de bytes de la prueba. */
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

describe("presupuesto propio de la prueba «almacenado» tras rechazar", () => {
  it("degrades to not measured budget when its reload overflows its own budget, with a closed diagnostic", async () => {
    const value = "ds-after-overflow-0001";
    const { identifier, diagnostics } = await runAfterReject({
      readStored: async () => [value],
      stages: new CookielessAuxStages(300, 100),
      reload: async (page) => {
        emitSizedRequest(page, PROVIDER_URL(value), 200);
        page.emit("load");
      },
    });

    expect(identifier).toEqual({ status: "not_measured_budget", completedProofs: [], providers: [] });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "after_reject_reload", causeCode: "budget_exceeded" }]);
  });

  it("does not read the stored values or reload when the probe has no time left", async () => {
    let reads = 0;
    const { identifier, diagnostics, reloads } = await runAfterReject({
      budgetMs: 0,
      readStored: async () => {
        reads += 1;
        return [];
      },
    });

    expect(identifier).toEqual({ status: "not_measured_budget", completedProofs: [], providers: [] });
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "after_reject_reload", causeCode: "budget_exceeded" }]);
    expect(reads).toBe(0);
    expect(reloads).toBe(0);
  });
});

describe("registro de la recarga tras rechazar no fiable", () => {
  it("reports failed and publishes no provider when the reload recorder is not reliable, without a second diagnostic", async () => {
    const page = new FakePage();
    page.reloadImpl = async (current) => loadWith(current, [{ url: PROVIDER_URL("ds-after-unreliable-0006") }]);
    const emitted: string[] = [];
    const unreliableRecorder = {
      failed: true,
      recordTrackedRequest: () => undefined,
      recordTrackedResponse: () => undefined,
      fingerprintsByProvider: () => new Map(),
    } as unknown as CookielessLoadRecorder;

    const outcome = await runStoredProofAfterReject({
      page: page as unknown as Page,
      requestedHostname: HOST,
      readStoredFingerprints: async () => ["fingerprint-stored-before-reload"],
      createRecorder: () => unreliableRecorder,
      signal: new AbortController().signal,
      emit: (stage, cause) => emitted.push(`${stage}:${cause}`),
      quietWindowMs: 5,
      quietMaxWaitMs: 1_000,
      stages: new CookielessAuxStages(),
    });

    expect(outcome).toEqual({ status: "failed" });
    expect(page.reloads).toBe(1);
    // El diagnóstico `fingerprint_failed` lo emite el registro real al fallar; esta capa no duplica la causa.
    expect(emitted).toEqual([]);
  });
});

describe("intento bloqueado tras rechazar", () => {
  const VALUE = "ds-blocked-attempt-7731";

  /** La recarga emite una petición que el análisis bloquea (o que falla sola): sin respuesta. */
  async function reloadWith(options: { method: string; blocked: boolean; stored?: boolean }) {
    const measurement = new CookielessIdentifierMeasurement({ catalog: CATALOG, writeDiagnostic: () => undefined });
    const page = new FakePage();
    const blocked = new WeakSet<Request>();
    page.reloadImpl = async (current) => {
      const request = {
        url: () => PROVIDER_URL(VALUE), method: () => options.method, resourceType: () => "ping",
        sizes: async () => ({ responseBodySize: 0, responseHeadersSize: 0 }),
      } as unknown as Request;
      current.emit("request", request);
      if (options.blocked) blocked.add(request);
      current.emit("requestfailed", request);
      current.emit("load");
    };
    return measurement.measureAfterReject({
      page: page as unknown as Page, requestedHostname: HOST,
      readStoredValues: async () => [options.stored === false ? "ds-other-value-0001" : VALUE],
      wasBlocked: (request) => blocked.has(request),
      signal: new AbortController().signal, quietWindowMs: 5, quietMaxWaitMs: 1_000, stages: new CookielessAuxStages(),
    });
  }

  it("anota aparte el proveedor cuyo POST bloqueado lleva un valor ya guardado", async () => {
    expect(await reloadWith({ method: "POST", blocked: true })).toEqual({
      status: "measured", completedProofs: ["stored"], providers: [], attemptedProviders: ["google-analytics"],
      blockedProviders: ["google-analytics"],
    });
  });

  it.each([
    ["una petición fallida sin bloqueo del análisis", { method: "POST", blocked: false }],
    ["un bloqueo de otro método", { method: "GET", blocked: true }],
    ["un valor que no estaba guardado", { method: "POST", blocked: true, stored: false }],
  ])("no anota %s", async (_name, options) => {
    expect(await reloadWith(options)).toEqual({ status: "measured", completedProofs: ["stored"], providers: [] });
  });
});

describe("identificador de una cookie de medición enviado tras rechazar", () => {
  const VALUE = "1234567890.1700000000";

  /** Parámetro sin regla de finalidad: solo el valor de la cookie de medición acredita para qué sirve. */
  async function reloadWith(options: { measured: boolean; blocked: boolean }) {
    const measurement = new CookielessIdentifierMeasurement({ catalog: CATALOG, writeDiagnostic: () => undefined });
    const page = new FakePage();
    const blocked = new WeakSet<Request>();
    page.reloadImpl = async (current) => {
      const request = {
        url: () => `https://www.google-analytics.com/other?uid=${VALUE}`, method: () => "POST", resourceType: () => "ping",
        sizes: async () => ({ responseBodySize: 0, responseHeadersSize: 0 }),
      } as unknown as Request;
      current.emit("request", request);
      if (options.blocked) {
        blocked.add(request);
        current.emit("requestfailed", request);
      } else {
        current.emit("response", { status: () => 200, headers: () => ({}), request: () => request });
        current.emit("requestfinished", request);
      }
      current.emit("load");
    };
    return measurement.measureAfterReject({
      page: page as unknown as Page, requestedHostname: HOST,
      readStoredValues: async () => ["GA1.1." + VALUE],
      readMeasurementValues: async () => (options.measured ? ["GA1.1." + VALUE, VALUE] : []),
      wasBlocked: (request) => blocked.has(request),
      signal: new AbortController().signal, quietWindowMs: 5, quietMaxWaitMs: 1_000, stages: new CookielessAuxStages(),
    });
  }

  it.each([["bloqueado", true], ["con respuesta", false]])(
    "queda pendiente de confirmar en otra carga (%s)", async (_name, blocked) => {
      expect(await reloadWith({ measured: true, blocked })).toEqual({
        status: "measured", completedProofs: ["stored"], providers: [], attemptedProviders: ["google-analytics"],
        ...(blocked ? { blockedProviders: ["google-analytics"] } : {}),
      });
    });

  it("un valor que no es de una cookie de medición no se anota", async () => {
    expect(await reloadWith({ measured: false, blocked: true })).toEqual({
      status: "measured", completedProofs: ["stored"], providers: [],
    });
  });
});
