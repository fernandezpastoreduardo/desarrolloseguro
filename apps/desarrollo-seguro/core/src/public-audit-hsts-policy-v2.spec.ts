import { describe, expect, it } from "vitest";
import {
  evaluatePublicAuditHstsDetailV2,
  evaluatePublicAuditHstsPolicyV2,
  PUBLIC_AUDIT_HSTS_LITERALS_V2,
} from "./public-audit-hsts-policy-v2.js";

const HSTS = "strict-transport-security";
const L = PUBLIC_AUDIT_HSTS_LITERALS_V2;

function https(value: string | string[]) {
  return evaluatePublicAuditHstsDetailV2({ finalScheme: "https", headers: { [HSTS]: value } });
}

describe("evaluatePublicAuditHstsPolicyV2 (HSTS-1, dictamen 24 §2)", () => {
  it("activa: valid header over https with max-age > 0", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=31536000; includeSubDomains" } }))
      .toEqual({ state: "active", maxAgeSeconds: 31536000, includeSubDomains: true });
    expect(https("max-age=31536000; includeSubDomains")).toMatchObject({ reason: "active", literal: L.active, preloadUnrecognized: false });
  });

  it("activa sin includeSubDomains con max-age corto", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=1" } }))
      .toEqual({ state: "active", maxAgeSeconds: 1, includeSubDomains: false });
  });

  it("preload sin valor: se ignora y la política sigue activa con el literal de activa", () => {
    expect(https("max-age=600; preload")).toMatchObject({
      policy: { state: "active", maxAgeSeconds: 600, includeSubDomains: false },
      literal: L.active,
      preloadUnrecognized: false,
    });
  });

  it("preload=1: política activa, directiva registrada como formato no reconocido y literal específico", () => {
    expect(https("max-age=600; preload=1")).toEqual({
      policy: { state: "active", maxAgeSeconds: 600, includeSubDomains: false },
      reason: "active",
      observedHeaderCount: 1,
      methodNote: null,
      preloadUnrecognized: true,
      literal: "Se observó una política HSTS activa. La cabecera incluía una directiva preload con un formato no reconocido; este análisis no acredita la inclusión del dominio en una lista preload.",
    });
  });

  it("preload=1 con includeSubDomains: activa, con includeSubDomains y el literal de preload", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=600; includeSubDomains; preload=1" } }))
      .toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: true });
    expect(https("max-age=600; includeSubDomains; preload=1")).toMatchObject({ literal: L.active_preload_unrecognized, preloadUnrecognized: true });
  });

  it("preload=1 con max-age=0: desactivada por max-age, sin nota de preload", () => {
    expect(https("max-age=0; preload=1")).toMatchObject({ reason: "max_age_zero", literal: L.max_age_zero, preloadUnrecognized: false });
  });

  it("includeSubDomains=1: cabecera completa no conforme, no activa", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=600; includeSubDomains=1" } }))
      .toEqual({ state: "not_observed" });
    expect(https("max-age=600; includeSubDomains=1")).toMatchObject({ reason: "invalid_header", literal: L.invalid_header });
  });

  it("includeSubDomains repetida: cabecera completa no conforme y no se elige ninguna repetición", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=600; includeSubDomains; includeSubDomains" } }))
      .toEqual({ state: "not_observed" });
    expect(https("max-age=600; includeSubDomains; includeSubDomains")).toMatchObject({ reason: "invalid_header" });
  });

  it("preload repetida (con o sin valor): cabecera completa no conforme", () => {
    expect(https("max-age=600; preload; preload")).toMatchObject({ reason: "invalid_header", literal: L.invalid_header });
    expect(https("max-age=600; preload=1; preload")).toMatchObject({ reason: "invalid_header", preloadUnrecognized: false });
  });

  it("max-age duplicado o inválido: cabecera no conforme", () => {
    for (const value of ["max-age=600; max-age=700", "max-age=abc", "max-age=-1", "max-age=1.5", "max-age=", "includeSubDomains"]) {
      expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: value } }), value)
        .toEqual({ state: "not_observed" });
      expect(https(value), value).toMatchObject({ reason: "invalid_header", literal: L.invalid_header });
    }
  });

  it("max-age=0: no observada con el literal específico", () => {
    expect(https("max-age=0; includeSubDomains")).toMatchObject({
      policy: { state: "not_observed" },
      reason: "max_age_zero",
      literal: "La respuesta HTTPS observada indicaba max-age=0, valor que desactiva la política HSTS para el host.",
    });
  });

  it("ausente por HTTPS: no observada con el literal de no observada", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: {} })).toEqual({ state: "not_observed" });
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: "https", headers: {} }))
      .toMatchObject({ reason: "absent", literal: L.not_observed });
  });

  it("solo HTTP: ignorada aunque la cabecera sea válida", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "http", headers: { [HSTS]: "max-age=31536000" } }))
      .toEqual({ state: "not_observed" });
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: "http", headers: { [HSTS]: "max-age=31536000" } }))
      .toMatchObject({ reason: "http_only", literal: L.not_observed });
  });

  it("mayúsculas y espacios: nombre de cabecera, nombres de directiva y valores se tratan sin distinguir mayúsculas", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { "Strict-Transport-Security": "MAX-AGE=600; INCLUDESUBDOMAINS" } }))
      .toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: true });
    expect(https("max-age=600;  Preload=1 ")).toMatchObject({ preloadUnrecognized: true, literal: L.active_preload_unrecognized });
    expect(https("  max-age=600 ;includeSubDomains ")).toMatchObject({ reason: "active" });
  });

  it("ignora directivas desconocidas (RFC 6797 §6.1)", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=600; experimental=1" } }))
      .toMatchObject({ state: "active", maxAgeSeconds: 600 });
  });

  it("varias cabeceras: se evalúa solo la primera y la nota de método se publica", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: ["max-age=600", "max-age=0"] } }))
      .toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: false });
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: ["max-age=0", "max-age=600"] } }))
      .toEqual({ state: "not_observed" });
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: ["max-age=abc", "max-age=600"] } }))
      .toEqual({ state: "not_observed" });
    expect(https(["max-age=600", "max-age=600"])).toEqual({
      policy: { state: "active", maxAgeSeconds: 600, includeSubDomains: false },
      reason: "active",
      observedHeaderCount: 2,
      methodNote: "Se observaron varias cabeceras HSTS. La evaluación se realizó sobre la primera, conforme al RFC 6797 §8.1.",
      preloadUnrecognized: false,
      literal: L.active,
    });
    expect(https("max-age=600")).toMatchObject({ observedHeaderCount: 1, methodNote: null });
  });

  it("varias cabeceras con la primera no conforme: no observada, literal de no conforme y nota de método", () => {
    expect(https(["max-age=600; preload=1; preload", "max-age=600"])).toMatchObject({
      reason: "invalid_header",
      literal: L.invalid_header,
      methodNote: L.multiple_headers,
    });
  });

  it("sin esquema final o sin cabeceras legibles: no evaluada", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: undefined, headers: { [HSTS]: "max-age=600" } }))
      .toEqual({ state: "not_evaluated" });
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: null })).toEqual({ state: "not_evaluated" });
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: 600 } })).toEqual({ state: "not_evaluated" });
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: undefined, headers: {} }))
      .toMatchObject({ reason: "not_evaluated", literal: L.not_evaluated });
  });

  it("publica los literales aprobados (dictamen 24 §2; ausencia y no evaluada según dictamen 22 §1.3)", () => {
    expect(PUBLIC_AUDIT_HSTS_LITERALS_V2).toEqual({
      active: "Se identificó una política HSTS activa en la respuesta HTTPS examinada.",
      active_preload_unrecognized: "Se observó una política HSTS activa. La cabecera incluía una directiva preload con un formato no reconocido; este análisis no acredita la inclusión del dominio en una lista preload.",
      not_observed: "No se identificó una cabecera HSTS activa en las respuestas HTTPS examinadas.",
      invalid_header: "No se identificó una política HSTS activa en la respuesta HTTPS examinada porque la cabecera observada no cumplía la sintaxis aplicable.",
      not_evaluated: "No se ha podido determinar la existencia de una política HSTS activa.",
      max_age_zero: "La respuesta HTTPS observada indicaba max-age=0, valor que desactiva la política HSTS para el host.",
      multiple_headers: "Se observaron varias cabeceras HSTS. La evaluación se realizó sobre la primera, conforme al RFC 6797 §8.1.",
    });
  });
});
