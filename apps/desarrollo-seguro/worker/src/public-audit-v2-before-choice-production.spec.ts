/** Casos vistos en producción, con dobles: ninguna web real. */
import type { Page, Request } from "playwright";
import { describe, expect, it } from "vitest";
import { beforeChoiceVerdictsV1 } from "@desarrolloseguro/core/public-audit-before-choice-published-v1";
import { BeforeChoiceConnectionLedger } from "./public-audit-v2-connection-ledger.js";
import { beforeChoiceOfLoads } from "./public-audit-v2-before-choice-loads.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { storedIdentifierLeaves } from "./public-audit-v2-request-content.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

const { classifier } = createDefaultPublicAuditTrackerCatalogV2();
type Sent = { url: string; body?: string; blocked?: true };
type Load = { sent: Sent[]; storage?: string[]; ga?: string };

async function observe({ sent, storage = [], ga }: Load) {
  const handlers: Record<string, (value: unknown) => void> = {};
  const page = { on: (event: string, handler: (value: unknown) => void) => { handlers[event] = handler; } } as unknown as Page;
  const ledger = new BeforeChoiceConnectionLedger("sitio.example.org");
  ledger.attach(page);
  for (const { url, body, blocked } of sent) {
    const request = {
      url: () => url, method: () => (body === undefined && blocked === undefined ? "GET" : "POST"),
      resourceType: () => "ping", postDataBuffer: () => (body === undefined ? null : Buffer.from(body)),
      headers: () => ({ "content-type": "application/json" }), allHeaders: async () => ({}),
    } as unknown as Request;
    if (blocked) ledger.markBlocked(request);
    handlers.request!(request);
    handlers[blocked ? "requestfailed" : "requestfinished"]!(request);
  }
  const measurement = ga === undefined ? [] : [ga];
  const connections = await ledger.snapshot(new Set(storedIdentifierLeaves([...storage, ...measurement])),
    new Map(measurement.map((value) => [value, "analytics" as const])),
    new Map(measurement.map((value) => [value, "google-analytics"])));
  return { status: "observed", beforeChoiceConnections: connections, beforeChoiceStored: { stored: [] } } as unknown as
    PublicAuditV2BrowserObservation;
}

async function p6(load: (visit: 1 | 2) => Load) {
  const published = beforeChoiceOfLoads([await observe(load(1)), await observe(load(2))], classifier)!;
  return beforeChoiceVerdictsV1({ ...published, evidence: "stored" }, new Set()).P6;
}

const FAILED = { status: "failed", deduction: 50 };
const cid = (visit: 1 | 2) => `81234567${visit}.170000000${visit}`;

describe("GA4 bloqueado antes de elegir", () => {
  it.each([
    "https://www.google-analytics.com/g/collect",
    "https://region1.google-analytics.com/g/collect",
    "https://stats.g.doubleclick.net/g/collect",
    "https://www.google.de/ads/ga-audiences",
  ])("cuenta el POST a %s con el cid de _ga", async (endpoint) => {
    expect(await p6((visit) => ({
      sent: [{ url: `${endpoint}?v=2&tid=G-SITIO0001&cid=${cid(visit)}`, blocked: true }], ga: cid(visit),
    }))).toEqual(FAILED);
  });
});

describe("identificadores guardados que se envían", () => {
  const id = (visit: 1 | 2) => `0f8a7b6c-1d2e-4f3a-9b8c-7d6e5f4a3b2${visit}`;

  it("Marfeel: el userId de ___nrbi (sessionStorage, JSON codificado) enviado a newsroom.bi", async () => {
    expect(await p6((visit) => ({
      sent: [{ url: "https://experiences.newsroom.bi/e", body: JSON.stringify({ u: id(visit) }) }],
      storage: [encodeURIComponent(JSON.stringify({ firstVisit: "2026-12-25", userId: id(visit) }))],
    }))).toEqual(FAILED);
  });

  it.each([
    ["JW Player", "https://prd.jwpltx.com/v1/jwplayer6/ping.gif?pid="],
    ["comScore", "https://sb.scorecardresearch.com/p?c12="],
    ["Sensic (GfK)", "https://de-config.sensic.net/tx?instanceid="],
    ["Permutive", "https://api.edge.permutive.app/v2.0/identify?k="],
    ["Amazon Ads", "https://aax.amazon-adsystem.com/x?u="],
    ["GPT", "https://securepubads.g.doubleclick.net/gampad/ads?ppid="],
    ["Metricool", "https://tracker.metricool.com/c3po.jpg?h="],
  ])("%s: identificador guardado enviado a su dominio", async (_provider, prefix) => {
    expect(await p6((visit) => ({ sent: [{ url: `${prefix}${id(visit)}` }], storage: [id(visit)] }))).toEqual(FAILED);
  });
});
