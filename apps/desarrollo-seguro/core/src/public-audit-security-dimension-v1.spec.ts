import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PROVISIONAL_UNAVAILABLE_TEXT_V1,
  PUBLIC_AUDIT_SECURITY_DIMENSION_FLAG_DEFAULT_V1,
  PUBLIC_AUDIT_SECURITY_DIMENSION_VERSION_V1,
  SECURITY_DIMENSION_FIXED_WEIGHT_V1,
  SECURITY_PENALTY_V1,
  TLS_CAP_TEXT_V1,
  TLS_CERTIFICATE_CAP_VALUE_V1,
  combinePublicAuditGlobalScoreWithCreditV1,
  evaluatePublicAuditSecurityDimensionV1,
  resolveSecurityDimensionFlagV1,
  type CookieFactV1,
  type HeaderPresenceV1,
  type SecurityDimensionFactsV1,
  type TlsCapFactsV1,
} from "./public-audit-security-dimension-v1.js";
import {
  assessPublicAuditScoreV3,
  type ScoreInput,
} from "./public-audit-rubric-v3-score.js";

// ---------------------------------------------------------------------------
// Hechos base: un sitio limpio (los seis controles medidos sin hallazgo).
// ---------------------------------------------------------------------------

const CAP_OK: TlsCapFactsV1 = {
  reproducedOnExaminedHost: true,
  evidenceComplete: true,
  failingHostUsedByFlow: true,
  httpsNotAuthenticable: true,
  equivalentRouteCorrect: false,
  secondaryPathOnly: false,
  auxiliaryValidationOnly: false,
  navigationCertificateValid: false,
  hostFailsReproducibly: true,
  exposureCircumstance: "navigation_ends_http",
};

const SESSION_COOKIE: CookieFactV1 = {
  domain: "ejemplo.test",
  purpose: "session",
  setOverHttps: true,
  secure: true,
  httpOnly: true,
  sameSite: "Lax",
};

const PRESENT_HEADERS = {
  csp: "present",
  nosniff: "present",
  referrerPolicy: "present",
  xFrameOptions: "present",
  frameAncestors: "absent",
} as const satisfies Record<string, HeaderPresenceV1>;

function clean(): SecurityDimensionFactsV1 {
  return {
    certificate: { kind: "measured", fact: { kind: "valid" } },
    protocols: { kind: "measured", fact: { tls10Accepted: false, tls11Accepted: false } },
    redirect: { kind: "measured", fact: "redirect_to_https" },
    hsts: {
      kind: "measured",
      fact: { httpsEvaluable: true, header: "conforming" },
    },
    headers: { kind: "measured", fact: { ...PRESENT_HEADERS, frameAncestors: "absent" } },
    cookies: { kind: "measured", fact: [SESSION_COOKIE] },
  };
}

function facts(patch: Partial<SecurityDimensionFactsV1>): SecurityDimensionFactsV1 {
  return { ...clean(), ...patch };
}

function expiredCertificate(cap: Partial<TlsCapFactsV1> = {}) {
  return {
    kind: "measured" as const,
    fact: { kind: "failure" as const, category: "expired" as const, certainty: "confirmed" as const, cap: { ...CAP_OK, ...cap } },
  };
}

function controlStatus(result: ReturnType<typeof evaluatePublicAuditSecurityDimensionV1>, id: string) {
  const control = result.controls.find((row) => row.control === id);
  if (!control) throw new Error(`control ${id} missing`);
  return control;
}

// ---------------------------------------------------------------------------
// Literales, versión, constantes y bandera
// ---------------------------------------------------------------------------

describe("constantes y bandera", () => {
  it("usa los pesos y penalizaciones aprobados (sección 4.1 y anexo A)", () => {
    expect(SECURITY_DIMENSION_FIXED_WEIGHT_V1).toBe(20);
    expect(SECURITY_PENALTY_V1).toMatchObject({
      c1CertificateInvalid: 40,
      c2ObsoleteProtocol: 8,
      c3NoHttpsRedirect: 40,
      c4HstsAbsentOrInvalid: 5,
      c5CspAbsent: 5,
      c5NosniffAbsent: 3,
      c5FrameProtectionAbsent: 3,
      c5ReferrerPolicyAbsent: 3,
      c5Cap: 20,
      c6SecureAbsent: 5,
      c6HttpOnlyAbsent: 3,
      c6SameSiteAbsent: 3,
      c6Cap: 15,
    });
    expect(TLS_CERTIFICATE_CAP_VALUE_V1).toBe(50);
  });

  it("registra la versión del módulo y deja la bandera apagada por defecto", () => {
    expect(PUBLIC_AUDIT_SECURITY_DIMENSION_VERSION_V1).toBe("public-audit-security-dimension-v1");
    expect(PUBLIC_AUDIT_SECURITY_DIMENSION_FLAG_DEFAULT_V1).toBe(false);
    expect(resolveSecurityDimensionFlagV1(undefined)).toBe(false);
    expect(resolveSecurityDimensionFlagV1("false")).toBe(false);
    expect(resolveSecurityDimensionFlagV1("0")).toBe(false);
    expect(resolveSecurityDimensionFlagV1("true")).toBe(true);
    expect(resolveSecurityDimensionFlagV1("1")).toBe(true);
    expect(() => resolveSecurityDimensionFlagV1("sí")).toThrow();
  });

  it("con la bandera apagada no evalúa nada", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(clean(), false);
    expect(result.evaluation).toBe("disabled");
    expect(result.score).toBeNull();
    expect(result.publishedScore).toBeNull();
    expect(result.controls).toEqual([]);
    expect(result.applicable).toBe(0);
    expect(result.measured).toBe(0);
  });

  it("el texto aprobado de nota provisional no disponible es exacto", () => {
    expect(PROVISIONAL_UNAVAILABLE_TEXT_V1).toBe("Nota provisional no disponible.");
  });
});

// ---------------------------------------------------------------------------
// Tabla por control y estado
// ---------------------------------------------------------------------------

describe("C1 certificado TLS", () => {
  it.each([
    ["válido", { certificate: { kind: "measured", fact: { kind: "valid" } } }, "measured_no_finding", 0],
    ["caducado confirmado", { certificate: expiredCertificate() }, "accredited", 40],
    ["no verificable confirmado", {
      certificate: { kind: "measured", fact: { kind: "failure", category: "not_verifiable", certainty: "confirmed", cap: CAP_OK } },
    }, "accredited", 40],
    ["nombre no coincidente confirmado", {
      certificate: { kind: "measured", fact: { kind: "failure", category: "hostname_mismatch", certainty: "confirmed", cap: CAP_OK } },
    }, "accredited", 40],
    ["autofirmado confirmado", {
      certificate: { kind: "measured", fact: { kind: "failure", category: "self_signed", certainty: "confirmed", cap: CAP_OK } },
    }, "accredited", 40],
    ["fallo candidato", {
      certificate: { kind: "measured", fact: { kind: "failure", category: "expired", certainty: "candidate", cap: CAP_OK } },
    }, "candidate", 0],
    ["no concluyente", { certificate: { kind: "not_measured", reason: "inconclusive" } }, "not_measured", 0],
  ] as const)("certificado %s → %s con penalización %i", (_name, patch, status, penalty) => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(facts(patch), true), "C1");
    expect(control.status).toBe(status);
    expect(control.penalty).toBe(penalty);
  });
});

describe("C2 protocolos TLS obsoletos", () => {
  it.each([
    [false, false, "measured_no_finding", 0],
    [true, false, "accredited", 8],
    [false, true, "accredited", 8],
    [true, true, "accredited", 8],
  ] as const)("TLS1.0=%s TLS1.1=%s → %s (%i)", (tls10Accepted, tls11Accepted, status, penalty) => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
      facts({ protocols: { kind: "measured", fact: { tls10Accepted, tls11Accepted } } }), true), "C2");
    expect(control.status).toBe(status);
    expect(control.penalty).toBe(penalty);
  });

  it("sin medir no penaliza y sale del recuento medido", () => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
      facts({ protocols: { kind: "not_measured", reason: "budget_or_failure" } }), true), "C2");
    expect(control.status).toBe("not_measured");
    expect(control.penalty).toBe(0);
  });
});

describe("C3 redirección HTTP→HTTPS", () => {
  it.each([
    ["redirección a HTTPS", "redirect_to_https", "measured_no_finding", 0],
    ["redirección a otro dominio que termina en HTTPS", "redirect_to_other_domain_ending_https", "measured_no_finding", 0],
    ["respuesta 2xx por HTTP sin redirección", "http_2xx_without_redirect", "accredited", 40],
    ["navegación que termina en HTTP", "navigation_ends_http", "accredited", 40],
    ["HTTPS que pasa a HTTP", "https_to_http", "accredited", 40],
  ] as const)("%s → %s (%i)", (_name, outcome, status, penalty) => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
      facts({ redirect: { kind: "measured", fact: outcome } }), true), "C3");
    expect(control.status).toBe(status);
    expect(control.penalty).toBe(penalty);
  });
});

describe("C4 HSTS", () => {
  const hsts = (fact: { httpsEvaluable: boolean; header: "absent" | "only_in_http" | "max_age_zero" | "non_conforming" | "conforming" }) =>
    facts({ hsts: { kind: "measured", fact } });

  it.each([
    ["ausente", "absent"],
    ["solo en HTTP", "only_in_http"],
    ["max-age=0", "max_age_zero"],
    ["no conforme", "non_conforming"],
  ] as const)("%s con HTTPS evaluable → acreditado, 5 puntos", (_name, header) => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
      hsts({ httpsEvaluable: true, header }), true), "C4");
    expect(control.status).toBe("accredited");
    expect(control.penalty).toBe(5);
  });

  it("activa válida (max-age mayor que cero y sintaxis correcta, sin umbral) → medida sin hallazgo", () => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
      hsts({ httpsEvaluable: true, header: "conforming" }), true), "C4");
    expect(control.status).toBe("measured_no_finding");
    expect(control.penalty).toBe(0);
  });

  it.each(["absent", "only_in_http", "max_age_zero", "conforming"] as const)(
    "sin HTTPS evaluable (%s) → no medida y sin penalización (dictamen 34)", (header) => {
      const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
        hsts({ httpsEvaluable: false, header }), true), "C4");
      expect(control.status).toBe("not_measured");
      expect(control.reason).toBe("https_not_evaluable");
      expect(control.penalty).toBe(0);
    });
});

describe("C5 cabeceras de seguridad", () => {
  const headers = (patch: Partial<Record<"csp" | "nosniff" | "referrerPolicy" | "xFrameOptions" | "frameAncestors", HeaderPresenceV1>>) =>
    facts({ headers: { kind: "measured", fact: { ...PRESENT_HEADERS, frameAncestors: "absent", ...patch } } });

  it.each([
    ["todas presentes", {}, "measured_no_finding", 0],
    ["CSP ausente", { csp: "absent" }, "accredited", 5],
    ["X-Content-Type-Options ausente", { nosniff: "absent" }, "accredited", 3],
    ["Referrer-Policy ausente", { referrerPolicy: "absent" }, "accredited", 3],
    ["protección de marcos ausente (sin X-Frame-Options ni frame-ancestors)", { xFrameOptions: "absent" }, "accredited", 3],
    ["frame-ancestors eficaz sustituye a X-Frame-Options", { xFrameOptions: "absent", frameAncestors: "present" }, "measured_no_finding", 0],
    ["las cuatro ausentes suman 14 (techo 20 sin actuar)", {
      csp: "absent", nosniff: "absent", referrerPolicy: "absent", xFrameOptions: "absent",
    }, "accredited", 14],
  ] as const)("%s → %s (%i)", (_name, patch, status, penalty) => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(headers(patch), true), "C5");
    expect(control.status).toBe(status);
    expect(control.penalty).toBe(penalty);
  });

  it("una cabecera no observada por fallo de la sonda deja C5 sin medir", () => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(headers({ csp: "not_observed" }), true), "C5");
    expect(control.status).toBe("not_measured");
    expect(control.reason).toBe("header_not_observed");
  });

  it("solo la ausencia penaliza: una cabecera presente no resta aunque su contenido no se valide (dictamen 34)", () => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(headers({ csp: "present" }), true), "C5");
    expect(control.status).toBe("measured_no_finding");
    expect(control.penalty).toBe(0);
  });
});

describe("C6 banderas de cookies de sesión o identificación", () => {
  const cookies = (...list: CookieFactV1[]) => facts({ cookies: { kind: "measured", fact: list } });

  it.each([
    ["sin Secure en cookie de sesión por HTTPS", { secure: false }, "accredited", 5],
    ["sin HttpOnly", { httpOnly: false }, "accredited", 3],
    ["sin SameSite", { sameSite: "absent" as const }, "accredited", 3],
    ["SameSite None sin Secure", { sameSite: "None" as const, secure: false }, "accredited", 8],
    ["todo correcto", {}, "measured_no_finding", 0],
  ])("%s → %s (%i)", (_name, patch, status, penalty) => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
      cookies({ ...SESSION_COOKIE, ...patch }), true), "C6");
    expect(control.status).toBe(status);
    expect(control.penalty).toBe(penalty);
  });

  it("cookie de identificación cuenta igual que de sesión", () => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
      cookies({ ...SESSION_COOKIE, purpose: "identification", httpOnly: false }), true), "C6");
    expect(control.status).toBe("accredited");
    expect(control.penalty).toBe(3);
  });

  it("cookie de preferencias o de la CMP no penaliza aunque no tenga banderas", () => {
    for (const purpose of ["preferences", "cmp"] as const) {
      const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
        cookies({ ...SESSION_COOKIE, purpose, secure: false, httpOnly: false, sameSite: "absent" }), true), "C6");
      expect(control.status).toBe("not_applicable");
      expect(control.penalty).toBe(0);
    }
  });

  it("sin cookies de sesión o identificación el control no aplica y sale del denominador", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(cookies(), true);
    expect(controlStatus(result, "C6").status).toBe("not_applicable");
    expect(result.applicable).toBe(5);
  });

  it("Secure no se evalúa en un host que solo sirve HTTP", () => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
      cookies({ ...SESSION_COOKIE, setOverHttps: false, secure: false }), true), "C6");
    expect(control.status).toBe("measured_no_finding");
    expect(control.penalty).toBe(0);
  });

  it("una cookie de autenticación se trata como de sesión (dictamen 34)", () => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
      cookies({ ...SESSION_COOKIE, purpose: "authentication", httpOnly: false }), true), "C6");
    expect(control.status).toBe("accredited");
    expect(control.penalty).toBe(3);
  });

  it("una protección ausente penaliza una vez en todo el sitio aunque falle en dos dominios (dictamen 34)", () => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(cookies(
      { ...SESSION_COOKIE, httpOnly: false },
      { ...SESSION_COOKIE, domain: "otro.test", httpOnly: false },
    ), true), "C6");
    expect(control.status).toBe("accredited");
    expect(control.penalty).toBe(3);
  });

  it("aplica el techo de 15 al conjunto de banderas", () => {
    const control = controlStatus(evaluatePublicAuditSecurityDimensionV1(
      cookies({ ...SESSION_COOKIE, secure: false, httpOnly: false, sameSite: "None" }), true), "C6");
    expect(control.penalty).toBe(11);
    expect(control.penalty).toBeLessThanOrEqual(SECURITY_PENALTY_V1.c6Cap);
  });
});

// ---------------------------------------------------------------------------
// Tope de certificado (sección 6.2, 6.3 y 6.4)
// ---------------------------------------------------------------------------

describe("tope de certificado", () => {
  it("con todas las condiciones y exposición efectiva aplica el tope de 50 sobre la nota global", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({ certificate: expiredCertificate() }), true);
    expect(result.tlsCap).toEqual({ value: 50, applies: true, unmetConditions: [] });
    expect(result.score).toBe(60);
  });

  it("el tope no altera la nota de la dimensión, solo se declara para la global", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({ certificate: expiredCertificate() }), true);
    expect(result.score).toBe(60);
    expect(result.publishedScore).toBe(60);
  });

  it.each([
    ["no reproducible", { reproducedOnExaminedHost: false }, "reproduced_on_examined_host"],
    ["evidencia incompleta", { evidenceComplete: false }, "evidence_complete"],
    ["host no usado por el flujo", { failingHostUsedByFlow: false }, "host_used_by_flow"],
    ["HTTPS sí autenticable", { httpsNotAuthenticable: false }, "https_not_authenticable"],
    ["ruta equivalente correcta", { equivalentRouteCorrect: true }, "no_equivalent_route"],
    ["ruta equivalente sin hechos", { equivalentRouteCorrect: null }, "no_equivalent_route"],
    ["solo ruta secundaria", { secondaryPathOnly: true }, "not_secondary_path_only"],
    ["solo validación auxiliar", { auxiliaryValidationOnly: true }, "not_auxiliary_validation_only"],
    ["certificado de navegación válido", { navigationCertificateValid: true }, "navigation_certificate_not_valid"],
    ["sin exposición reproducible del host", { hostFailsReproducibly: false }, "exposure_host_fails"],
    ["sin circunstancia de exposición", { exposureCircumstance: null }, "exposure_circumstance"],
  ] as const)("%s → no aplica el tope", (_name, patch, unmet) => {
    const result = evaluatePublicAuditSecurityDimensionV1(
      facts({ certificate: expiredCertificate(patch) }), true);
    expect(result.tlsCap?.applies).toBe(false);
    expect(result.tlsCap?.unmetConditions).toContain(unmet);
    expect(result.score).toBe(60);
  });

  it.each([
    ["caducado", "expired"],
    ["no verificable", "not_verifiable"],
    ["nombre no coincidente", "hostname_mismatch"],
    ["autofirmado", "self_signed"],
  ] as const)("certificado %s con todas las condiciones y exposición aplica el tope (dictamen 31)", (_name, category) => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({
      certificate: { kind: "measured", fact: { kind: "failure", category, certainty: "confirmed", cap: CAP_OK } },
    }), true);
    expect(result.tlsCap).toEqual({ value: 50, applies: true, unmetConditions: [] });
    expect(result.score).toBe(60);
  });

  it.each([
    ["caducado", "expired"],
    ["no verificable", "not_verifiable"],
    ["nombre no coincidente", "hostname_mismatch"],
    ["autofirmado", "self_signed"],
  ] as const)("certificado %s sin exposición efectiva no aplica el tope", (_name, category) => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({
      certificate: { kind: "measured", fact: { kind: "failure", category, certainty: "confirmed", cap: { ...CAP_OK, exposureCircumstance: null } } },
    }), true);
    expect(result.tlsCap?.applies).toBe(false);
    expect(result.tlsCap?.unmetConditions).toEqual(["exposure_circumstance"]);
  });

  it.each([
    ["contenido recibido por HTTP", "content_over_http"],
    ["navegación que sigue la redirección y termina en HTTP", "navigation_ends_http"],
    ["datos transmitidos en la petición HTTP", "data_in_http_request"],
    ["recursos entregados por HTTP", "resources_over_http"],
  ] as const)("exposición efectiva por %s aplica el tope (dictamen 34, D2)", (_name, exposureCircumstance) => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({
      certificate: expiredCertificate({ exposureCircumstance }),
    }), true);
    expect(result.tlsCap).toEqual({ value: 50, applies: true, unmetConditions: [] });
  });

  it("el texto común del tope es el aprobado (dictamen 34, E3)", () => {
    expect(TLS_CAP_TEXT_V1).toBe(
      "La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica TLS acreditada y con exposición efectiva en el flujo observado.");
  });

  it("sin certificado acreditado no hay decisión de tope", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(clean(), true);
    expect(result.tlsCap).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Dimensión: crédito parcial, cobertura y nota provisional
// ---------------------------------------------------------------------------

describe("dimensión de seguridad", () => {
  it("con los seis controles medidos y sin hallazgos vale 100 con peso 20", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(clean(), true);
    expect(result).toMatchObject({
      evaluation: "scored", score: 100, publishedScore: 100, applicable: 6, measured: 6, weight: 20, provisional: false,
      provisionalNoteText: null, tlsCap: null,
    });
  });

  it("resta las penalizaciones de los controles medidos", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({
      certificate: expiredCertificate(),
      redirect: { kind: "measured", fact: "http_2xx_without_redirect" },
    }), true);
    expect(result.score).toBe(20);
  });

  it("la suma de penalizaciones se acota a 0", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({
      certificate: expiredCertificate(),
      protocols: { kind: "measured", fact: { tls10Accepted: true, tls11Accepted: false } },
      redirect: { kind: "measured", fact: "https_to_http" },
      hsts: { kind: "measured", fact: { httpsEvaluable: true, header: "absent" } },
      headers: { kind: "measured", fact: { csp: "absent", nosniff: "absent", referrerPolicy: "absent", xFrameOptions: "absent", frameAncestors: "absent" } },
      cookies: { kind: "measured", fact: [{ ...SESSION_COOKIE, secure: false, httpOnly: false, sameSite: "absent" }] },
    }), true);
    expect(result.score).toBe(0);
  });

  it("con un control no medido entra con crédito proporcional y queda provisional", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({
      certificate: { kind: "not_measured", reason: "inconclusive" },
    }), true);
    expect(result.applicable).toBe(6);
    expect(result.measured).toBe(5);
    expect(result.weight).toBeCloseTo(20 * 5 / 6, 10);
    expect(result.provisional).toBe(true);
    expect(result.publishedScore).toBe(100);
  });

  it("con 3 de 6 controles medidos el peso efectivo es 10", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({
      hsts: { kind: "not_measured", reason: "budget_or_failure" },
      headers: { kind: "not_measured", reason: "budget_or_failure" },
      cookies: { kind: "not_measured", reason: "budget_or_failure" },
    }), true);
    expect(result.measured).toBe(3);
    expect(result.weight).toBe(10);
    expect(result.provisional).toBe(true);
  });

  it("con menos del 50 % de cobertura no publica cifra provisional", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({
      certificate: { kind: "not_measured", reason: "inconclusive" },
      protocols: { kind: "not_measured", reason: "inconclusive" },
      redirect: { kind: "not_measured", reason: "inconclusive" },
      hsts: { kind: "not_measured", reason: "inconclusive" },
    }), true);
    expect(result.measured).toBe(2);
    expect(result.publishedScore).toBeNull();
    expect(result.provisionalNoteText).toBe("Nota provisional no disponible.");
  });

  it("sin ningún control medido no tiene puntuación ni peso", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({
      certificate: { kind: "not_measured", reason: "inconclusive" },
      protocols: { kind: "not_measured", reason: "inconclusive" },
      redirect: { kind: "not_measured", reason: "inconclusive" },
      hsts: { kind: "not_measured", reason: "inconclusive" },
      headers: { kind: "not_measured", reason: "inconclusive" },
      cookies: { kind: "not_measured", reason: "inconclusive" },
    }), true);
    expect(result.evaluation).toBe("not_evaluated");
    expect(result.score).toBeNull();
    expect(result.publishedScore).toBeNull();
    expect(result.weight).toBe(0);
    expect(result.measured).toBe(0);
  });

  it("sin cookies de sesión el control no aplica: n = 5 y el peso completo sigue en 20", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({ cookies: { kind: "measured", fact: [] } }), true);
    expect(result.applicable).toBe(5);
    expect(result.measured).toBe(5);
    expect(result.weight).toBe(20);
    expect(result.provisional).toBe(false);
  });

  it("todos los controles no aplicables: la dimensión no aplica", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(facts({
      certificate: { kind: "not_applicable" },
      protocols: { kind: "not_applicable" },
      redirect: { kind: "not_applicable" },
      hsts: { kind: "not_applicable" },
      headers: { kind: "not_applicable" },
      cookies: { kind: "not_applicable" },
    }), true);
    expect(result.evaluation).toBe("not_applicable");
    expect(result.weight).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Fórmula global con crédito parcial (dictamen 33 y 30) y goldens
// ---------------------------------------------------------------------------

describe("fórmula global con crédito parcial (goldens)", () => {
  const full = (fixedWeight: number, score: number) => ({ fixedWeight, measured: 1, applicable: 1, score });

  it("ejemplo 1 de la sección 8.2 da 78 (77,5 redondea hacia arriba una sola vez)", () => {
    const result = combinePublicAuditGlobalScoreWithCreditV1([
      full(35, 50), full(35, 100), full(10, 90), full(20, 80),
    ]);
    expect(result.score).toBe(78);
    expect(result.coverage).toBe(1);
  });

  it("ejemplo 2 de la sección 8.2 da 76 (75,5 redondea hacia arriba)", () => {
    const result = combinePublicAuditGlobalScoreWithCreditV1([
      full(35, 50), full(35, 100), full(10, 70), full(20, 80),
    ]);
    expect(result.score).toBe(76);
  });

  it("seguridad con 3 de 6 controles entra con peso 10 y la global sale 77", () => {
    const result = combinePublicAuditGlobalScoreWithCreditV1([
      full(35, 50), full(35, 100), full(10, 90),
      { fixedWeight: 20, measured: 3, applicable: 6, score: 80 },
    ]);
    // (35·50 + 35·100 + 10·90 + 10·80) / 90 = 6950 / 90 = 77,2… → 77
    expect(result.score).toBe(77);
    expect(result.coverage).toBeCloseTo(90 / 100, 10);
  });

  it("una dimensión sin controles medidos sale del cálculo y de la suma de pesos efectivos", () => {
    const result = combinePublicAuditGlobalScoreWithCreditV1([
      full(35, 50), full(10, 90),
      { fixedWeight: 20, measured: 0, applicable: 6, score: null },
    ]);
    expect(result.score).toBe(Math.floor((35 * 50 + 10 * 90) / 45 + 0.5));
    expect(result.coverage).toBeCloseTo(45 / 65, 10);
  });

  it("sin ninguna dimensión medida no hay nota", () => {
    const result = combinePublicAuditGlobalScoreWithCreditV1([
      { fixedWeight: 20, measured: 0, applicable: 6, score: null },
    ]);
    expect(result.score).toBeNull();
    expect(result.coverage).toBe(0);
  });

  it.each([
    ["medidos mayores que el total", { fixedWeight: 20, measured: 7, applicable: 6, score: 80 }],
    ["medido sin puntuación", { fixedWeight: 20, measured: 2, applicable: 6, score: null }],
    ["puntuación sin medir", { fixedWeight: 20, measured: 0, applicable: 6, score: 80 }],
    ["total cero", { fixedWeight: 20, measured: 0, applicable: 0, score: null }],
  ])("rechaza entrada inválida: %s", (_name, input) => {
    expect(() => combinePublicAuditGlobalScoreWithCreditV1([input])).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Regresión: la rúbrica vigente y las notas publicadas no cambian
// ---------------------------------------------------------------------------

describe("regresión de la rúbrica vigente", () => {
  const weights = {
    base: { privacy: 45, legal: 45, performance: 10 },
    lowPerformance: { threshold: 80, weights: { privacy: 40, legal: 40, performance: 20 } },
  } as const;
  const input = (performance: number, findings: ScoreInput["activeFindings"] = []): ScoreInput => ({
    essentialObservation: "complete",
    dimensions: {
      privacy: { status: "scored", score: 80 },
      legal: { status: "scored", score: 60 },
      performance: { status: "scored", score: performance },
    },
    stages: [],
    activeFindings: findings,
    weights,
  });

  it("con rendimiento alto usa los pesos base 45/45/10 (golden 72)", () => {
    expect(assessPublicAuditScoreV3(input(90))).toMatchObject({ score: 72, appliedCap: null, sealAllowed: true });
  });

  it("con rendimiento bajo usa la tabla baja 40/40/20 (golden 70)", () => {
    expect(assessPublicAuditScoreV3(input(70))).toMatchObject({ score: 70, appliedCap: null });
  });

  it("el tope de caducado sigue en 50 en la rúbrica vigente", () => {
    const capped = assessPublicAuditScoreV3(input(90, [{ findingRef: "f1", capReason: "tls_certificate_expired" }]));
    expect(capped).toMatchObject({ score: 50, appliedCap: 50 });
  });

  it("el módulo nuevo no lo importa ningún otro archivo de src (sin cablear)", () => {
    const dir = new URL("./", import.meta.url);
    const own = new Set(["public-audit-security-dimension-v1.ts", "public-audit-security-dimension-v1.spec.ts"]);
    const others = readdirSync(dir).filter((name) => name.endsWith(".ts") && !own.has(name));
    for (const name of others) {
      expect(readFileSync(new URL(name, dir), "utf8"), name).not.toContain("public-audit-security-dimension-v1");
    }
  });
});
