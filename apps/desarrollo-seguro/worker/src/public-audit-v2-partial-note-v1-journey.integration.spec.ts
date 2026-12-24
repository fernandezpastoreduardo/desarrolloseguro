/**
 * Recorrido integrado de `partialNoteV1` (decisión del desarrollador 2026-12-24), mismo montaje que el recorrido de la
 * nota V3:
 *   1. agregado de la línea base con la opción V3 y la nota parcial apagada o encendida;
 *   2. con la bandera apagada el informe es idéntico al de la opción ausente;
 *   3. con la bandera encendida solo se añade `partialNoteV1`; la nota V3 y la V2 no cambian;
 *   4. el DTO se vuelve a parsear con el parser público y conserva `partialNoteV1`; un bloque alterado se rechaza.
 *
 * Limitación conocida: la captura de hoy no alcanza observación esencial completa, así que el recorrido solo ejerce la
 * nota parcial sin cifra. La cifra con dimensiones medidas se prueba en el resolvedor (`public-audit-v2-partial-note-v1.spec.ts`).
 */
import { describe, expect, it } from "vitest";
import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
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

describe("recorrido integrado de partialNoteV1", () => {
  it("etapa 1-2: with the partial-note flag off the report equals the report without the option", () => {
    const absent = compose({ enabled: true, publishDimensions: false });
    const off = compose({ enabled: true, publishDimensions: false, partialNoteV1: false });
    expect(JSON.stringify(off.report)).toBe(JSON.stringify(absent.report));
    expect(off.report).not.toHaveProperty("partialNoteV1");
  });

  it("etapa 3: with the flag on only partialNoteV1 is added; scoreV3 and the run do not change", () => {
    const off = compose({ enabled: true, publishDimensions: false });
    const on = compose({ enabled: true, publishDimensions: false, partialNoteV1: true });
    const { partialNoteV1, ...rest } = on.report as typeof on.report & { partialNoteV1?: unknown };
    expect(JSON.stringify(rest)).toBe(JSON.stringify(off.report));
    expect(partialNoteV1).toEqual({
      kind: "sin_cifra",
      pesoEvaluado: 0,
      pesoPerfil: 100,
      provisional: true,
      completitud: "parcial",
      excluidaDeRankings: true,
      excluidaDeComparativas: true,
      notaGlobalOrdinaria: false,
    });
    expect(JSON.stringify(on.run)).toBe(JSON.stringify(off.run));
  });

  it("etapa 4: the DTO round-trips through the public parser and rejects a tampered block", () => {
    const on = compose({ enabled: true, publishDimensions: false, partialNoteV1: true });
    const parsed = parsePublicAuditPublicReportV2(JSON.parse(JSON.stringify(on.report)));
    expect(parsed.partialNoteV1).toMatchObject({ kind: "sin_cifra", provisional: true, notaGlobalOrdinaria: false });

    const tampered = JSON.parse(JSON.stringify(on.report));
    tampered.partialNoteV1.provisional = false;
    expect(() => parsePublicAuditPublicReportV2(tampered)).toThrow();
  });
});
