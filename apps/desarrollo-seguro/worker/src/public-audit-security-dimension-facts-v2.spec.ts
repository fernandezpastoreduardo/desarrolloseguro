import { describe, expect, it } from "vitest";
import { evaluatePublicAuditSecurityDimensionV1 } from "@desarrolloseguro/core/public-audit-security-dimension-v1";
import { projectSecurityDimensionFactsV2 } from "./public-audit-security-dimension-facts-v2.js";

type Evidence = Parameters<typeof projectSecurityDimensionFactsV2>[0]["evidence"][number];

const TS = "2026-12-24T10:00:00.000Z";
const REF = "00000000-0000-4000-8000-000000000001";

function tls(overrides: Record<string, unknown>, branch = "https_initial"): Evidence {
  return {
    kind: "tls",
    evidenceRef: `tls-${branch}-${Object.keys(overrides).join("-")}`,
    phase: "before_consent",
    checkpoint: "initial",
    branch,
    protocol: "TLSv1.3",
    certificate: "valid",
    hostnameMatch: "match",
    ...overrides,
  } as unknown as Evidence;
}

function headers(overrides: Record<string, boolean>): Evidence {
  return {
    kind: "headers",
    evidenceRef: "headers-1",
    phase: "before_consent",
    checkpoint: "initial",
    branch: "https_initial",
    requestSequence: 1,
    statusCode: 200,
    hsts: true,
    nosniff: true,
    frameProtection: true,
    referrerPolicy: true,
    csp: true,
    ...overrides,
  } as unknown as Evidence;
}

function transportHttp(statusCode: number): Evidence {
  return {
    kind: "transport_http_homepage",
    evidenceRef: REF,
    phase: "before_consent",
    checkpoint: "initial",
    hostname: "ejemplo.es",
    observedAt: TS,
    scheme: "http",
    statusCode,
  } as Evidence;
}

function transportRedirect(statusCode: number): Evidence {
  return { ...transportHttp(statusCode), redirectsToHttps: true } as Evidence;
}

function hstsPolicy(state: "active" | "not_observed" | "not_evaluated"): Evidence {
  return {
    kind: "transport_hsts_policy",
    evidenceRef: REF,
    phase: "before_consent",
    checkpoint: "initial",
    hostname: "ejemplo.es",
    observedAt: TS,
    state,
    maxAgeSeconds: state === "active" ? 31536000 : null,
    includeSubDomains: state === "active" ? false : null,
  } as Evidence;
}

function controlOf(evidence: readonly Evidence[], control: string) {
  const facts = projectSecurityDimensionFactsV2({ evidence });
  const result = evaluatePublicAuditSecurityDimensionV1(facts, true);
  const row = result.controls.find((candidate) => candidate.control === control);
  if (!row) throw new Error(`falta ${control}`);
  return { row, result };
}

describe("proyección de hechos de seguridad V2 (SEC2, I2)", () => {
  it("sin evidencia TLS el control C1 no se mide por fallo de la sonda", () => {
    const { row } = controlOf([], "C1");
    expect(row).toEqual({ control: "C1", status: "not_measured", penalty: 0, reason: "budget_or_failure" });
  });

  it("certificado válido en las dos ramas es medido sin hallazgo", () => {
    const { row } = controlOf([tls({}, "https_initial"), tls({}, "https_second")], "C1");
    expect(row.status).toBe("measured_no_finding");
  });

  it("certificado caducado es acreditado con penalización 40", () => {
    const { row } = controlOf([tls({ certificate: "expired" }, "https_initial"), tls({ certificate: "expired" }, "https_second")], "C1");
    expect(row).toMatchObject({ status: "accredited", penalty: 40 });
  });

  it("el tope TLS no se aplica sin exposición efectiva por HTTP", () => {
    const evidence = [tls({ certificate: "expired" }, "https_initial"), tls({ certificate: "expired" }, "https_second")];
    const { result } = controlOf(evidence, "C1");
    expect(result.tlsCap?.applies).toBe(false);
    expect(result.tlsCap?.unmetConditions).toContain("exposure_circumstance");
  });

  it("protocolos TLS 1.0 aceptados son acreditados con 8 puntos", () => {
    const { row } = controlOf([tls({ tls10Accepted: true, tls11Accepted: false })], "C2");
    expect(row).toMatchObject({ status: "accredited", penalty: 8 });
  });

  it("sin sonda de versiones TLS el control C2 no se mide", () => {
    const { row } = controlOf([tls({})], "C2");
    expect(row).toMatchObject({ status: "not_measured", reason: "budget_or_failure" });
  });

  it("portada HTTP con 2xx sin redirección es acreditada con 40", () => {
    const { row } = controlOf([transportHttp(200)], "C3");
    expect(row).toMatchObject({ status: "accredited", penalty: 40 });
  });

  it("sin hecho de transporte el control C3 no se mide", () => {
    const { row } = controlOf([], "C3");
    expect(row).toMatchObject({ status: "not_measured", reason: "budget_or_failure" });
  });

  it("HSTS activa es medida sin hallazgo y HSTS no observada penaliza 5", () => {
    expect(controlOf([hstsPolicy("active")], "C4").row).toMatchObject({ status: "measured_no_finding", penalty: 0 });
    expect(controlOf([hstsPolicy("not_observed")], "C4").row).toMatchObject({ status: "accredited", penalty: 5 });
  });

  it("HSTS sin HTTPS evaluable no se puntúa aparte", () => {
    expect(controlOf([hstsPolicy("not_evaluated")], "C4").row)
      .toMatchObject({ status: "not_measured", reason: "https_not_evaluable" });
  });

  it("cabeceras presentes son medidas sin hallazgo y una ausente penaliza con su valor", () => {
    expect(controlOf([headers({})], "C5").row).toMatchObject({ status: "measured_no_finding", penalty: 0 });
    expect(controlOf([headers({ csp: false })], "C5").row).toMatchObject({ status: "accredited", penalty: 5 });
  });

  it("sin evidencia de cabeceras el control C5 no se mide", () => {
    expect(controlOf([], "C5").row).toMatchObject({ status: "not_measured", reason: "header_not_observed" });
  });

  it("las cookies no se evalúan hasta cerrar la regla (P4 y P9): no medidas con motivo propio", () => {
    expect(controlOf([], "C6").row).toMatchObject({ status: "not_measured", reason: "rule_pending_decision" });
  });

  it("la dimensión con C3 y C6 sin medir queda provisional con 4 de 6 y puntúa sobre los medidos", () => {
    const evidence = [tls({}), tls({}, "https_second"), tls({ tls10Accepted: false, tls11Accepted: false }),
      transportHttp(301), hstsPolicy("active"), headers({})];
    const { result } = controlOf(evidence, "C1");
    expect(result.evaluation).toBe("scored");
    expect(result.provisional).toBe(true);
    expect(result.measured).toBe(4);
    expect(result.applicable).toBe(6);
    expect(result.score).toBe(100);
  });

  it("C3: la portada por http que redirige a https se mide sin hallazgo; sin esa fila sigue sin medir", () => {
    expect(controlOf([transportRedirect(301)], "C3").row).toMatchObject({ status: "measured_no_finding", penalty: 0 });
    expect(controlOf([], "C3").row).toMatchObject({ status: "not_measured" });
  });

  it("C6: sin ninguna cookie antes de elegir y con la fase observada completa, no aplica (sale del denominador)", () => {
    const captureFacts = { branches: [{ branch: "reject", phases: [{ phase: "before_consent", browserLoadComplete: true }] }] } as never;
    const result = evaluatePublicAuditSecurityDimensionV1(
      projectSecurityDimensionFactsV2({ evidence: [tls({}), headers({})], facts: captureFacts }), true);
    expect(result.controls.find((row) => row.control === "C6")).toMatchObject({ status: "not_applicable" });
    expect(result.applicable).toBe(5);
  });

  const observedFacts = { branches: [{ branch: "reject", phases: [{ phase: "before_consent", browserLoadComplete: true }] }] } as never;
  const cookieRow = (name: string, flags: Record<string, unknown> = {}) => ({
    kind: "cookie", evidenceRef: name, phase: "before_consent", checkpoint: "initial", branch: "reject", hostname: "www.example.org",
    name, secure: true, httpOnly: true, sameSite: "lax", ...flags,
  }) as unknown as Evidence;

  it("C6: sin fase observada con la carga completa sigue sin medir", () => {
    const incomplete = { branches: [{ branch: "reject", phases: [{ phase: "before_consent", browserLoadComplete: false }] }] } as never;
    for (const input of [{ evidence: [cookieRow("PHPSESSID")], facts: incomplete }, { evidence: [] }]) {
      const result = evaluatePublicAuditSecurityDimensionV1(projectSecurityDimensionFactsV2(input), true);
      expect(result.controls.find((row) => row.control === "C6")).toMatchObject({ status: "not_measured", reason: "rule_pending_decision" });
    }
  });

  it("C6: solo cuentan las cookies reconocidas; sin ninguna el control no aplica", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(projectSecurityDimensionFactsV2({
      evidence: [cookieRow("ServerID", { secure: false, httpOnly: false, sameSite: "unspecified" })], facts: observedFacts }), true);
    expect(result.controls.find((row) => row.control === "C6")).toMatchObject({ status: "not_applicable" });
  });

  it("C6: una sesión reconocida sin HttpOnly resta 3", () => {
    const result = evaluatePublicAuditSecurityDimensionV1(projectSecurityDimensionFactsV2({
      evidence: [cookieRow("ASP.NET_SessionId", { httpOnly: false })], facts: observedFacts }), true);
    expect(result.controls.find((row) => row.control === "C6")).toMatchObject({ status: "accredited", penalty: 3 });
  });
});

describe("C1 con un destino examinado sin resultado", () => {
  const unexamined = tls({ certificate: "unknown", hostnameMatch: "unknown", protocol: null }, "destino");
  const certificateOf = (...rows: Evidence[]) => projectSecurityDimensionFactsV2({ evidence: rows }).certificate;

  it("no da por válido el conjunto con el certificado del otro nombre", () => {
    expect(certificateOf(tls({}), unexamined)).toEqual({ kind: "not_measured", reason: "inconclusive" });
  });

  it("conserva el fallo acreditado del nombre que sí se examinó, sin afirmar que HTTPS no se pueda autenticar", () => {
    expect(certificateOf(tls({ hostnameMatch: "mismatch" }), unexamined)).toMatchObject({
      kind: "measured", fact: { kind: "failure", category: "hostname_mismatch", cap: { httpsNotAuthenticable: false } },
    });
  });
});
