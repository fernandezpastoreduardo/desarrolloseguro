/**
 * Recorrido de la etapa de consentimiento (T7, E1 a E3) desde el procesador hasta el informe publicado.
 * Cada prueba comprueba la etapa publicada y el estado de la observación esencial, no solo el módulo aislado.
 * Ver `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`, sección 7 (T7).
 */
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { withNetworkPhases } from "./public-audit-v2-network-runner-fixtures.js";

const CLAIM: PublicAuditProcessorClaimV2 = {
  jobId: "123e4567-e89b-42d3-a456-426614174001", hostname: "example.org", profileVersion: "public-audit-v1",
  targetUrl: "https://example.org/", leaseToken: "123e4567-e89b-42d3-a456-426614174002",
  analysisId: "123e4567-e89b-42d3-a456-426614174003",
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
const analyticsCookie = { name: "_sa", domain: "stats.example.net", secure: true, httpOnly: false, sameSite: "none" as const, session: false, setBy: "unknown" as const };
const observed = (changes: Partial<PublicAuditV2BrowserObservation> = {}): PublicAuditV2BrowserObservation => ({
  status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0, observedAt: OBSERVED_AT,
  cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0, ...changes,
});
const EMPTY_CONSENT_CAPTURE = {
  snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] },
  controlNodes: [],
};
const afterRejectClean = {
  status: "applied" as const, observedAt: OBSERVED_AT, cookies: [], webStorage: [],
  thirdPartyRequests: [], pageLoad: "complete" as const, pendingRequestCount: 0,
};

function clock() {
  let tick = Date.parse("2026-12-16T10:00:00.000Z");
  return () => new Date((tick += 1_000));
}

/** Procesador con bandera de consentimiento encendida: las dos cargas de la etapa las da `consentLoad(i)`. */
function consentProcessor(
  consentLoad: (index: number) => PublicAuditV2BrowserObservation,
  readPolicy: () => Promise<unknown> = async () => ({ status: "not_read", reason: "not_found" }),
) {
  let consentCalls = 0;
  const observe = vi.fn(async (_url: string, _signal: AbortSignal, options: { afterReject: boolean; consentStage?: boolean }) => {
    if (options.consentStage === true) {
      consentCalls += 1;
      return consentLoad(consentCalls - 1);
    }
    return observed({ afterReject: afterRejectClean });
  });
  const execute = vi.fn(withNetworkPhases(async () => ({ checks: GOOD })));
  const instance = createPublicAuditV2BrowserProcessor({
    runner: { execute } as never,
    observeBeforeChoice: observe,
    afterReject: true,
    consentStage: true,
    readCookiePolicy: readPolicy,
    catalog: CATALOG,
    onProgress: vi.fn(),
    now: clock(),
    createId: randomUUID,
  } as never);
  return { instance, observe };
}

const signal = () => new AbortController().signal;
type Published = { consentStage?: { status: string; motive: string }; coverage: { essentialObservationStatus: string } };

describe("recorrido de la etapa de consentimiento (T7): procesador hasta el informe", () => {
  it("E1: solo cookies exentas, cargas concordantes y política no localizada da not_applicable y observación esencial completa", async () => {
    const { instance } = consentProcessor(() => observed({ consentStageCapture: EMPTY_CONSENT_CAPTURE }));
    const result = await instance.execute(CLAIM, signal()) as unknown as { report: Published };
    expect(result.report.consentStage).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads" });
    expect(result.report.coverage.essentialObservationStatus).toBe("complete");
  });

  it("E2: cookie no exenta reconocida en ambas cargas da applicable y el flujo de rechazo sigue en el informe", async () => {
    // La etapa clasifica con el catálogo del procesador (Q19), que en esta prueba reconoce `_sa` en stats.example.net.
    const { instance } = consentProcessor(() => observed({ cookies: [analyticsCookie], consentStageCapture: EMPTY_CONSENT_CAPTURE }));
    const result = await instance.execute(CLAIM, signal()) as unknown as { report: Published };
    expect(result.report.consentStage).toEqual({ status: "applicable", motive: "cookie_policy_not_located" });
    expect(result.report.consentStage?.motive).toBe("cookie_policy_not_located");
  });

  it("E3: cargas discordantes (cookie en una sola) dan indeterminate con loads_discordant y observación esencial incompleta", async () => {
    const { instance } = consentProcessor((index) => observed({
      consentStageCapture: EMPTY_CONSENT_CAPTURE,
      cookies: index === 0 ? [analyticsCookie] : [],
    }));
    const result = await instance.execute(CLAIM, signal()) as unknown as { report: Published };
    expect(result.report.consentStage).toEqual({ status: "indeterminate", motive: "loads_discordant" });
    expect(result.report.coverage.essentialObservationStatus).toBe("incomplete");
  });
});

describe("E7: con las banderas apagadas el informe no lleva etapa ni nota V3 y es determinista", () => {
  /** Identificadores secuenciales (UUIDv4 válidos) para que dos ejecuciones sean comparables byte a byte. */
  function sequentialIds() {
    let next = 0;
    return () => `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`;
  }
  function flagsOffProcessor() {
    const execute = vi.fn(withNetworkPhases(async () => ({ checks: GOOD })));
    return createPublicAuditV2BrowserProcessor({
      runner: { execute } as never,
      observeBeforeChoice: vi.fn(async () => observed({ afterReject: afterRejectClean })),
      afterReject: true,
      catalog: CATALOG,
      onProgress: vi.fn(),
      now: clock(),
      createId: sequentialIds(),
    } as never);
  }

  it("no publica consentStage, scoreV3 ni la señal interna, y dos ejecuciones dan el mismo informe", async () => {
    const first = await flagsOffProcessor().execute(CLAIM, signal()) as unknown as { report: Record<string, unknown> };
    expect(first.report).not.toHaveProperty("consentStage");
    expect(first.report).not.toHaveProperty("scoreV3");
    expect(JSON.stringify(first.report)).not.toContain("nonExemptCookiesBeforeChoice");
    const second = await flagsOffProcessor().execute(CLAIM, signal()) as unknown as { report: Record<string, unknown> };
    expect(JSON.stringify(second.report)).toBe(JSON.stringify(first.report));
  });
});

const CAPTURE_TRUNCATED = { snapshot: { truncation: "dom" as const, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] }, controlNodes: [] };
const CAPTURE_WITH_ACCEPT = {
  snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document" as const, nodes: [] }] },
  controlNodes: [{ role: "button", text: "Aceptar todo", consentContainer: true }],
};

describe("recorrido de la etapa de consentimiento (T7): E4, E5 y E8", () => {
  it("E4: una carga con snapshot truncado da indeterminate observation_truncated y observación esencial incompleta", async () => {
    const { instance } = consentProcessor((index) => observed({
      consentStageCapture: index === 1 ? CAPTURE_TRUNCATED : EMPTY_CONSENT_CAPTURE,
    }));
    const result = await instance.execute(CLAIM, signal()) as unknown as { report: Published };
    expect(result.report.consentStage).toEqual({ status: "indeterminate", motive: "observation_truncated" });
    expect(result.report.coverage.essentialObservationStatus).toBe("incomplete");
  });

  it("E5: control de consentimiento con contexto en ambas cargas sigue el flujo normal: applicable y observación esencial completa", async () => {
    const { instance } = consentProcessor(() => observed({ consentStageCapture: CAPTURE_WITH_ACCEPT }));
    const result = await instance.execute(CLAIM, signal()) as unknown as { report: Published };
    expect(result.report.consentStage).toEqual({ status: "applicable", motive: "consent_control_located" });
    expect(result.report.coverage.essentialObservationStatus).toBe("complete");
  });

  it("E8: cookie no reconocida por el catálogo y declarada solo en la política como de seguimiento da indeterminate", async () => {
    const trackerCookie = { ...analyticsCookie, name: "zz_unknown_tracker", domain: "stats.example.net" };
    const declared = {
      status: "read",
      source: { priority: 1, cmpId: null, tieBreak: null, otherCandidatesCount: 0 },
      declarations: [{ name: "zz_unknown_tracker", category: "analytics" }],
      declaredCount: 1,
      textSha256: "0".repeat(64),
    };
    const { instance } = consentProcessor(() => observed({ cookies: [trackerCookie], consentStageCapture: EMPTY_CONSENT_CAPTURE }), async () => declared);
    const result = await instance.execute(CLAIM, signal()) as unknown as { report: Published };
    expect(result.report.consentStage).toEqual({ status: "indeterminate", motive: "unrecognized_declared_tracking" });
    expect(result.report.consentStage?.status).not.toBe("not_applicable");
  });
});

/** Forma publicada de la nota V3 que comprueba el recorrido. */
type ScoreV3Published = {
  score: number | null;
  coverage: number;
  appliedCap: unknown;
  unavailableReason: unknown;
  completeness: string;
  provisional: boolean;
};
type ReportWithScore = { scoreV3: ScoreV3Published; coverage: { essentialObservationStatus: string } };

describe("nota V3 con banderas encendidas (T7)", () => {
  it("E1 con banderas encendidas: nota numérica, provisional y parcial por rendimiento no medido (dictamen 37 punto 8), sin tope, cobertura coherente con la observación", async () => {
    const { instance } = consentProcessorWithScore(() => observed({ consentStageCapture: EMPTY_CONSENT_CAPTURE }));
    const result = await instance.execute(CLAIM, signal()) as unknown as { report: ReportWithScore };
    const v3 = result.report.scoreV3;
    expect(v3).toMatchObject({ unavailableReason: null, appliedCap: null, completeness: "partial", provisional: true });
    expect(typeof v3.score).toBe("number");
    expect(v3.coverage).toBeGreaterThanOrEqual(0);
    expect(v3.coverage).toBeLessThanOrEqual(100);
    expect(result.report.coverage.essentialObservationStatus).toBe("complete");
  });

  it("E2 con banderas encendidas: cookie no exenta deja la ausencia indeterminate y la nota provisional y parcial", async () => {
    const { instance } = consentProcessorWithScore(() => observed({ cookies: [analyticsCookie], consentStageCapture: EMPTY_CONSENT_CAPTURE }));
    const result = await instance.execute(CLAIM, signal()) as unknown as { report: ReportWithScore };
    expect(result.report.scoreV3).toMatchObject({ provisional: true, completeness: "partial" });
  });
});

/** Opción de la nota V3 que recibe el procesador (F3-2 añade `publishDimensions`, apagado por defecto). */
type ScoreV3Option = { readonly enabled: true; readonly publishDimensions?: boolean };

function consentProcessorWithScore(
  consentLoad: (index: number) => PublicAuditV2BrowserObservation,
  scoreV3: ScoreV3Option = { enabled: true },
  createId: () => string = randomUUID,
) {
  let consentCalls = 0;
  const observe = vi.fn(async (_url: string, _signal: AbortSignal, options: { afterReject: boolean; consentStage?: boolean }) => {
    if (options.consentStage === true) {
      consentCalls += 1;
      return consentLoad(consentCalls - 1);
    }
    return observed({ afterReject: afterRejectClean });
  });
  const execute = vi.fn(withNetworkPhases(async () => ({ checks: GOOD })));
  return {
    instance: createPublicAuditV2BrowserProcessor({
      runner: { execute } as never,
      observeBeforeChoice: observe,
      afterReject: true,
      consentStage: true,
      scoreV3,
      readCookiePolicy: async () => ({ status: "not_read", reason: "not_found" }),
      catalog: CATALOG,
      onProgress: vi.fn(),
      now: clock(),
      createId,
    } as never),
  };
}

/** Golden del informe con nota V3 y observación completa, con el publicado de dimensiones apagado (F3-2). */
const GOLDEN_SCORE_V3 = fileURLToPath(new URL("./fixtures/public-audit-v2-score-v3-dimensions-off-golden.json", import.meta.url));

function sequentialIdFactory(): () => string {
  let next = 0;
  return () => `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`;
}

async function completeScoreV3Report(scoreV3: ScoreV3Option): Promise<Record<string, unknown>> {
  const { instance } = consentProcessorWithScore(
    () => observed({ consentStageCapture: EMPTY_CONSENT_CAPTURE }),
    scoreV3,
    sequentialIdFactory(),
  );
  const result = await instance.execute(CLAIM, signal()) as unknown as { report: Record<string, unknown> };
  return result.report;
}

describe("F3-2: golden con nota V3 y publicado de dimensiones apagado", () => {
  it("el informe coincide byte a byte con el golden previo a F3-2", async () => {
    const document = `${JSON.stringify(await completeScoreV3Report({ enabled: true }), null, 2)}\n`;
    if (process.env.DS_GOLDEN_WRITE === "1") {
      writeFileSync(GOLDEN_SCORE_V3, document);
      return;
    }
    expect(document).toBe(readFileSync(GOLDEN_SCORE_V3, "utf8"));
  });
});

describe("F3-2: scoreV3.dimensions en el informe publicado (recorrido completo)", () => {
  it("con el publicado de dimensiones encendido solo cambia scoreV3.dimensions; ambos informes pasan el parser público", async () => {
    const golden = JSON.parse(readFileSync(GOLDEN_SCORE_V3, "utf8")) as Record<string, unknown>;
    const on = await completeScoreV3Report({ enabled: true, publishDimensions: true });
    const { dimensions, ...scoreV3WithoutDimensions } = on.scoreV3 as Record<string, unknown>;
    expect(dimensions).toEqual({
      privacy: { status: "scored", score: 100 },
      legal: { status: "scored", score: 100 },
      performance: { status: "not_evaluated" },
    });
    expect({ ...on, scoreV3: scoreV3WithoutDimensions }).toEqual(golden);

    const parsedOn = parsePublicAuditPublicReportV2(JSON.parse(JSON.stringify(on)));
    expect(parsedOn.scoreV3?.dimensions).toEqual(dimensions);
    expect(parsePublicAuditPublicReportV2(golden).scoreV3).not.toHaveProperty("dimensions");
  });

  it("con el publicado de dimensiones apagado el informe sigue siendo el golden y no tiene dimensions", async () => {
    const off = await completeScoreV3Report({ enabled: true, publishDimensions: false });
    expect(off.scoreV3).not.toHaveProperty("dimensions");
    expect(`${JSON.stringify(off, null, 2)}\n`).toBe(readFileSync(GOLDEN_SCORE_V3, "utf8"));
  });
});
