import { describe, expect, it } from "vitest";
import {
  evaluatePublicAuditHstsDetailV2,
  evaluatePublicAuditHstsPolicyV2,
  PUBLIC_AUDIT_HSTS_LITERALS_V2,
} from "./public-audit-hsts-policy-v2.js";

const HSTS = "strict-transport-security";

describe("evaluatePublicAuditHstsPolicyV2 (HSTS-1)", () => {
  it("is active for a valid header received over https with max-age > 0", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=31536000; includeSubDomains; preload" } }))
      .toEqual({ state: "active", maxAgeSeconds: 31536000, includeSubDomains: true });
  });

  it("is active with a short positive max-age and without includeSubDomains", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=1" } }))
      .toEqual({ state: "active", maxAgeSeconds: 1, includeSubDomains: false });
  });

  it("matches header names, directive names and includeSubDomains case-insensitively", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { "Strict-Transport-Security": "MAX-AGE=600; INCLUDESUBDOMAINS" } }))
      .toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: true });
  });

  it("ignores unknown directives (RFC 6797 section 6.1)", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=600; experimental=1" } }))
      .toMatchObject({ state: "active", maxAgeSeconds: 600 });
  });

  it("is not observed when max-age is zero, which removes the policy", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=0; includeSubDomains" } }))
      .toEqual({ state: "not_observed" });
  });

  it("is not observed when no header is present over https", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: {} })).toEqual({ state: "not_observed" });
  });

  it("is not observed for an invalid header: missing, duplicated or non-numeric max-age", () => {
    for (const value of ["includeSubDomains", "max-age=600; max-age=700", "max-age=abc", "max-age=-1", "max-age=1.5"]) {
      expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: value } }), value)
        .toEqual({ state: "not_observed" });
    }
  });

  it("is not observed when includeSubDomains carries a value or appears twice", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=600; includeSubDomains=1" } }))
      .toEqual({ state: "not_observed" });
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=600; includeSubDomains; includeSubDomains" } }))
      .toEqual({ state: "not_observed" });
  });

  it("evaluates only the first Strict-Transport-Security header received (RFC 6797 section 8.1)", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: ["max-age=600", "max-age=0"] } }))
      .toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: false });
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: ["max-age=0", "max-age=600"] } }))
      .toEqual({ state: "not_observed" });
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: ["max-age=abc", "max-age=600"] } }))
      .toEqual({ state: "not_observed" });
  });

  it("keeps every observed header count and adds the method note only when several were received", () => {
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: "https", headers: { [HSTS]: ["max-age=600", "max-age=600"] } }))
      .toEqual({
        policy: { state: "active", maxAgeSeconds: 600, includeSubDomains: false },
        reason: "active",
        observedHeaderCount: 2,
        methodNote: "Cuando se observaron varias cabeceras HSTS, se evaluó la primera conforme al RFC 6797 §8.1.",
      });
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: "https", headers: { [HSTS]: "max-age=600" } }))
      .toMatchObject({ observedHeaderCount: 1, methodNote: null });
  });

  it("ignores a preload directive without value and keeps the valid max-age active", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=600; preload" } }))
      .toEqual({ state: "active", maxAgeSeconds: 600, includeSubDomains: false });
  });

  it("treats preload with a value as a non-conforming header, conservatively, until the lawyer decides", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: "max-age=600; preload=1" } }))
      .toEqual({ state: "not_observed" });
  });

  it("reports the internal reason of each state that is not active", () => {
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: "http", headers: { [HSTS]: "max-age=31536000" } }))
      .toMatchObject({ reason: "http_only" });
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: "https", headers: { [HSTS]: "max-age=600; max-age=700" } }))
      .toMatchObject({ reason: "invalid_header" });
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: "https", headers: { [HSTS]: "max-age=0" } }))
      .toMatchObject({ reason: "max_age_zero" });
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: "https", headers: {} }))
      .toMatchObject({ reason: "absent" });
    expect(evaluatePublicAuditHstsDetailV2({ finalScheme: undefined, headers: {} }))
      .toMatchObject({ reason: "not_evaluated" });
  });

  it("is not observed when the header was received over http, even if valid", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "http", headers: { [HSTS]: "max-age=31536000" } }))
      .toEqual({ state: "not_observed" });
  });

  it("is not evaluated without a final scheme or without readable headers", () => {
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: undefined, headers: { [HSTS]: "max-age=600" } }))
      .toEqual({ state: "not_evaluated" });
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: null })).toEqual({ state: "not_evaluated" });
    expect(evaluatePublicAuditHstsPolicyV2({ finalScheme: "https", headers: { [HSTS]: 600 } })).toEqual({ state: "not_evaluated" });
  });

  it("publishes the approved literals of dictamen 22 section 1.3, and the max-age=0 and method-note literals of dictamen 23", () => {
    expect(PUBLIC_AUDIT_HSTS_LITERALS_V2).toEqual({
      active: "Durante el análisis se identificó una política HSTS activa. Los navegadores compatibles que ya conocen esta política utilizarán HTTPS para las conexiones comprendidas en su ámbito de aplicación.",
      not_observed: "No se identificó una cabecera HSTS activa en las respuestas HTTPS examinadas.",
      not_evaluated: "No se ha podido determinar la existencia de una política HSTS activa.",
      max_age_zero: "La respuesta HTTPS observada indicaba `max-age=0`, valor que desactiva la política HSTS para ese host.",
      multiple_headers: "Cuando se observaron varias cabeceras HSTS, se evaluó la primera conforme al RFC 6797 §8.1.",
    });
  });
});
