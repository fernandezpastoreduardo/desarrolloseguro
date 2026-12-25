import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import {
  annotateAfterRejectWithRecognition,
  annotateBrowserObservationWithRecognition,
  createDefaultPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

/*
 * Clase completa de peticiones de terceros sin respuesta: cualquier `outcome` que no sea `completed` (pendiente, fallida,
 * bloqueada), en cualquier rama y fase, leído con la carga declarada completa o no, no hace fallar el ensamblado y la
 * fase conserva el hecho. Solo `pending` con carga completa era inválido en core: el anotador lo convierte en carga
 * no completa.
 */

const T = "2026-12-15T10:00:05.000Z";
const CATALOG = createDefaultPublicAuditTrackerCatalogV2();

const OBSERVED = {
  dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
  tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
  http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
  headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
} as const;

const REQUESTS = [
  { outcome: "completed", statusCode: 200 },
  { outcome: "failed", statusCode: null },
  { outcome: "blocked", statusCode: null },
  { outcome: "pending", statusCode: null },
] as const;
const LOADS = ["complete", "incomplete"] as const;
const BRANCH_PHASES = [["before_consent", 0], ["rejected", 1]] as const;

function browserFacts(pageLoad: (typeof LOADS)[number], request: (typeof REQUESTS)[number] | null) {
  return {
    observedAt: T, pageLoad, cookies: [], webStorage: [],
    thirdPartyRequests: request === null
      ? []
      : [{ hostname: "cdn.example.net", resourceType: "fetch", statusCode: request.statusCode, outcome: request.outcome, hasIdentifierParam: false }],
  };
}

function capture(extra: Partial<PublicAuditBaselineCaptureInputV2>): PublicAuditBaselineCaptureInputV2 {
  return {
    analysisId: "123e4567-e89b-42d3-a456-426614174030",
    runId: "123e4567-e89b-42d3-a456-426614174031",
    requestId: "123e4567-e89b-42d3-a456-426614174032",
    requestedHostname: "example.org", observedAt: T,
    ...OBSERVED, ...extra,
  } as PublicAuditBaselineCaptureInputV2;
}

const cases = REQUESTS.flatMap((request) => LOADS.flatMap((pageLoad) => BRANCH_PHASES.map(([phase, index]) => ({
  request, pageLoad, phase, index,
}))));

describe("peticiones de terceros sin respuesta en cualquier rama y fase", () => {
  it.each(cases.map((item) => [`${item.phase} ${item.pageLoad} ${item.request.outcome}`, item] as const))(
    "assembles and keeps the request fact: %s",
    (_label, item) => {
      const { request, pageLoad, phase, index } = item;
      // La fase previa al consentimiento lleva la petición cuando es la fase bajo prueba; la del rechazo, si lo es.
      const before = annotateBrowserObservationWithRecognition(
        browserFacts(pageLoad, index === 0 ? request : null), "example.org", CATALOG);
      const afterRejectFacts = browserFacts(pageLoad, index === 1 ? request : null);
      const extra = phase === "before_consent"
        ? { browser: before }
        : {
          browser: before,
          browserAfterReject: {
            ...annotateAfterRejectWithRecognition(
              { status: "applied", ...afterRejectFacts, pendingRequestCount: 0 } as never, "example.org", CATALOG),
            observedAt: T,
          },
        };

      const { captureFacts } = assemblePublicAuditBaselineAggregateV2({
        capture: capture(extra), reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
        completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID,
      });

      const measured = captureFacts.branches[0]!.phases[index]!;
      expect(measured.thirdPartyRequests).toEqual([expect.objectContaining({ outcome: request.outcome })]);
      // La fase declara carga completa solo si la carga se leyó completa y ninguna petición sigue sin respuesta.
      expect(measured.browserLoadComplete).toBe(pageLoad === "complete" && request.outcome !== "pending");
    },
  );
});
