import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { evaluatePublicAuditHstsDetailV2 } from "@desarrolloseguro/core";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { buildTransportHstsPolicyFactV2 } from "./public-audit-transport-hsts-policy-fact-v2.js";

const T = "2026-12-15T10:00:05.000Z";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174050",
  runId: "123e4567-e89b-42d3-a456-426614174051",
  requestId: "123e4567-e89b-42d3-a456-426614174052",
};

function capture(): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: "example.org", observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
  };
}

function aggregate(transportHttpHomepage?: readonly unknown[]) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: capture(),
    ...(transportHttpHomepage === undefined ? {} : { transportHttpHomepage }),
    reportId: randomUUID(),
    startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z",
    createId: randomUUID,
  });
}

const activePolicy = { state: "active" as const, maxAgeSeconds: 31536000, includeSubDomains: true };

describe("buildTransportHstsPolicyFactV2 (HSTS-2)", () => {
  it("builds the active fact from the https probe policy", () => {
    expect(buildTransportHstsPolicyFactV2({ policy: activePolicy, hostname: "example.org", evidenceRef: randomUUID(), observedAt: T }))
      .toMatchObject({ kind: "transport_hsts_policy", state: "active", maxAgeSeconds: 31536000, includeSubDomains: true });
  });

  it("builds not_observed with null policy fields", () => {
    expect(buildTransportHstsPolicyFactV2({ policy: { state: "not_observed" }, hostname: "example.org", evidenceRef: randomUUID(), observedAt: T }))
      .toMatchObject({ state: "not_observed", maxAgeSeconds: null, includeSubDomains: null });
  });
});

describe("assemblePublicAuditBaselineAggregateV2: transport_hsts_policy", () => {
  it("publishes the HSTS row with the run's host when the fact is passed", () => {
    const fact = buildTransportHstsPolicyFactV2({ policy: activePolicy, hostname: "example.org", evidenceRef: randomUUID(), observedAt: T });
    const { report } = aggregate([fact]);
    expect(report.evidence).toContainEqual(expect.objectContaining({
      type: "transport_hsts_policy", hostname: "example.org", state: "active", maxAgeSeconds: 31536000, includeSubDomains: true,
    }));
  });

  it("publishes no HSTS row when the flag is off", () => {
    const { report } = aggregate();
    expect(report.evidence.map(({ type }) => type)).not.toContain("transport_hsts_policy");
  });

  it("rejects an HSTS fact for another host", () => {
    const foreign = buildTransportHstsPolicyFactV2({ policy: activePolicy, hostname: "other.example", evidenceRef: randomUUID(), observedAt: T });
    expect(() => aggregate([foreign])).toThrow();
  });
});

/**
 * Recorrido HSTS (dictamen 24 §2): cabecera cruda de la respuesta HTTPS -> evaluador -> hecho `transport_hsts_policy`
 * -> fila publicada. Comprueba la política publicada y el literal y la nota de método que el evaluador entrega.
 */
describe("recorrido HSTS: cabecera HTTPS -> evaluador -> hecho -> fila publicada (dictamen 24 §2)", () => {
  const cases: Array<{
    name: string;
    headers: Record<string, string | string[]>;
    state: "active" | "not_observed";
    literal: string;
    methodNotes: string[];
    row: Record<string, unknown>;
  }> = [
    {
      name: "activa",
      headers: { "strict-transport-security": "max-age=600; includeSubDomains" },
      state: "active",
      literal: "Se identificó una política HSTS activa en la respuesta HTTPS examinada.",
      methodNotes: [],
      row: { state: "active", maxAgeSeconds: 600, includeSubDomains: true },
    },
    {
      name: "preload=1 activa: literal de activa y nota de preload",
      headers: { "strict-transport-security": "max-age=600; preload=1" },
      state: "active",
      literal: "Se identificó una política HSTS activa en la respuesta HTTPS examinada.",
      methodNotes: ["Se observó una directiva preload, pero esta comprobación no acredita la inclusión del dominio en una lista preload."],
      row: { state: "active", maxAgeSeconds: 600, includeSubDomains: false },
    },
    {
      name: "includeSubDomains=1 no conforme",
      headers: { "strict-transport-security": "max-age=600; includeSubDomains=1" },
      state: "not_observed",
      literal: "No se identificó una política HSTS activa en la respuesta HTTPS examinada porque la cabecera observada no cumplía la sintaxis aplicable.",
      methodNotes: [],
      row: { state: "not_observed", maxAgeSeconds: null, includeSubDomains: null },
    },
    {
      name: "espacios alrededor de = en max-age: no conforme (dictamen 25 §2)",
      headers: { "strict-transport-security": "max-age = 600; includeSubDomains" },
      state: "not_observed",
      literal: "No se identificó una política HSTS activa en la respuesta HTTPS examinada porque la cabecera observada no cumplía la sintaxis aplicable.",
      methodNotes: [],
      row: { state: "not_observed", maxAgeSeconds: null, includeSubDomains: null },
    },
    {
      name: "max-age=0 desactiva",
      headers: { "strict-transport-security": "max-age=0" },
      state: "not_observed",
      literal: "La respuesta HTTPS observada indicaba max-age=0, valor que desactiva la política HSTS para el host.",
      methodNotes: [],
      row: { state: "not_observed", maxAgeSeconds: null, includeSubDomains: null },
    },
    {
      name: "ausente",
      headers: {},
      state: "not_observed",
      literal: "No se identificó una cabecera HSTS en las respuestas HTTPS examinadas.",
      methodNotes: [],
      row: { state: "not_observed", maxAgeSeconds: null, includeSubDomains: null },
    },
    {
      name: "varias cabeceras: nota de método sobre la primera",
      headers: { "strict-transport-security": ["max-age=600", "max-age=0"] },
      state: "active",
      literal: "Se identificó una política HSTS activa en la respuesta HTTPS examinada.",
      methodNotes: ["Se observaron varias cabeceras HSTS. La evaluación se realizó sobre la primera, conforme al RFC 6797 §8.1."],
      row: { state: "active", maxAgeSeconds: 600, includeSubDomains: false },
    },
  ];

  for (const testCase of cases) {
    it(`${testCase.name}: la fila publicada y el literal coinciden con el evaluador`, () => {
      const evaluation = evaluatePublicAuditHstsDetailV2({ finalScheme: "https", headers: testCase.headers });
      const fact = buildTransportHstsPolicyFactV2({ policy: evaluation.policy, hostname: "example.org", evidenceRef: randomUUID(), observedAt: T });
      const { report } = aggregate([fact]);
      expect(evaluation.literal).toBe(testCase.literal);
      expect(evaluation.methodNotes).toEqual(testCase.methodNotes);
      expect(report.evidence).toContainEqual(expect.objectContaining({ type: "transport_hsts_policy", hostname: "example.org", ...testCase.row }));
    });
  }
});
