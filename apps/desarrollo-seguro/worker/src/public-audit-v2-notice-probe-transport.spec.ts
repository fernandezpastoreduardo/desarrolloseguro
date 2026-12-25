import { describe, expect, it } from "vitest";
import { consentStageCaptureIssues } from "./public-audit-v2-consent-stage-transport.js";

const base = {
  snapshot: { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [{ tag: "div" }] }] },
  controlNodes: [],
};
const probe = {
  status: "read", observedMs: 6000, firstVisibleMs: 1000, withoutScrolling: true, options: ["accept"], unclassifiedOverlay: false,
  cookieFirstSeen: [{ name: "_ga", domain: ".example.com", atMs: 20 }],
};

describe("noticeProbe en la captura de la etapa de consentimiento", () => {
  it("ausente: la captura es la de siempre", () => {
    expect(consentStageCaptureIssues(base)).toEqual([]);
  });

  it("acepta una sonda de forma exacta", () => {
    expect(consentStageCaptureIssues({ ...base, noticeProbe: probe })).toEqual([]);
    expect(consentStageCaptureIssues({ ...base, noticeProbe: { ...probe, firstVisibleMs: null, withoutScrolling: null, options: [] } })).toEqual([]);
  });

  it.each([
    ["clave extra", { ...probe, text: "Aceptar" }],
    ["opción fuera de la lista", { ...probe, options: ["buy"] }],
    ["opciones sin aviso", { ...probe, firstVisibleMs: null }],
    ["instante negativo", { ...probe, observedMs: -1 }],
    ["instante enorme", { ...probe, observedMs: 99_999_999 }],
    ["cookie con clave extra", { ...probe, cookieFirstSeen: [{ name: "a", domain: "b", atMs: 1, value: "x" }] }],
    ["sin unclassifiedOverlay", Object.fromEntries(Object.entries(probe).filter(([key]) => key !== "unclassifiedOverlay"))],
    ["estado desconocido", { ...probe, status: "maybe" }],
  ])("rechaza %s", (_name, noticeProbe) => {
    expect(consentStageCaptureIssues({ ...base, noticeProbe })).not.toEqual([]);
  });

  it("un tope superado es un incumplimiento y no un recorte", () => {
    const many = Array.from({ length: 401 }, (_, index) => ({ name: `c${index}`, domain: "d", atMs: 1 }));
    expect(consentStageCaptureIssues({ ...base, noticeProbe: { ...probe, cookieFirstSeen: many } })).toContain("consent_stage_capture_limit_exceeded");
  });
});
