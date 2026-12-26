import type { PublicAuditV2EquivalentOption } from "./public-audit-v2-browser-observation-types.js";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import type { PublicAuditV2AfterReject, PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2BrowserObserveOptions } from "./public-audit-v2-browser-coordinator-client.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { parseProcessorResult, type PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";
import { withNetworkPhases } from "./public-audit-v2-network-runner-fixtures.js";

const CLAIM: PublicAuditProcessorClaimV2 = {
  jobId: "123e4567-e89b-42d3-a456-426614174001", hostname: "example.org", profileVersion: "public-audit-v1",
  targetUrl: "https://example.org/", leaseToken: "123e4567-e89b-42d3-a456-426614174002",
  analysisId: "123e4567-e89b-42d3-a456-426614174001",
};

const CATALOG = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-analytics", provider: "Synthetic Analytics", category: "analytics",
    hostnames: ["stats.example.net"], cookieNames: ["_sa"], firstPartyNames: [],
    sourceUrl: "https://example.net/docs", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: "synthetic-catalog-v1",
});

const check = (controlId: string, evidence: Record<string, unknown>) => ({ controlId, evidence }) as ScanCheck;
const GOOD: ScanCheck[] = [
  check("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
  check("DS-TLS-01", { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true }),
  check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
  check("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false }),
];

const OBSERVED_AT = "2026-12-16T10:00:04.000Z";
const tracker = { name: "_sa", domain: "stats.example.net", secure: true, httpOnly: false, sameSite: "none" as const, session: false, setBy: "unknown" as const };
const unknownCookie = { ...tracker, name: "sid", domain: "example.org" };
const reading = (cookies: (typeof tracker)[]) => ({
  status: "applied" as const, observedAt: OBSERVED_AT, cookies, webStorage: [], thirdPartyRequests: [],
  pageLoad: "complete" as const, pendingRequestCount: 0,
});

const equivalent = (
  cookies: (typeof tracker)[],
  changes: {
    kind?: "technical_only" | "functional_only" | "necessary_only"; buttonLabel?: string; exclusionsExplained?: "yes" | "no";
    nonNecessaryExcluded?: boolean; cmpScope?: "all_non_necessary" | "includes_optional" | null;
  } = {},
): PublicAuditV2AfterReject => ({
  status: "control_not_found",
  equivalentOption: {
    kind: "technical_only", buttonLabel: "Solo cookies técnicas", layer: "first", exclusionsExplained: "yes",
    nonNecessaryExcluded: false, cmpScope: "all_non_necessary",
    explanationText: "No se instalan cookies de publicidad.", outcome: reading(cookies), ...changes,
  },
});

/** Aviso visible, con las cookies después de él: aceptar y configurar, sin rechazar salvo que se pida. */
const SUBSTITUTE_NAME: Record<string, string> = {
  technical_only: "Solo cookies técnicas", functional_only: "Aceptar funcionales", necessary_only: "Aceptar necesarias",
};
const capture = (options: ("accept" | "reject" | "configure")[], rejection = "technical_only") => ({
  snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] },
  controlNodes: [],
  noticeProbe: {
    status: "read" as const, observedMs: 6000, firstVisibleMs: 1000, withoutScrolling: true, options, cookieFirstSeen: [],
    unclassifiedOverlay: false,
    firstLayer: {
      readComplete: true, rejection, acknowledgeOnly: false,
      ...(rejection.endsWith("_only") ? { substitute: SUBSTITUTE_NAME[rejection]! } : {}),
    },
  },
});

function equivalentIncomplete(): PublicAuditV2AfterReject {
  const base = equivalent([unknownCookie]) as { status: "control_not_found"; equivalentOption?: PublicAuditV2EquivalentOption };
  const option = base.equivalentOption!;
  return { ...base, equivalentOption: { ...option, outcome: { ...option.outcome, pageLoad: "incomplete" } as never } };
}

type Observation = PublicAuditV2BrowserObservation;
const observed = (
  afterReject: PublicAuditV2AfterReject, options: ("accept" | "reject" | "configure")[], rejection?: string,
): Observation => ({
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0,
  observedAt: OBSERVED_AT, cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0,
  afterReject, consentStageCapture: capture(options, rejection),
} as Observation);

type Report = {
  consentChoice?: Record<string, unknown>;
  consentClicks?: unknown[];
  findings: Array<{ findingCode: string; classification: string }>;
  score: {
    consentInputs: { concordantRejections: number };
    appliedCap: { maximum: number; reason: string } | null;
    controls: Array<{ controlId: string; status: string; deduction: number; observation?: string }>;
  };
};

/** Ejecuta el procesador con una lectura por cada carga que pide el paso posterior y valida como el bucle del worker. */
async function run(
  loads: (PublicAuditV2AfterReject | Error)[], options: ("accept" | "reject" | "configure")[] = ["accept", "configure"],
  rejection = "technical_only", policyStatesExclusion = false, unverifiedLoad: number | null = null, transparency = false,
) {
  let next = 0;
  const observe = vi.fn(async (_url: string, _signal: AbortSignal, requested?: PublicAuditV2BrowserObserveOptions) => {
    if (requested?.afterReject !== true) return observed({ status: "control_not_found" }, options, rejection);
    const load = loads[next++];
    if (load === undefined) throw new Error("unexpected_extra_load");
    if (load instanceof Error) throw load;
    const observation = observed(load, options, rejection);
    return next - 1 === unverifiedLoad
      ? { ...observation, pageLoad: "incomplete" as const, egressUnverified: true as const } : observation;
  });
  let tick = Date.parse("2026-12-16T10:00:00.000Z");
  const processor = createPublicAuditV2BrowserProcessor({
    runner: { execute: withNetworkPhases(async () => ({ checks: GOOD })) } as never,
    observeBeforeChoice: observe, afterReject: true, consentStage: true, transparency,
    readCookiePolicy: (async (input: { buttonLabel?: string }) => policyStatesExclusion && input.buttonLabel !== undefined
      ? { status: "read", source: { priority: 2, cmpId: null, tieBreak: false, otherCandidatesCount: 0 }, declarations: [],
        declaredCount: 0, textSha256: "0".repeat(64), statesButtonExcludesAll: true }
      : { status: "not_read", reason: "not_found" }) as never,
    catalog: CATALOG, onProgress: () => undefined, now: () => new Date((tick += 1_000)), createId: randomUUID,
  });
  const result = await processor.execute(CLAIM, new AbortController().signal);
  const claim = { jobId: CLAIM.jobId, hostname: CLAIM.hostname, profileVersion: CLAIM.profileVersion, targetUrl: CLAIM.targetUrl, leaseToken: CLAIM.leaseToken };
  expect(parseProcessorResult(result, claim as never)).not.toBeNull();
  const report = (result as unknown as { report: Report }).report;
  const control = (id: string) => report.score.controls.find(({ controlId }) => controlId === id)!;
  expect(() => parsePublicAuditPublicReportV2(report)).not.toThrow();
  return { report, l2: control("L2"), l4: control("L4"), choiceLoads: next, requests: observe.mock.calls.map((call) => call[2]) };
}

describe("REJ2: segunda carga solo con persistencia de rastreo", () => {

  const clicked = (cookies: (typeof tracker)[], label: string | null, mechanism: "first_layer" | "frame", cmp: "cookiebot" | null) => ({
    ...reading(cookies), clicked: { label, mechanism, cmp },
  });

  it("rechazo limpio: guarda texto, CMP y carga; un informe guardado sin el campo se sigue abriendo", async () => {
    const { report, choiceLoads } = await run(
      [clicked([unknownCookie], "Rechazar todo", "first_layer", "cookiebot")], ["accept", "reject"]);
    expect(choiceLoads).toBe(1);
    expect(report.consentChoice).toBeUndefined();
    expect(report.consentClicks).toEqual([{ load: 1, text: "Rechazar todo", mechanism: "cookiebot" }]);
    expect(parsePublicAuditPublicReportV2(report).consentClicks).toEqual(report.consentClicks);
    const stored = { ...report };
    delete stored.consentClicks;
    expect(parsePublicAuditPublicReportV2(stored).consentClicks).toBeUndefined();
  });

  it("con dos cargas guarda una entrada por carga, el texto acotado a 60 y el mecanismo sin CMP reconocido", async () => {
    const { report } = await run([
      clicked([tracker], `Rechazar ${"x".repeat(80)}`, "first_layer", null), clicked([tracker], null, "frame", null),
    ], ["accept", "reject"]);
    expect(report.consentClicks).toEqual([
      { load: 1, text: `Rechazar ${"x".repeat(51)}`, mechanism: "first_layer" },
      { load: 2, text: null, mechanism: "frame" },
    ]);
    for (const consentClicks of [[], [{ load: 1, text: "x".repeat(61), mechanism: "frame" }],
      [{ load: 1, text: "Rechazar", mechanism: "frame", cmp: null }]]) {
      expect(() => parsePublicAuditPublicReportV2({ ...report, consentClicks })).toThrow();
    }
  });

  it("rechazo sin persistencia: una sola carga y el informe no cambia", async () => {
    const { report, choiceLoads } = await run([reading([unknownCookie])], ["accept", "reject"]);
    expect(choiceLoads).toBe(1);
    expect(report.consentChoice).toBeUndefined();
    expect(report.score.consentInputs.concordantRejections).toBe(1);
  });

  it("rechazo con persistencia reproducida: dos cargas, dos rechazos concordantes y tope 50", async () => {
    const { report, l2, choiceLoads } = await run([reading([tracker]), reading([tracker])], ["accept", "reject"]);
    expect(choiceLoads).toBe(2);
    expect(report.consentChoice).toEqual({
      version: 1, choice: "reject", buttonLabel: null, exclusionsExplained: null, nonNecessaryExcluded: null, excludedScope: null, loads: null,
      trackingObserved: true, secondLoad: "reproduced",
    });
    expect(report.score.consentInputs.concordantRejections).toBe(2);
    expect(l2).toMatchObject({ status: "failed", deduction: 50 });
    expect(report.score.appliedCap).toMatchObject({ maximum: 50, reason: "rejection_not_respected_accredited" });
    // El informe publicado se lee con el hecho; sin él, dos rechazos concordantes no se sostienen.
    expect(parsePublicAuditPublicReportV2(report).consentChoice).toEqual(report.consentChoice);
    const withoutFact = { ...report };
    delete withoutFact.consentChoice;
    expect(() => parsePublicAuditPublicReportV2(withoutFact)).toThrow();
  });

  it.each([
    ["no se reproduce", reading([unknownCookie]), "not_reproduced"],
    ["no llega a pulsar", { status: "control_not_found" } as const, "not_read"],
    ["falla", new Error("boom"), "not_read"],
  ] as const)("la segunda carga %s: resta sin tope", async (_name, second, secondLoad) => {
    const { report, l2 } = await run([reading([tracker]), second], ["accept", "reject"]);
    expect(report.consentChoice).toMatchObject({ choice: "reject", secondLoad });
    expect(report.score.consentInputs.concordantRejections).toBe(1);
    expect(l2).toMatchObject({ status: "failed", deduction: 50 });
    expect(report.score.appliedCap).toBeNull();
  });

  it("«solo técnicas» que cumple las cuatro condiciones: L2 resta 50, sin hallazgo de rechazo ni tope", async () => {
    const { report, l2, choiceLoads } = await run([equivalent([tracker]), equivalent([tracker])]);
    expect(choiceLoads).toBe(2);
    expect(report.consentChoice).toEqual({
      version: 1, choice: "technical_only", buttonLabel: "Solo cookies técnicas", exclusionsExplained: "yes",
      nonNecessaryExcluded: false, excludedScope: "all_by_cmp_config", loads: ["tracking_continued", "tracking_continued"],
      trackingObserved: true, secondLoad: "reproduced",
    });
    expect(l2).toEqual({ controlId: "L2", status: "failed", deduction: 50 });
    expect(report.score.consentInputs.concordantRejections).toBe(0);
    expect(report.score.appliedCap).toBeNull();
    expect(report.findings.map(({ findingCode }) => findingCode).filter((code) => code.includes("reject"))).toEqual([]);
  });

  it.each([
    ["el aviso no explica la exclusión", [equivalent([tracker], { exclusionsExplained: "no" }), equivalent([tracker], { exclusionsExplained: "no" })]],
    ["no se reproduce", [equivalent([tracker]), equivalent([unknownCookie])]],
    ["la segunda carga ofrece otro botón", [equivalent([tracker]), equivalent([tracker], { buttonLabel: "Solo técnicas" })]],
    ["es «solo funcionales»", [
      equivalent([tracker], { kind: "functional_only", buttonLabel: "Solo funcionales" }),
      equivalent([tracker], { kind: "functional_only", buttonLabel: "Solo funcionales" }),
    ]],
  ] as const)("botón sustituto cuando %s: L2 no resta", async (_name, loads) => {
    const { report, l2 } = await run([...loads]);
    expect(l2).toEqual({ controlId: "L2", status: "not_evaluated", deduction: 0, observation: "equivalent_option_selected" });
    expect(report.consentChoice).toMatchObject({ trackingObserved: true });
    expect(report.score.appliedCap).toBeNull();
  });

  it("si la sonda del aviso vio «Rechazar», no se publica que no se ofrecía", async () => {
    const { report, choiceLoads } = await run([equivalent([tracker]), equivalent([tracker])], ["accept", "reject"], "clear");
    expect(report.consentChoice).toBeUndefined();
    expect(choiceLoads).toBeLessThanOrEqual(2);
  });

  describe("L4: segunda carga del sustituto de «Rechazar»", () => {
    const off = { exclusionsExplained: "no" as const };
    const functional = { ...off, kind: "functional_only" as const, buttonLabel: "Aceptar funcionales" };
    const necessary = { ...off, kind: "necessary_only" as const, buttonLabel: "Aceptar necesarias" };

    it.each([
      ["technical_only", off], ["functional_only", functional], ["necessary_only", necessary],
    ] as const)("%s con rastreo en las dos cargas: L4 fallado −25 y L2 sin resta", async (rejection, changes) => {
      const { l2, l4, choiceLoads } = await run([equivalent([tracker], changes), equivalent([tracker], changes)], undefined, rejection);
      expect(choiceLoads).toBe(2);
      const kind = rejection.replace("_only", "");
      expect(l4).toEqual({ controlId: "L4", status: "failed", deduction: 25, observation: `substitute_${kind}_continued_tracking` });
      expect(l2.status).toBe("not_evaluated");
    });

    it("si el aviso explica que excluye todo lo no necesario, va por L2 y L4 no aplica", async () => {
      const { l2, l4 } = await run([
        equivalent([tracker], { nonNecessaryExcluded: true }), equivalent([tracker], { nonNecessaryExcluded: true })]);
      expect(l2.deduction).toBe(50);
      expect(l4).toEqual({ controlId: "L4", status: "not_applicable", deduction: 0 });
    });

    it("el rastreo cesa en las dos cargas: L4 superado", async () => {
      const { l4, choiceLoads, report } = await run([equivalent([unknownCookie], off), equivalent([unknownCookie], off)]);
      expect(choiceLoads).toBe(2);
      expect(l4).toEqual({ controlId: "L4", status: "passed", deduction: 0 });
      expect(report.consentChoice).toMatchObject({ trackingObserved: false, loads: ["nothing_remained", "nothing_remained"] });
    });

    it.each([
      ["las cargas discrepan", equivalent([unknownCookie], off), "substitute_discordant"],
      ["la segunda no se puede medir", { status: "control_not_found" } as const, "substitute_inconclusive"],
      ["la segunda no termina de cargar", equivalentIncomplete(), "substitute_inconclusive"],
    ] as const)("%s: L4 sin restar", async (_name, second, observation) => {
      const { l4 } = await run([equivalent([tracker], off), second]);
      expect(l4).toEqual({ controlId: "L4", status: "not_evaluated", deduction: 0, observation });
    });

    const unknown = { ...off, cmpScope: null };

    it("el CMP acepta también opcionales: no aplica y no hace falta repetir sin persistencia", async () => {
      const optional = equivalent([unknownCookie], { ...off, cmpScope: "includes_optional" });
      const { l4, choiceLoads } = await run([optional]);
      expect(choiceLoads).toBe(1);
      expect(l4).toEqual({ controlId: "L4", status: "not_applicable", deduction: 0 });
    });

    it("ni el aviso, ni el CMP, ni la política dicen qué excluye: no concluyente", async () => {
      const { l4 } = await run([equivalent([tracker], unknown), equivalent([tracker], unknown)]);
      expect(l4).toEqual({ controlId: "L4", status: "not_evaluated", deduction: 0, observation: "substitute_scope_unknown" });
    });

    it("la política lo dice: L4 fallado", async () => {
      const { l4, report } = await run(
        [equivalent([tracker], unknown), equivalent([tracker], unknown)], undefined, "technical_only", true);
      expect(l4.deduction).toBe(25);
      expect(report.consentChoice).toMatchObject({ excludedScope: "all_by_policy" });
    });
  });
});

describe("segunda carga sin verificar la salida", () => {
  it("no confirma el rechazo de la primera", async () => {
    const { report } = await run(
      [reading([tracker]), reading([tracker])], ["accept", "reject"], "clear", false, 1);
    expect(report.consentChoice).toMatchObject({ choice: "reject", secondLoad: "not_read" });
    expect(report.score.consentInputs.concordantRejections).toBe(1);
    expect(report.score.appliedCap).toBeNull();
  });

  it("no hace restar a L4", async () => {
    const changes = { exclusionsExplained: "no" as const };
    const { l4 } = await run(
      [equivalent([tracker], changes), equivalent([tracker], changes)], undefined, "technical_only", false, 1);
    expect(l4).toEqual({ controlId: "L4", status: "not_evaluated", deduction: 0, observation: "substitute_inconclusive" });
  });
});

describe("la segunda carga de la elección no repite Transparencia ni su lectura de datos declarados", () => {
  it("la pide solo la primera carga", async () => {
    const { requests } = await run([equivalent([tracker]), equivalent([tracker])], ["accept", "configure"], "technical_only",
      false, null, true);
    expect(requests.filter((request) => request?.afterReject === true).map((request) => request?.transparency === true))
      .toEqual([true, false]);
  });
});
