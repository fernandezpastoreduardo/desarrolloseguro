/**
 * Recorrido integrado de la nota V3 en el informe (T5b). Orden y evidencia por etapa:
 *   1. captura de red y de navegador → agregado (`assemblePublicAuditBaselineAggregateV2`) con la opción V3 en tres variantes;
 *   2. composición del informe: con la bandera apagada el informe es idéntico al de la opción ausente;
 *   3. persistencia simulada: el DTO se vuelve a parsear con el parser público (ida y vuelta);
 *   4. API: la nota vigente se resuelve de forma explícita; los informes sin `scoreV3` siguen siendo V2.
 *
 * Limitación conocida: la captura real de hoy nunca alcanza observación esencial completa, así que el recorrido solo
 * ejerce la nota no disponible. La nota numérica con observación completa se prueba en el módulo de publicación.
 */
import { describe, expect, it } from "vitest";
import {
  parsePublicAuditPublicReportV2,
  type PublicAuditPublishedReportV2,
} from "@desarrolloseguro/core/public-audit-published-report-v2";
import { resolvePublicAuditVigentScoreV2 } from "@desarrolloseguro/core/public-audit-vigent-score-v2";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import type { PublicAuditScoreV3PublicationOption } from "./public-audit-v2-score-v3-publication.js";

const T = "2026-12-15T10:00:05.000Z";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174500";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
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

/** Identificadores deterministas para que dos composiciones con la misma entrada sean comparables byte a byte. */
function deterministicIds() {
  let next = 0;
  return () => `123e4567-e89b-42d3-a456-${String(426614174600 + next++).padStart(12, "0")}`;
}

function compose(scoreV3?: PublicAuditScoreV3PublicationOption) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: capture(), reportId: REPORT_ID, startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z", createId: deterministicIds(),
    ...(scoreV3 === undefined ? {} : { scoreV3 }),
  });
}

describe("recorrido integrado de la nota V3 (T5b)", () => {
  it("etapa 1-2: with the flag off the report is identical to the report without the option", () => {
    const absent = compose();
    const off = compose({ enabled: false });
    expect(JSON.stringify(off.report)).toBe(JSON.stringify(absent.report));
    expect(absent.report).not.toHaveProperty("scoreV3");
    expect(absent.report.score.state).toBe("not_evaluable");
  });

  it("etapa 2: with the flag on, only scoreV3 is added; the V2 block and the run do not change", () => {
    const off = compose({ enabled: false });
    const on = compose({ enabled: true });
    const { scoreV3, ...rest } = on.report as PublicAuditPublishedReportV2 & { scoreV3?: unknown };
    expect(JSON.stringify(rest)).toBe(JSON.stringify(off.report));
    expect(scoreV3).toEqual({
      score: null,
      unavailableReason: "essential_observation_incomplete",
      appliedCap: null,
      coverage: 0,
      completeness: "partial",
      provisional: false,
      resolvedChecks: 0,
      totalChecks: 5,
      appliedCapFindingRef: null,
    });
    expect(JSON.stringify(on.run)).toBe(JSON.stringify(off.run));
  });

  it("etapa 2: the observation decides first; a buildable input does not replace essential_observation_incomplete", () => {
    const withSource = compose({
      enabled: true,
      source: {
        dimensions: { privacy: { status: "scored", score: 50 }, legal: { status: "scored", score: 100 }, performance: { status: "scored", score: 70 } },
        consentStage: "not_applicable",
        nonExemptCookiesBeforeChoice: false,
        activeFindings: [],
      },
    });
    expect(withSource.report).toHaveProperty("scoreV3.unavailableReason", "essential_observation_incomplete");
    expect(withSource.report).toHaveProperty("scoreV3.score", null);
  });

  it("etapa 3: the DTO round-trips through the public parser with and without scoreV3", () => {
    const off = parsePublicAuditPublicReportV2(JSON.parse(JSON.stringify(compose({ enabled: false }).report)));
    const on = parsePublicAuditPublicReportV2(JSON.parse(JSON.stringify(compose({ enabled: true }).report)));
    expect(off).not.toHaveProperty("scoreV3");
    expect(on.scoreV3).toMatchObject({ score: null, unavailableReason: "essential_observation_incomplete" });
  });

  it("etapa 4: the note in force is explicit; a report without scoreV3 (old or flag off) is V2", () => {
    const off = parsePublicAuditPublicReportV2(JSON.parse(JSON.stringify(compose({ enabled: false }).report)));
    const on = parsePublicAuditPublicReportV2(JSON.parse(JSON.stringify(compose({ enabled: true }).report)));
    expect(resolvePublicAuditVigentScoreV2(off)).toEqual({ source: "v2", value: null });
    expect(resolvePublicAuditVigentScoreV2(on)).toEqual({ source: "v2", value: null });
  });
});
