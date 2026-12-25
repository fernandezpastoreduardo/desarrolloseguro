import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import {
  getPublicAuditCausalRuleRefsV1,
  parsePublicAuditPublicReportV2,
  parsePublicAuditRunV2,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditStoredReportV2,
} from "@desarrolloseguro/core";
import { selectPublicAuditV2ProcessorFactory } from "./public-audit-v2-processor-registry.js";
import { createPublicAuditV2BrowserProcessorFromCoordinator } from "./public-audit-v2-browser-processor-from-coordinator.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { networkRunner } from "./public-audit-v2-network-runner-fixtures.js";
import type { PublicAuditProcessorClaimV2, PublicAuditProcessorResultV2 } from "./public-audit-worker-loop-v2.js";

const failure = vi.hoisted(() => ({ active: false }));
vi.mock("./public-audit-security-dimension-facts-v2.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("./public-audit-security-dimension-facts-v2.js")>();
  return {
    projectSecurityDimensionFactsV2: (...args: Parameters<typeof original.projectSecurityDimensionFactsV2>) => {
      if (failure.active) throw new Error("boom");
      return original.projectSecurityDimensionFactsV2(...args);
    },
  };
});

// Recorrido: bandera de entorno → registro → procesador → informe → lectura de la API → parser de la web.
const FLAG = "DS_PUBLIC_AUDIT_V2_SECURITY_DIMENSION_ENABLED";
const CLAIM: PublicAuditProcessorClaimV2 = {
  jobId: "123e4567-e89b-42d3-a456-426614174001", hostname: "example.org", profileVersion: "public-audit-v1",
  targetUrl: "https://example.org/", leaseToken: "123e4567-e89b-42d3-a456-426614174002",
  analysisId: "123e4567-e89b-42d3-a456-426614174003",
};
const check = (controlId: string, evidence: Record<string, unknown>) => ({ controlId, evidence }) as ScanCheck;
const CHECKS: ScanCheck[] = [
  check("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }),
  check("DS-TLS-01", { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true, tls10Accepted: false, tls11Accepted: false }),
  check("DS-HTTP-01", { statusCode: 200, redirectedToHttps: true, finalScheme: "https" }),
  check("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false }),
];
// C1, C2 y C5 medidos (CSP ausente: -5); C3 y C4 sin hechos de transporte; C6 no aplica (sin cookies antes de elegir).
const EXPECTED = {
  policyVersion: "public-audit-security-dimension-v1", evaluation: "scored", score: 95, measured: 3, applicable: 5,
};

async function run(environment: NodeJS.ProcessEnv): Promise<PublicAuditProcessorResultV2> {
  const factory = selectPublicAuditV2ProcessorFactory(environment, {
    transportRunner: { execute: networkRunner(CHECKS) } as never,
    browserCoordinator: { socketPath: "/run/ds/coordinator.sock", expectedSocketUid: 1101, expectedSocketGid: 1101 },
  });
  return factory(() => undefined).execute(CLAIM, new AbortController().signal) as Promise<PublicAuditProcessorResultV2>;
}

function reportOf(result: PublicAuditProcessorResultV2): Record<string, unknown> {
  if (result.outcome !== "incomplete") throw new Error("expected incomplete");
  return result.report;
}

beforeEach(() => {
  failure.active = false;
  vi.restoreAllMocks();
});

describe("dimensión de seguridad: del worker al informe leído", () => {
  it("con la bandera apagada (por defecto) el informe no trae el campo", async () => {
    expect(Object.hasOwn(reportOf(await run({})), "securityDimension")).toBe(false);
  });

  it("con la bandera encendida publica la dimensión y sobrevive a la lectura de la API y de la web", async () => {
    const result = await run({ [FLAG]: "true" });
    const report = reportOf(result);
    expect(report.securityDimension).toEqual(EXPECTED);

    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const captureFacts = parsePublicAuditCaptureDeterministicFactsV2(JSON.parse(JSON.stringify(result.captureFacts)));
    const parsedRun = parsePublicAuditRunV2(JSON.parse(JSON.stringify(result.run)), { facts: captureFacts });
    const stored = parsePublicAuditStoredReportV2(JSON.parse(JSON.stringify(report)), {
      run: parsedRun, causalRuleRefs: getPublicAuditCausalRuleRefsV1("public-audit-fact-grouping-v1"),
    });
    expect(stored.securityDimension).toEqual(EXPECTED);
    expect(parsePublicAuditPublicReportV2(JSON.parse(JSON.stringify(stored))).securityDimension).toEqual(EXPECTED);
  });

  it("un valor de bandera no reconocido aborta el arranque", () => {
    expect(() => selectPublicAuditV2ProcessorFactory({ [FLAG]: "on" }, {
      transportRunner: {} as never,
      browserCoordinator: { socketPath: "/run/ds/coordinator.sock", expectedSocketUid: 1101, expectedSocketGid: 1101 },
    })).toThrow("public_audit_v2_security_dimension_flag_invalid");
  });

  it("un fallo de la dimensión no tumba el análisis: se publica sin el campo y queda registrado", async () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    failure.active = true;
    const report = reportOf(await run({ [FLAG]: "true" }));
    expect(Object.hasOwn(report, "securityDimension")).toBe(false);
    expect(stderr.mock.calls.join("")).toContain("public_audit_v2_security_dimension_failed");
    expect(stderr.mock.calls.join("")).not.toContain("boom");
  });

  it("el procesador con navegador también la publica", async () => {
    const processor = createPublicAuditV2BrowserProcessorFromCoordinator({
      runner: { execute: networkRunner(CHECKS) } as never,
      coordinator: { socketPath: "/run/ds/coordinator.sock", expectedSocketUid: 1101, expectedSocketGid: 1101 },
      catalog: createDefaultPublicAuditTrackerCatalogV2(),
      onProgress: () => undefined,
      exchange: async () => { throw new Error("coordinator_unavailable"); },
      securityDimension: true,
    });
    expect(reportOf(await processor.execute(CLAIM, new AbortController().signal)).securityDimension).toEqual(EXPECTED);
  });
});
