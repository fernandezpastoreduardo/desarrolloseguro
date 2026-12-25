/** Una prueba negativa por cada falso positivo de la revisión previa a V4: ante la duda no se resta. */
import type { Page, Request } from "playwright";
import { describe, expect, it } from "vitest";
import { beforeChoiceVerdictsV1 } from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import { BeforeChoiceConnectionLedger } from "./public-audit-v2-connection-ledger.js";
import { beforeChoiceOfLoads } from "./public-audit-v2-before-choice-loads.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

const { classifier } = createDefaultPublicAuditTrackerCatalogV2();
const GA = { providerId: "google-analytics", provider: "Google Analytics", purpose: "analytics" as const };

type Sent = { url: string; body?: string; cookie?: string };
type Load = { sent: Sent[]; storedValues?: string[]; measurement?: string[]; stored?: unknown[] };

async function observe({ sent, storedValues = [], measurement = [], stored = [] }: Load) {
  const handlers: Record<string, (value: unknown) => void> = {};
  const page = { on: (event: string, handler: (value: unknown) => void) => { handlers[event] = handler; } } as unknown as Page;
  const ledger = new BeforeChoiceConnectionLedger("sitio.example.org");
  ledger.attach(page);
  for (const { url, body, cookie } of sent) {
    const request = {
      url: () => url, method: () => (body === undefined ? "GET" : "POST"), resourceType: () => "fetch",
      postDataBuffer: () => (body === undefined ? null : Buffer.from(body)),
      headers: () => ({ "content-type": "application/x-www-form-urlencoded" }),
      allHeaders: async () => (cookie === undefined ? {} : { cookie }),
    } as unknown as Request;
    handlers.request!(request);
    handlers.requestfinished!(request);
  }
  const connections = await ledger.snapshot(new Set(storedValues),
    new Map(measurement.map((value) => [value, "analytics" as const])),
    new Map(measurement.map((value) => [value, "google-analytics"])));
  return { status: "observed", beforeChoiceConnections: connections, beforeChoiceStored: { stored } } as unknown as
    PublicAuditV2BrowserObservation;
}

async function verdicts(load: (visit: 1 | 2) => Load, covered: string[] = []) {
  const published = beforeChoiceOfLoads([await observe(load(1)), await observe(load(2))], classifier);
  return beforeChoiceVerdictsV1(published === undefined ? undefined : { ...published, evidence: "stored" }, new Set(covered));
}

const visitor = (visit: 1 | 2) => `81234567${visit}.170000000${visit}`;

describe("identificador del sitio frente a identificador del visitante", () => {
  it.each([
    ["client_id de Google Sign-In", "https://accounts.google.com/gsi/status?client_id=407408718192-abc123def456.apps.googleusercontent.com"],
    ["cid de Google Maps", "https://www.google.com/maps/vt?cid=12345678901234567890"],
    ["un cid igual en las dos cargas", "https://www.google-analytics.com/g/collect?cid=123456789.1700000000"],
  ])("no resta con %s", async (_case, url) => {
    expect((await verdicts(() => ({ sent: [{ url }] }))).P6.deduction).toBe(0);
  });

  it("control positivo: un cid distinto en cada carga limpia sí resta", async () => {
    const result = await verdicts((visit) => ({ sent: [{ url: `https://www.google-analytics.com/g/collect?cid=${visitor(visit)}` }] }));

    expect(result.P6).toEqual({ status: "failed", deduction: 50 });
  });
});

describe("una misma cookie no resta dos veces en Privacidad", () => {
  it("la cabecera Cookie automática al propio sitio no es un envío", async () => {
    const result = await verdicts((visit) => ({
      sent: [{ url: "https://sitio.example.org/logo.png", cookie: `_ga=${visitor(visit)}` }],
      storedValues: [visitor(visit)], measurement: [visitor(visit)], stored: [GA],
    }));

    expect(result.P6).toEqual({ status: "not_applicable", deduction: 0 });
    expect(result.P7).toEqual({ status: "failed", deduction: 50 });
  });

  it("si la página la envía además al propio sitio, resta P6 y no P7", async () => {
    const result = await verdicts((visit) => ({
      sent: [{ url: "https://sitio.example.org/m", body: `v=${visitor(visit)}` }],
      storedValues: [visitor(visit)], measurement: [visitor(visit)], stored: [GA],
    }));

    expect([result.P6.deduction, result.P7.deduction]).toEqual([50, 0]);
  });

  it("y ninguna de las dos si P1 ya puntúa a ese proveedor", async () => {
    const result = await verdicts((visit) => ({
      sent: [{ url: "https://sitio.example.org/m", body: `v=${visitor(visit)}` }],
      storedValues: [visitor(visit)], measurement: [visitor(visit)], stored: [GA],
    }), ["google-analytics"]);

    expect([result.P6.deduction, result.P7.deduction]).toEqual([0, 0]);
  });
});

describe("valor guardado que no es un identificador", () => {
  const to = (value: string) => ({ url: `https://www.google-analytics.com/x?v=${encodeURIComponent(value)}` });

  it.each(["accepted", "1920x1080x24", "https://sitio.example.org/pagina", "es-ES,es;q=0.9", "2026-12-25T10:00:00Z"])(
    "«%s» no cuenta", async (value) => {
      const result = await verdicts(() => ({ sent: [to(value)], storedValues: [value] }));

      expect(result.P6).toEqual({ status: "not_applicable", deduction: 0 });
    });

  it("con forma de identificador pero igual en las dos cargas no cuenta", async () => {
    const result = await verdicts(() => ({ sent: [to("a81f0c93b7d24e10")], storedValues: ["a81f0c93b7d24e10"] }));

    expect(result.P6.deduction).toBe(0);
  });

  it("control positivo: identificador guardado distinto en cada carga", async () => {
    const value = (visit: 1 | 2) => `a81f0c93b7d24e1${visit}`;
    const result = await verdicts((visit) => ({ sent: [to(value(visit))], storedValues: [value(visit)] }));

    expect(result.P6.deduction).toBe(50);
  });
});

describe("lo publicado y el registro", () => {
  it("las huellas y los nombres de campo no salen en lo publicado", async () => {
    const published = beforeChoiceOfLoads([
      await observe({ sent: [{ url: `https://www.google-analytics.com/g/collect?cid=${visitor(1)}` }] }),
    ], classifier);

    expect(JSON.stringify(published)).not.toContain("trace");
    expect(JSON.stringify(published)).not.toContain(visitor(1));
  });
});
