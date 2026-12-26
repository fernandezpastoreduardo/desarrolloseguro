/**
 * Caso de aceptación de V4: GA4 envía el identificador de `_ga` antes de elegir y sigue enviando el mismo tras «Rechazar»
 * y recargar. Forma de lo visto en una web autorizada el 2026-12-26; todos los identificadores son inventados.
 */
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import type { Page, Request } from "playwright";
import { describe, expect, it } from "vitest";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { createClarityEvidenceSealer } from "./public-audit-clarity-evidence-seal.js";
import { readBeforeChoiceStored } from "./public-audit-v2-before-choice-stored.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { ThirdPartyRequestTracker } from "./public-audit-v2-browser-request-tracker.js";
import { BeforeChoiceConnectionLedger } from "./public-audit-v2-connection-ledger.js";
import { CookielessAuxStages } from "./public-audit-v2-cookieless-aux-budget.js";
import { CookielessIdentifierMeasurement } from "./public-audit-v2-cookieless-measurement.js";
import { withNetworkPhases } from "./public-audit-v2-network-runner-fixtures.js";
import { storedIdentifierLeaves } from "./public-audit-v2-request-content.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

const HOST = "example.org";
const CATALOG = createDefaultPublicAuditTrackerCatalogV2();
/** Cada carga limpia estrena identificadores; dentro de una carga, la recarga conserva los mismos. */
type Visit = { cid: string; session: string };
const visit = (load: number): Visit => ({ cid: `111222333${load}.170000000${load}`, session: `171111111${load}` });
const cookiesOf = ({ cid, session }: Visit) => [
  { name: "_ga", domain: ".example.org", value: `GA1.1.${cid}`, expires: 2_000_000_000 },
  { name: "_ga_SITIO00001", domain: ".example.org", value: `GS2.1.s${session}$o1$g0$t${session}$j60$l0$h0`, expires: 2_000_000_000 },
];
const collect = ({ cid, session }: Visit, event: string) =>
  `https://region1.google-analytics.com/g/collect?v=2&tid=G-SITIO00001&cid=${cid}&sid=${session}&en=${event}` +
  "&dl=https%3A%2F%2Fexample.org%2F&dt=Portada&sr=1920x1080&ul=es-es&uaa=x86&uab=64&uap=Windows&uapv=15.0.0";
const post = (url: string) => ({
  url: () => url, method: () => "POST", resourceType: () => "ping", postDataBuffer: () => null,
  headers: () => ({}), allHeaders: async () => ({}), sizes: async () => ({ responseBodySize: 0, responseHeadersSize: 0 }),
}) as unknown as Request;

async function beforeChoice(of: Visit) {
  const page = new EventEmitter();
  const ledger = new BeforeChoiceConnectionLedger(HOST);
  ledger.attach(page as unknown as Page);
  const cookies = cookiesOf(of);
  const request = post(collect(of, "page_view"));
  ledger.markBlocked(request);
  page.emit("request", request);
  page.emit("requestfailed", request);
  const values = [of.cid, `GA1.1.${of.cid}`];
  const connections = await ledger.snapshot(new Set(storedIdentifierLeaves(cookies.map(({ value }) => value))),
    new Map(values.map((value) => [value, "analytics" as const])), new Map(values.map((value) => [value, "google-analytics"])));
  const stored = await readBeforeChoiceStored({
    page: { frames: () => [] } as unknown as Page, cookies, siteHostname: HOST,
    classifier: CATALOG.classifier, recaptchaLoaded: false,
  });
  return { connections, stored };
}

/** La recarga tras «Rechazar»: `page_view` y `scroll` con el mismo `cid`, ambos bloqueados por el análisis. */
async function afterReject(of: Visit) {
  const measurement = new CookielessIdentifierMeasurement({ catalog: CATALOG, writeDiagnostic: () => undefined });
  const page = Object.assign(new EventEmitter(), {
    url: () => `https://${HOST}/`,
    reload: async () => {
      for (const event of ["page_view", "scroll"]) {
        const request = post(collect(of, event));
        page.emit("request", request);
        blocked.add(request);
        page.emit("requestfailed", request);
      }
      page.emit("load");
      return null;
    },
  });
  const blocked = new WeakSet<Request>();
  return measurement.measureAfterReject({
    page: page as unknown as Page, requestedHostname: HOST,
    readStoredValues: async () => cookiesOf(of).map(({ value }) => value),
    readMeasurementValues: async () => [`GA1.1.${of.cid}`, of.cid],
    wasBlocked: (request) => blocked.has(request),
    signal: new AbortController().signal, quietWindowMs: 5, quietMaxWaitMs: 1_000, stages: new CookielessAuxStages(),
  });
}

const SEAL = "https://desarrolloseguro.org/desarrollo-seguro/api/badges/verify";

/** El sello propio verifica por POST desde la web auditada: el análisis lo bloquea y queda como intento. */
async function sealOnly(withSeal: boolean) {
  const page = new EventEmitter();
  const ledger = new BeforeChoiceConnectionLedger(HOST);
  ledger.attach(page as unknown as Page);
  if (withSeal) {
    const request = post(SEAL);
    ledger.markBlocked(request);
    page.emit("request", request);
    page.emit("requestfailed", request);
  }
  const connections = await ledger.snapshot(new Set<string>(), new Map(), new Map());
  const stored = await readBeforeChoiceStored({
    page: { frames: () => [] } as unknown as Page, cookies: [], siteHostname: HOST,
    classifier: CATALOG.classifier, recaptchaLoaded: false,
  });
  return { ...(await observe(1)), cookies: [], beforeChoiceConnections: connections, beforeChoiceStored: stored, afterReject: undefined,
    thirdPartyRequests: withSeal ? [{ hostname: "desarrolloseguro.org", resourceType: "fetch", statusCode: null, outcome: "blocked", hasIdentifierParam: false }] : [],
  } as unknown as PublicAuditV2BrowserObservation;
}

async function observe(number: number) {
  const of = visit(number);
  const { connections, stored } = await beforeChoice(of);
  const { attemptedProviders, blockedProviders, ...identifier } = await afterReject(of);
  const cookies = cookiesOf(of).map(({ name }) => ({
    name, domain: HOST, secure: false, httpOnly: false, sameSite: "lax", session: false, setBy: "unknown",
  }));
  const load = {
    status: "observed", failureCode: null, requestedHostname: HOST, pageLoad: "complete", pendingRequestCount: 0,
    observedAt: "2026-12-16T10:00:04.000Z", cookies, webStorage: [], thirdPartyRequests: [], discardedEntries: 0,
    unreadEntries: 0, beforeChoiceConnections: connections, beforeChoiceStored: stored,
    afterReject: {
      status: "applied", observedAt: "2026-12-16T10:00:05.000Z", cookies, webStorage: [], thirdPartyRequests: [],
      pageLoad: "complete", pendingRequestCount: 0, cookielessIdentifier: identifier,
      cookielessAttemptedProviders: attemptedProviders, cookielessBlockedProviders: blockedProviders,
    },
    consentStageCapture: {
      snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] }, controlNodes: [],
      noticeProbe: { status: "read", observedMs: 6000, firstVisibleMs: null, withoutScrolling: null, options: [], unclassifiedOverlay: false, cookieFirstSeen: [] },
    },
  } as unknown as PublicAuditV2BrowserObservation;
  return load;
}

async function report(load?: () => Promise<PublicAuditV2BrowserObservation>) {
  let loads = 0;
  const check = (controlId: string, evidence: Record<string, unknown>) => ({ controlId, evidence }) as ScanCheck;
  let tick = Date.parse("2026-12-16T10:00:00.000Z");
  const result = await createPublicAuditV2BrowserProcessor({
    runner: { execute: withNetworkPhases(async () => ({ checks: [
      check("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
      check("DS-TLS-01", { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true }),
      check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
      check("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false }),
    ] })) } as never,
    observeBeforeChoice: load ?? (async () => observe((loads += 1))),
    consentStage: true,
    afterReject: true,
    sealClarityEvidence: createClarityEvidenceSealer(Buffer.alloc(32, 1)),
    readCookiePolicy: (async () => ({ status: "not_read", reason: "not_found" })) as never,
    catalog: CATALOG,
    onProgress: () => undefined,
    now: () => new Date((tick += 1_000)),
    createId: randomUUID,
  }).execute({
    jobId: "123e4567-e89b-42d3-a456-426614174001", hostname: HOST, profileVersion: "public-audit-v1",
    targetUrl: `https://${HOST}/`, leaseToken: "123e4567-e89b-42d3-a456-426614174002",
    analysisId: "123e4567-e89b-42d3-a456-426614174003",
  } as never, new AbortController().signal);
  if (result.outcome === "failed") throw new Error(`failed: ${JSON.stringify(result)}`);
  return (result as unknown as { report: {
    findings: { findingCode: string; status: string }[];
    beforeChoiceConnections: { loads: { rows: { identifiers: string[]; data: string[]; provider: string | null }[] }[] };
    score: { dimensions: { privacy: unknown }; controls: { controlId: string; status: string; deduction: number }[] };
  } }).report;
}

describe("GA4 antes de elegir y tras rechazar", () => {
  it("observa qué se envía antes de elegir: identificador de usuario y de sesión, URL, título y dispositivo", async () => {
    const [row] = (await report()).beforeChoiceConnections.loads[0]!.rows;
    expect(row).toMatchObject({
      provider: expect.stringContaining("Google"),
      identifiers: ["user", "session"], data: ["page_url", "page_title", "browser_device"],
    });
  });

  it("resta en Privacidad una vez antes de elegir y otra tras rechazar, sin contar dos veces el mismo hecho", async () => {
    const published = await report();
    const failed = published.score.controls.filter(({ controlId, status }) => /^P/u.test(controlId) && status === "failed");
    expect(failed.map(({ controlId, deduction }) => [controlId, deduction])).toEqual([["P3", 50], ["P6", 50], ["P7", 0]]);
    expect(published.score.dimensions.privacy).toEqual({ status: "scored", score: 0 });
    expect(published.findings.filter(({ findingCode }) => findingCode === "tracking_identifier_after_reject"))
      .toHaveLength(1);
    const { evidence } = published as unknown as { evidence: { type: string; phase: string; attempted?: true }[] };
    expect(evidence.filter((row) => row.type === "identifier_transmission" && row.phase === "rejected"))
      .toEqual([expect.objectContaining({ attempted: true })]);
  });
});

describe("sello de DesarrolloSeguro en la web auditada", () => {
  it("su verificación por POST no resta ni produce hallazgos", async () => {
    const [without, sealed] = [await report(() => sealOnly(false)), await report(() => sealOnly(true))];
    const scored = (published: typeof without) => ({
      controls: published.score.controls.map(({ controlId, status, deduction }) => [controlId, status, deduction]),
      findings: published.findings.map(({ findingCode }) => findingCode).sort(),
    });
    expect(scored(sealed)).toEqual(scored(without));
  });
});

describe("balizas POST bloqueadas en el informe", () => {
  /** Lo que el registro de terceros deja de un `sendBeacon` (tipo `ping`) que la puerta bloquea por el método. */
  const beacons = () => {
    const tracker = new ThirdPartyRequestTracker(HOST, { discardedEntries: 0, unreadEntries: 0 });
    for (const url of [collect(visit(1), "page_view"), "https://telemetry.example.net/beacon"]) {
      tracker.markBlocked({ url: () => url, method: () => "POST", resourceType: () => "ping", postDataBuffer: () => null } as unknown as Request,
        "method_blocked");
    }
    return tracker.entries();
  };

  it("no rompen el informe antes de elegir ni tras rechazar", async () => {
    let loads = 0;
    const published = await report(async () => {
      const load = await observe((loads += 1));
      return { ...load, thirdPartyRequests: beacons(), afterReject: { ...load.afterReject!, thirdPartyRequests: beacons() } } as PublicAuditV2BrowserObservation;
    });
    const rows = (published as unknown as { evidence: { type: string; phase: string; hostname: string; resourceType: string; outcome: string }[] })
      .evidence.filter(({ type }) => type === "third_party_request");
    expect(rows.map(({ phase, hostname, resourceType, outcome }) => [phase, hostname, resourceType, outcome]).sort()).toEqual(
      ["before_consent", "rejected"].flatMap((phase) => ["region1.google-analytics.com", "telemetry.example.net"]
        .map((hostname) => [phase, hostname, "other", "blocked"])));
  });
});
