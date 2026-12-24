import { describe, expect, it } from "vitest";
import {
  evaluatePublicAuditHstsDetailV2,
  evaluatePublicAuditHstsPolicyV2,
  PUBLIC_AUDIT_HSTS_LITERALS_V2,
} from "./public-audit-hsts-policy-v2.js";

const HSTS = "strict-transport-security";
const L = PUBLIC_AUDIT_HSTS_LITERALS_V2;
const PRELOAD_NOTE = "Se observó una directiva preload, pero esta comprobación no acredita la inclusión del dominio en una lista preload.";

function https(value: string | string[]) {
  return evaluatePublicAuditHstsDetailV2({ finalScheme: "https", headers: { [HSTS]: value } });
}

function policy(value: string | string[]) {
  return evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: value } });
}

describe("evaluatePublicAuditHstsPolicyV2 (HSTS-1, dictamen 24 §2 y dictamen 25 §2)", () => {
  it("activa: cabecera válida por HTTPS con max-age > 0", () => {
    expect(policy("max-age=31536000; includeSubDomains")).toEqual({ state: "active", maxAgeSeconds: 31536000, includeSubDomains: true });
    expect(https("max-age=31536000; includeSubDomains")).toMatchObject({
      reason: "active", literal: L.active, preloadObserved: false, methodNotes: [],
    });
  });

  it("activa sin includeSubDomains con max-age corto", () => {
    expect(policy("max-age=1")).toEqual({ state: "active", maxAgeSeconds: 1, includeSubDomains: false });
  });

  it("preload sin valor: se ignora como valor, la política sigue activa y se publica la nota de preload", () => {
    expect(https("max-age=600; preload")).toMatchObject({
      policy: { state: "active", maxAgeSeconds: 600, includeSubDomains: false },
      reason: "active",
      literal: L.active,
      preloadObserved: true,
      methodNotes: [PRELOAD_NOTE],
    });
  });

  it("preload=1: política activa, literal de activa y nota de preload (sin literal combinado)", () => {
    expect(https("max-age=600; preload=1")).toEqual({
      policy: { state: "active", maxAgeSeconds: 600, includeSubDomains: false },
      reason: "active",
      observedHeaderCount: 1,
      methodNotes: [PRELOAD_NOTE],
      preloadObserved: true,
      literal: "Se identificó una política HSTS activa en la respuesta HTTPS examinada.",
    });
  });

  it("preload=1 con includeSubDomains: activa, con includeSubDomains y nota de preload", () => {
    expect(policy("max-age=600; includeSubDomains; preload=1")).toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: true });
    expect(https("max-age=600; includeSubDomains; preload=1")).toMatchObject({ literal: L.active, preloadObserved: true });
  });

  it("preload=1 con max-age=0: desactivada por max-age; la nota de preload se mantiene como observación", () => {
    expect(https("max-age=0; preload=1")).toMatchObject({
      reason: "max_age_zero", literal: L.max_age_zero, preloadObserved: true, methodNotes: [PRELOAD_NOTE],
    });
  });

  it("preload con valor sin max-age válido: cabecera no conforme, sin nota de preload", () => {
    expect(policy("preload=1")).toEqual({ state: "not_observed" });
    expect(https("preload=1")).toMatchObject({ reason: "invalid_header", literal: L.invalid_header, preloadObserved: false, methodNotes: [] });
  });

  it("includeSubDomains=1: cabecera completa no conforme, no activa", () => {
    expect(policy("max-age=600; includeSubDomains=1")).toEqual({ state: "not_observed" });
    expect(https("max-age=600; includeSubDomains=1")).toMatchObject({ reason: "invalid_header", literal: L.invalid_header });
  });

  it("includeSubDomains repetida: cabecera completa no conforme y no se elige ninguna repetición", () => {
    expect(policy("max-age=600; includeSubDomains; includeSubDomains")).toEqual({ state: "not_observed" });
    expect(https("max-age=600; includeSubDomains; includeSubDomains")).toMatchObject({ reason: "invalid_header" });
  });

  it("preload repetida (con o sin valor): cabecera completa no conforme", () => {
    expect(https("max-age=600; preload; preload")).toMatchObject({ reason: "invalid_header", literal: L.invalid_header, preloadObserved: false });
    expect(https("max-age=600; preload=1; preload")).toMatchObject({ reason: "invalid_header", preloadObserved: false });
  });

  it("max-age duplicado o inválido: cabecera no conforme", () => {
    for (const value of ["max-age=600; max-age=700", "max-age=abc", "max-age=-1", "max-age=1.5", "max-age=", "includeSubDomains"]) {
      expect(policy(value), value).toEqual({ state: "not_observed" });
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

  it("ausente por HTTPS: no observada con el literal de ausente (dictamen 25 §2)", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: {} })).toEqual({ state: "not_observed" });
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: "https", headers: {} }))
      .toMatchObject({ reason: "absent", literal: "No se identificó una cabecera HSTS en las respuestas HTTPS examinadas." });
  });

  it("solo HTTP: ignorada aunque la cabecera sea válida, con el literal de solo HTTP (dictamen 25 §2)", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "http", headers: { [HSTS]: "max-age=31536000" } }))
      .toEqual({ state: "not_observed" });
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: "http", headers: { [HSTS]: "max-age=31536000" } }))
      .toMatchObject({
        reason: "http_only",
        literal: "Se observó una cabecera HSTS únicamente en una respuesta HTTP. Las cabeceras HSTS recibidas por HTTP no establecen una política HSTS válida.",
      });
  });

  it("mayúsculas: nombre de cabecera, nombres de directiva y valores sin distinguir mayúsculas", () => {
    expect(policy("MAX-AGE=600; INCLUDESUBDOMAINS")).toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: true });
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { "Strict-Transport-Security": "max-age=600" } }))
      .toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: false });
    expect(https("max-age=600;  Preload=1 ")).toMatchObject({ preloadObserved: true, literal: L.active });
  });

  it("OWS alrededor de `;` y entre directivas es válido (dictamen 25 §2)", () => {
    expect(policy("  max-age=600 ;includeSubDomains ")).toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: true });
    expect(policy("max-age=600 ;\tincludeSubDomains ;\t preload")).toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: true });
    expect(https("max-age=600 ; preload ")).toMatchObject({ reason: "active", preloadObserved: true });
  });

  it("espacios alrededor de `=` en max-age: cabecera completa no conforme (dictamen 25 §2)", () => {
    for (const value of ["max-age = 31536000", "max-age= 31536000", "max-age =31536000", "max-age\t=\t31536000"]) {
      expect(policy(value), value).toEqual({ state: "not_observed" });
      expect(https(value), value).toMatchObject({ reason: "invalid_header", literal: L.invalid_header });
    }
    expect(policy("max-age = 31536000; includeSubDomains")).toEqual({ state: "not_observed" });
  });

  it("espacios alrededor de `=` en includeSubDomains y preload: cabecera completa no conforme (dictamen 25 §2)", () => {
    for (const value of [
      "max-age=600; includeSubDomains =",
      "max-age=600; includeSubDomains= ",
      "max-age=600; includeSubDomains = 1",
      "max-age=600; preload = 1",
      "max-age=600; preload= 1",
      "max-age=600; preload =1",
    ]) {
      expect(policy(value), value).toEqual({ state: "not_observed" });
      expect(https(value), value).toMatchObject({ reason: "invalid_header", preloadObserved: false });
    }
  });

  it("directiva desconocida con espacios alrededor de `=`: la cabecera completa no conforme", () => {
    expect(policy("max-age=600; experimental = 1")).toEqual({ state: "not_observed" });
  });

  it("ignora directivas desconocidas sin espacios (RFC 6797 §6.1)", () => {
    expect(policy("max-age=600; experimental=1")).toMatchObject({ state: "active", maxAgeSeconds: 600 });
  });

  it("varias cabeceras: se evalúa solo la primera y la nota de método se publica", () => {
    expect(policy(["max-age=600", "max-age=0"])).toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: false });
    expect(policy(["max-age=0", "max-age=600"])).toEqual({ state: "not_observed" });
    expect(policy(["max-age=abc", "max-age=600"])).toEqual({ state: "not_observed" });
    expect(https(["max-age=600", "max-age=600"])).toEqual({
      policy: { state: "active", maxAgeSeconds: 600, includeSubDomains: false },
      reason: "active",
      observedHeaderCount: 2,
      methodNotes: ["Se observaron varias cabeceras HSTS. La evaluación se realizó sobre la primera, conforme al RFC 6797 §8.1."],
      preloadObserved: false,
      literal: L.active,
    });
    expect(https("max-age=600")).toMatchObject({ observedHeaderCount: 1, methodNotes: [] });
  });

  it("varias cabeceras con la primera no conforme: no observada, literal de no conforme y nota de método", () => {
    expect(https(["max-age=600; preload=1; preload", "max-age=600"])).toMatchObject({
      reason: "invalid_header",
      literal: L.invalid_header,
      methodNotes: [L.multiple_headers],
    });
  });

  it("varias cabeceras con preload en la primera: ambas notas, en orden", () => {
    expect(https(["max-age=600; preload", "max-age=600"])).toMatchObject({
      reason: "active",
      methodNotes: [L.multiple_headers, PRELOAD_NOTE],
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

  it("publica los literales aprobados (dictamen 24 §2 y dictamen 25 §2)", () => {
    expect(PUBLIC_AUDIT_HSTS_LITERALS_V2).toEqual({
      active: "Se identificó una política HSTS activa en la respuesta HTTPS examinada.",
      absent: "No se identificó una cabecera HSTS en las respuestas HTTPS examinadas.",
      http_only: "Se observó una cabecera HSTS únicamente en una respuesta HTTP. Las cabeceras HSTS recibidas por HTTP no establecen una política HSTS válida.",
      invalid_header: "No se identificó una política HSTS activa en la respuesta HTTPS examinada porque la cabecera observada no cumplía la sintaxis aplicable.",
      not_evaluated: "No se ha podido determinar la existencia de una política HSTS activa.",
      max_age_zero: "La respuesta HTTPS observada indicaba max-age=0, valor que desactiva la política HSTS para el host.",
      multiple_headers: "Se observaron varias cabeceras HSTS. La evaluación se realizó sobre la primera, conforme al RFC 6797 §8.1.",
      preload_directive: PRELOAD_NOTE,
    });
  });
});
