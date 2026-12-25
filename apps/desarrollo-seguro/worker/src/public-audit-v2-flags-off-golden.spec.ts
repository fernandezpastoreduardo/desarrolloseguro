/**
 * Golden de igualdad con las banderas apagadas (T7): el informe publicado de dos casos no cambia respecto al commit base
 * (`00942145`). Se regenera solo con `DS_GOLDEN_WRITE=1` ejecutado sobre el código base; sin esa variable, compara.
 * Ver `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`, sección 9 (Q18).
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { isRankableScoreV4 } from "@desarrolloseguro/core/public-audit-rubric-v4-score";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import type { PublicAuditScoreV3PublicationOption } from "./public-audit-v2-score-v3-publication.js";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditProcessorClaimV2 } from "./public-audit-worker-loop-v2.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { withNetworkPhases } from "./public-audit-v2-network-runner-fixtures.js";

const GOLDEN = fileURLToPath(new URL("./fixtures/public-audit-v2-flags-off-golden.json", import.meta.url));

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
const afterRejectClean = {
  status: "applied" as const, observedAt: OBSERVED_AT, cookies: [], webStorage: [],
  thirdPartyRequests: [], pageLoad: "complete" as const, pendingRequestCount: 0,
};

/** Reloj y IDs deterministas: dos ejecuciones con el mismo código producen exactamente el mismo JSON. */
function run(observation: PublicAuditV2BrowserObservation, scoreV3?: PublicAuditScoreV3PublicationOption) {
  let tick = Date.parse("2026-12-16T10:00:00.000Z");
  let next = 0;
  const execute = vi.fn(withNetworkPhases(async () => ({ checks: GOOD })));
  const instance = createPublicAuditV2BrowserProcessor({
    runner: { execute } as never,
    observeBeforeChoice: vi.fn(async () => observation),
    afterReject: true,
    catalog: CATALOG,
    ...(scoreV3 === undefined ? {} : { scoreV3 }),
    onProgress: vi.fn(),
    now: () => new Date((tick += 1_000)),
    createId: () => `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`,
  } as never);
  return instance.execute(CLAIM, new AbortController().signal);
}

async function goldenDocument(): Promise<string> {
  const clean = await run(observed({ afterReject: afterRejectClean }));
  const withCookie = await run(observed({ afterReject: afterRejectClean, cookies: [analyticsCookie] }));
  return `${JSON.stringify({ clean, withCookie }, null, 2)}\n`;
}

describe("golden con banderas apagadas (T7)", () => {
  it("el informe publicado con banderas apagadas coincide byte a byte con el golden del commit base", async () => {
    const document = await goldenDocument();
    if (process.env.DS_GOLDEN_WRITE === "1") {
      writeFileSync(process.env.DS_GOLDEN_PATH ?? GOLDEN, document);
      return;
    }
    expect(document).toBe(readFileSync(GOLDEN, "utf8"));
  });
});

/** SHA-256 del golden de la base de integración (LOTE4 + «antes de elegir» publicado una sola vez, mac/informe): la nota V4 no cambia el informe con la bandera apagada. */
const GOLDEN_SHA256_BASE = "b36ca6f34c204cf5cf946c95a2257d6830ae9ecd478977bd2795bd11d647f85f";

/** Informe publicado del procesador; falla si el procesador no devolvió un informe. */
async function reportFrom(scoreV3?: PublicAuditScoreV3PublicationOption): Promise<PublicAuditPublishedReportV2> {
  const result = await run(observed({ afterReject: afterRejectClean }), scoreV3);
  if (!("report" in result)) throw new Error("el procesador no devolvió informe");
  // El informe ya pasó el parser del ensamblador; aquí solo se tipa para leer `scoreV4`, `scoreV3`, `rubric` y `score`.
  return result.report as unknown as PublicAuditPublishedReportV2;
}

describe("DIC40D. Nota parcial V4 detrás de bandera", () => {
  it("el golden de banderas apagadas es byte a byte el de la base de integración", () => {
    expect(createHash("sha256").update(readFileSync(GOLDEN)).digest("hex")).toBe(GOLDEN_SHA256_BASE);
  });

  it("con la opción V4 apagada el informe no lleva scoreV4 y su nota y rúbrica no cambian", async () => {
    const off = await reportFrom();
    const on = await reportFrom({ enabled: false, partialScoreV4: true });
    expect(off).not.toHaveProperty("scoreV4");
    expect(on.scoreV4).toBeDefined();
    expect(on.scoreV4?.rubricVersion).toBe("public-audit-rubric-v4");
    expect(on.scoreV3).toBeUndefined();
    expect(on.rubric).toEqual(off.rubric);
    expect(on.score).toEqual(off.score);
  });

  it("la nota V4 parcial de un informe no es rankable cuando es provisional o no tiene cifra", async () => {
    const block = (await reportFrom({ enabled: false, partialScoreV4: true })).scoreV4;
    expect(block).toBeDefined();
    if (block === undefined) return;
    const rankable = block.score !== null && !block.provisional;
    expect(isRankableScoreV4(block)).toBe(rankable);
  });
});
