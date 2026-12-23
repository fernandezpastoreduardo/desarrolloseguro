import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_CAP_V1,
  PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1,
  buildPublicAuditProvisionalHttpNoteTextV1,
  evaluatePublicAuditProvisionalHttpNoteForReportV1,
  evaluatePublicAuditProvisionalHttpNoteV1,
  type ProvisionalHttpNoteInput,
} from "./public-audit-provisional-http-note-v1.js";

const accredited = { findingCode: "https_redirect_missing", status: "accredited", severity: "grave" };

const base: ProvisionalHttpNoteInput = {
  essentialObservationStatus: "incomplete",
  findings: [accredited],
  httpHomepageStatusCodes: [200],
};

describe("evaluatePublicAuditProvisionalHttpNoteV1 (T1, dictamen 23 A)", () => {
  it("aplica con observación incompleta, hallazgo acreditado grave y respuesta HTTP 2xx", () => {
    expect(evaluatePublicAuditProvisionalHttpNoteV1(base)).toBe(true);
  });

  it("aplica igual con observación fallida", () => {
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, essentialObservationStatus: "failed" })).toBe(true);
  });

  it("no aplica con observación completa", () => {
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, essentialObservationStatus: "complete" })).toBe(false);
  });

  it("no aplica con un candidato, no con un hallazgo de gravedad moderada", () => {
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, findings: [{ ...accredited, status: "candidate" }] })).toBe(false);
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, findings: [{ ...accredited, severity: "moderate" }] })).toBe(false);
  });

  it("no aplica con un código parecido o de otra causa", () => {
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, findings: [{ ...accredited, findingCode: "https_redirect_missing_x" }] })).toBe(false);
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, findings: [{ ...accredited, findingCode: "tls_certificate_expired" }] })).toBe(false);
  });

  it("no aplica sin respuesta HTTP reproducible o con respuesta no 2xx", () => {
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, httpHomepageStatusCodes: [] })).toBe(false);
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, httpHomepageStatusCodes: [301] })).toBe(false);
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, httpHomepageStatusCodes: [404] })).toBe(false);
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, httpHomepageStatusCodes: [500] })).toBe(false);
  });

  it("con varias filas, basta un 200; un valor no entero no cuenta", () => {
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, httpHomepageStatusCodes: [404, 200] })).toBe(true);
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, httpHomepageStatusCodes: [200.5] })).toBe(false);
  });

  it("204 y 205 no prueban contenido; 201, 202, 203 y 206 tampoco (ante la duda, no se activa)", () => {
    for (const statusCode of [204, 205, 201, 202, 203, 206]) {
      expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, httpHomepageStatusCodes: [statusCode] }), String(statusCode)).toBe(false);
    }
    expect(evaluatePublicAuditProvisionalHttpNoteV1({ ...base, httpHomepageStatusCodes: [204, 205, 203] })).toBe(false);
  });
});

describe("evaluatePublicAuditProvisionalHttpNoteForReportV1", () => {
  const report = {
    coverage: { essentialObservationStatus: "incomplete" as const },
    findings: [{ findingCode: "https_redirect_missing", status: "accredited", severity: "grave" }],
    evidence: [
      { type: "network", statusCode: 200 },
      { type: "transport_http_homepage", statusCode: 200 },
    ],
  };

  it("lee solo las filas transport_http_homepage y aplica con 200", () => {
    expect(evaluatePublicAuditProvisionalHttpNoteForReportV1(report)).toBe(true);
  });

  it("un 200 de otra fila no cuenta, y un 204 de transporte no activa", () => {
    expect(evaluatePublicAuditProvisionalHttpNoteForReportV1({
      ...report, evidence: [{ type: "network", statusCode: 200 }, { type: "transport_http_homepage", statusCode: 204 }],
    })).toBe(false);
  });

  it("con observación completa no aplica", () => {
    expect(evaluatePublicAuditProvisionalHttpNoteForReportV1({ ...report, coverage: { essentialObservationStatus: "complete" } })).toBe(false);
  });
});

describe("buildPublicAuditProvisionalHttpNoteTextV1", () => {
  it("devuelve el literal aprobado exacto cuando aplica y null cuando no", () => {
    expect(buildPublicAuditProvisionalHttpNoteTextV1(true)).toBe(
      "Nota provisional. La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro. La observación del sitio quedó incompleta y la nota podría cambiar si se completa el análisis.",
    );
    expect(buildPublicAuditProvisionalHttpNoteTextV1(false)).toBeNull();
  });

  it("el tope del literal coincide con la constante del tope", () => {
    expect(PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_LITERAL_V1).toContain(`máximo de ${PUBLIC_AUDIT_PROVISIONAL_HTTP_NOTE_CAP_V1} sobre 100`);
  });
});
