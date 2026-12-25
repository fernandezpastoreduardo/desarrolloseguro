import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { assemblyRejectionOf } from "./public-audit-assembly-rejection-v2.js";
import { writeSafeStageError } from "./public-audit-safe-error.js";
import {
  annotateBrowserObservationWithRecognition,
  createDefaultPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

/*
 * El fallo de ensamblado conserva la causa cerrada: código del validador y ruta del campo que rechaza. Nunca sale
 * contenido de la página (hosts, URLs, valores, cookies): ningún mensaje o campo fuera del vocabulario cerrado se publica.
 */

const T = "2026-12-15T10:00:05.000Z";
const CATALOG = createDefaultPublicAuditTrackerCatalogV2();
const OBSERVED = {
  dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
  tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
  http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
  headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
} as const;

function capture(extra: Partial<PublicAuditBaselineCaptureInputV2>): PublicAuditBaselineCaptureInputV2 {
  return {
    analysisId: "123e4567-e89b-42d3-a456-426614174030",
    runId: "123e4567-e89b-42d3-a456-426614174031",
    requestId: "123e4567-e89b-42d3-a456-426614174032",
    requestedHostname: "example.org", observedAt: T,
    ...OBSERVED, ...extra,
  } as PublicAuditBaselineCaptureInputV2;
}

function aggregate(input: PublicAuditBaselineCaptureInputV2) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: input, reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID,
  });
}

/** Observación con una petición sin respuesta y la carga declarada completa: core la rechaza en `outcome`. */
function rejectedPendingBrowser() {
  const annotated = annotateBrowserObservationWithRecognition({
    observedAt: T, pageLoad: "incomplete", cookies: [], webStorage: [],
    thirdPartyRequests: [{ hostname: "cdn.example.net", resourceType: "fetch", statusCode: null, outcome: "pending", hasIdentifierParam: false }],
  }, "example.org", CATALOG);
  return { ...annotated, browserLoadComplete: true };
}

function caughtFrom(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error("expected the assembly to reject");
}

describe("el validador conserva el campo que rechaza", () => {
  it("names the rejected field on the error that leaves the bundle", () => {
    const error = caughtFrom(() => aggregate(capture({ browser: rejectedPendingBrowser() })));

    expect(error).toBeInstanceOf(Error);
    expect((error as { validationField?: unknown }).validationField).toBe("thirdPartyRequests.outcome");
  });
});

describe("assemblyRejectionOf", () => {
  it("publishes the closed validator code and field of the rejected pending outcome", () => {
    const error = caughtFrom(() => aggregate(capture({ browser: rejectedPendingBrowser() })));

    expect(assemblyRejectionOf(error)).toEqual({
      validator: "public_audit_capture_bundle_v2_invalid", field: "thirdPartyRequests.outcome",
    });
  });

  it.each([
    "https://secreto.example/ruta?cookie=abc",
    "cdn.example.net",
    "public_audit_capture_bundle_v2_invalid con texto libre",
    "",
  ])("publishes no content from an unknown message: %s", (message) => {
    const rejection = assemblyRejectionOf(new Error(message));

    expect(rejection).toEqual({ validator: "undetermined", field: "undetermined" });
    expect(JSON.stringify(rejection)).not.toMatch(/example|secreto|cookie|https?:/iu);
  });

  it("does not publish a field value that is not in the closed vocabulary", () => {
    const forged = Object.assign(new Error("public_audit_capture_bundle_v2_invalid"), { validationField: "https://secreto.example/x" });

    expect(assemblyRejectionOf(forged)).toEqual({ validator: "public_audit_capture_bundle_v2_invalid", field: "undetermined" });
  });

  it("does not accept a non-Error value", () => {
    expect(assemblyRejectionOf("https://secreto.example")).toEqual({ validator: "undetermined", field: "undetermined" });
  });
});

describe("writeSafeStageError en el ensamblado", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes the closed validator code and field, never the content", () => {
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const error = caughtFrom(() => aggregate(capture({ browser: rejectedPendingBrowser() })));

    writeSafeStageError("assembly", error);

    expect(JSON.parse(String(write.mock.calls.at(-1)?.[0]))).toEqual({
      type: "public_audit_stage_error", stage: "assembly", errorName: "Error",
      errorMessage: "public_audit_capture_bundle_v2_invalid", validationField: "thirdPartyRequests.outcome",
    });
  });

  it("writes no content from a forged error", () => {
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const forged = Object.assign(new Error("https://secreto.example/x"), { validationField: "https://secreto.example/y" });

    writeSafeStageError("assembly", forged);

    expect(String(write.mock.calls.at(-1)?.[0])).not.toMatch(/secreto|example/u);
  });
});
