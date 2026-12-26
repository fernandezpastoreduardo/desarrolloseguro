import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { parsePublicAuditRunV2, PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1 } from "@desarrolloseguro/core";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { projectSecurityDimensionFactsV2 } from "./public-audit-security-dimension-facts-v2.js";
import {
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

const T = "2026-12-15T10:00:05.000Z";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
};

function capture(overrides: Partial<PublicAuditBaselineCaptureInputV2> = {}): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: "example.org", observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    ...overrides,
  };
}

const SITE = "example.org";
const CATALOG = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-analytics", provider: "Synthetic Analytics", category: "analytics",
    hostnames: ["stats.example.net"], cookieNames: ["_sa"], firstPartyNames: [],
    sourceUrl: "https://example.net/docs", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: "synthetic-catalog-v1",
});

/** Browser facts observed before any choice: one curated analytics cookie set by a third party. */
function browserWithAnalyticsCookie() {
  return annotateBrowserObservationWithRecognition({
    observedAt: T,
    pageLoad: "complete",
    cookies: [{ name: "_sa", domain: "stats.example.net", secure: true, httpOnly: false, sameSite: "none", session: false, setBy: "unknown" }],
    webStorage: [],
    thirdPartyRequests: [],
  }, SITE, CATALOG);
}

function aggregate(input: PublicAuditBaselineCaptureInputV2) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: input, reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID,
  });
}

/** Dos cargas sin aviso: lo que la sonda publica en un sitio sin banner. */
const NO_NOTICE = {
  version: 1 as const, visible: "no" as const, appearedAfterMs: null, observedMs: 5000, visibleWithoutScrolling: null,
  options: [], trackingOrder: "no_tracking_cookies" as const, loadsAgree: true,
};

/** Con la observación esencial incompleta no hay cifra definitiva: o no hay cifra o es provisional. */
function expectNotFinal(score: unknown): void {
  const { state, provisional } = score as { state: string; provisional?: boolean };
  expect(state === "not_evaluable" || provisional === true).toBe(true);
}

describe("assemblePublicAuditBaselineAggregateV2", () => {
  it("attributes headers to the final www response and publishes the real redirect hop", () => {
    const { run, report } = aggregate(capture({
      http: { state: "observed", evidence: {
        statusCode: 301, redirect: { toHostname: "www.example.org", toScheme: "https" }, destinationStatusCode: 200,
      } },
      headers: { state: "observed", evidence: {
        hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false,
        responseOrigin: { hostname: "www.example.org", statusCode: 200 },
      } },
    }));

    expect(run.redirectChain).toEqual([{ fromHostname: "example.org", toHostname: "www.example.org", statusCode: 301 }]);
    expect(report).toMatchObject({ finalHostname: "www.example.org", redirectChain: run.redirectChain });
    const headers = run.deterministicMeasurements.observations.find(({ controlId, phase }) =>
      controlId === "DS-HDR-01" && phase === "before_consent");
    expect(headers).toMatchObject({ status: "observed" });
    const headerRows = report.evidence.filter((row) => row.type === "headers");
    expect(headerRows.length).toBeGreaterThan(0);
    for (const row of headerRows) expect(row).toMatchObject({ hostname: "www.example.org", statusCode: 200 });
  });

  it("con salto a www, DNS y certificado quedan observados con la evidencia del host de destino", () => {
    const redirected = {
      http: { state: "observed" as const, evidence: {
        statusCode: 301, redirect: { toHostname: "www.example.org", toScheme: "https" as const }, destinationStatusCode: 200,
      } },
      headers: { state: "observed" as const, evidence: {
        hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false,
        responseOrigin: { hostname: "www.example.org", statusCode: 200 },
      } },
    };
    const finalHost = {
      hostname: "www.example.org",
      dns: { state: "observed" as const, evidence: { aRecordCount: 4, aaaaRecordCount: 0, addressClass: "all_public" as const } },
      tls: { state: "observed" as const, evidence: { protocol: "TLSv1.3" as const, certificate: "valid" as const, hostnameMatch: "match" as const } },
    };
    const statusOf = (result: ReturnType<typeof aggregate>, id: string) => result.run.deterministicMeasurements.observations
      .find(({ controlId, phase }) => controlId === id && phase === "before_consent")?.status;

    // Sin medir el destino no se afirma nada de la conexión que la persona usa.
    const unmeasured = aggregate(capture(redirected));
    expect([statusOf(unmeasured, "DS-DNS-01"), statusOf(unmeasured, "DS-TLS-01")]).toEqual(["unknown", "unknown"]);

    const measured = aggregate(capture({ ...redirected, finalHost }));
    expect([statusOf(measured, "DS-DNS-01"), statusOf(measured, "DS-TLS-01")]).toEqual(["observed", "observed"]);
    for (const type of ["dns", "tls"]) {
      expect([...new Set(measured.report.evidence.flatMap((row) => row.type === type && "hostname" in row ? [row.hostname] : []))])
        .toEqual(["example.org", "www.example.org"]);
    }

    // Una medida de otro host no entra.
    const other = aggregate(capture({ ...redirected, finalHost: { ...finalHost, hostname: "other.example.org" } }));
    expect(statusOf(other, "DS-DNS-01")).toBe("unknown");
    const unrelated = aggregate(capture({ finalHost: { ...finalHost, hostname: "other.example.org" } }));
    expect(unrelated.report.evidence.some((row) => "hostname" in row && row.hostname === "other.example.org")).toBe(false);
  });

  it("con salto a un subdominio que no es www, DNS y certificado siguen siendo los del nombre pedido", () => {
    const redirectedTo = (toHostname: string) => aggregate(capture({ http: { state: "observed", evidence: {
      statusCode: 301, redirect: { toHostname, toScheme: "https" }, destinationStatusCode: 200,
    } }, headers: { state: "observed", evidence: {
      hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false,
      responseOrigin: { hostname: toHostname, statusCode: 200 },
    } } }));
    const statusOf = (result: ReturnType<typeof aggregate>) => ["DS-DNS-01", "DS-TLS-01"].map((id) =>
      result.run.deterministicMeasurements.observations
        .find(({ controlId, phase }) => controlId === id && phase === "before_consent")?.status);
    const subdomain = redirectedTo("tienda.example.org");

    expect(statusOf(subdomain)).toEqual(["observed", "observed"]);
    for (const type of ["dns", "tls"]) {
      expect([...new Set(subdomain.report.evidence.flatMap((row) => row.type === type && "hostname" in row ? [row.hostname] : []))])
        .toEqual(["example.org"]);
    }
    // Un salto a otro sitio no cambia: no se afirma nada de la conexión que la persona usa.
    expect(statusOf(redirectedTo("www.otro-sitio.net"))).toEqual(["unknown", "unknown"]);
  });

  const WWW = {
    hostname: "www.example.org",
    dns: { state: "observed" as const, evidence: { aRecordCount: 4, aaaaRecordCount: 0, addressClass: "all_public" as const } },
    tls: { state: "observed" as const, evidence: { protocol: null, certificate: "expired" as const, hostnameMatch: "unknown" as const } },
  };
  const NO_HTTP = { http: { state: "unavailable" as const, cause: "http_metadata_unavailable" as const } };
  const connectionOf = (result: ReturnType<typeof aggregate>, id: string) => result.run.deterministicMeasurements.observations
    .find(({ controlId, phase }) => controlId === id && phase === "before_consent");

  it("sin respuesta HTTP, publica el certificado del destino www con su nombre", () => {
    const result = aggregate(capture({ ...NO_HTTP, finalHost: WWW }));

    expect(result.report.evidence.filter((row) => row.type === "tls"))
      .toContainEqual(expect.objectContaining({ hostname: "www.example.org", certificate: "expired" }));
    expect(connectionOf(result, "DS-TLS-01")?.status).toBe("observed");
  });

  it("con la conexión al destino sin medir, el certificado no se da por comprobado con el del nombre pedido", () => {
    const result = aggregate(capture({ ...NO_HTTP, finalHost: {
      ...WWW, tls: { state: "unavailable", cause: "tls_metadata_unavailable" },
    } }));

    expect(connectionOf(result, "DS-TLS-01")).toMatchObject({ status: "unknown", causeCode: "tls_metadata_unavailable" });
    expect(connectionOf(result, "DS-DNS-01")?.status).toBe("observed");
    expect(result.report.evidence.some((row) => row.type === "tls" && "hostname" in row && row.hostname === "example.org"))
      .toBe(true);
  });

  it("si falla el certificado del destino, queda su nombre sin resultado y Seguridad no lo da por válido", () => {
    const result = aggregate(capture({ ...NO_HTTP, finalHost: {
      ...WWW,
      dns: { state: "unavailable", cause: "dns_metadata_unavailable" },
      tls: { state: "unavailable", cause: "tls_metadata_unavailable" },
    } }));

    expect(result.report.evidence.filter((row) => row.type === "tls")).toContainEqual(expect.objectContaining({
      hostname: "www.example.org", protocol: null, certificate: "unknown", hostnameMatch: "unknown",
    }));
    expect(result.report.evidence.some((row) => row.type === "dns" && row.hostname === "www.example.org")).toBe(false);
    expect(projectSecurityDimensionFactsV2({ evidence: result.run.deterministicMeasurements.evidence }).certificate)
      .toEqual({ kind: "not_measured", reason: "inconclusive" });
    expect(result.report.findings.filter(({ findingCode }) => findingCode.startsWith("tls_"))).toEqual([]);
  });

  it("publishes the presence of HSTS, Referrer-Policy and CSP with the directive names, and reads reports without it", () => {
    const withPresence = aggregate(capture({
      headers: { state: "observed", evidence: {
        hsts: false, nosniff: true, frameProtection: true, referrerPolicy: false, csp: false,
        presence: { hstsPresent: true, referrerPolicyPresent: false, cspPresent: true, cspDirectives: "frame-ancestors" },
      } },
    }));
    expect(withPresence.report.evidence.find((row) => row.type === "headers")).toMatchObject({
      hstsPresent: true, referrerPolicyPresent: false, cspPresent: true, cspDirectives: "frame-ancestors",
    });
    const legacy = aggregate(capture());
    expect(legacy.report.evidence.find((row) => row.type === "headers")).not.toHaveProperty("cspPresent");
  });

  it("keeps a single document when the redirect was not followed to the same destination", () => {
    const { run } = aggregate(capture({
      http: { state: "observed", evidence: { statusCode: 301, redirect: { toHostname: "www.example.org", toScheme: "https" } } },
    }));
    expect(run.redirectChain).toEqual([]);
  });

  it("publishes an observed baseline as an incomplete, unscored report with evidence for all four controls", () => {
    const { run, report, captureFacts } = aggregate(capture());

    expect(report).toMatchObject({
      status: "incomplete", finalHostname: "example.org", finalScheme: "https",
      score: { state: "not_evaluable", value: null },
    });
    expect(captureFacts.captureComplete).toBe(false);
    const observed = run.deterministicMeasurements.observations
      .filter(({ phase, status }) => phase === "before_consent" && status === "observed")
      .map(({ controlId }) => controlId).sort();
    expect(observed).toEqual(["DS-DNS-01", "DS-HDR-01", "DS-HTTP-01", "DS-TLS-01"]);
    expect(report.coverage.unobserved.map(({ controlId }) => controlId)).toEqual(["DS-CONSENT-01"]);
  });

  it("records an unreachable source as not measured with its cause instead of inventing evidence", () => {
    const { run, report } = aggregate(capture({ tls: { state: "unavailable", cause: "tls_metadata_unavailable" } }));

    const tls = run.deterministicMeasurements.observations.find(({ controlId, phase }) =>
      controlId === "DS-TLS-01" && phase === "before_consent");
    expect(tls).toMatchObject({ status: "unknown", outcome: "inconclusive", causeCode: "tls_metadata_unavailable" });
    expect(report.score.state).toBe("not_evaluable");
    expect(JSON.stringify(report)).not.toContain("secret");
  });

  it("keeps a redirect response as an unfollowed observation of the requested document", () => {
    const { run } = aggregate(capture({
      http: { state: "observed", evidence: { statusCode: 301, redirect: { toHostname: "www.example.org", toScheme: "https" } } },
    }));
    expect(run.navigationEvents.requestedNavigations[0]).toMatchObject({ requestedDocumentStatusCode: 301 });
  });

  it("handles a domain that never answered over HTTPS", () => {
    const { run, report } = aggregate(capture({
      dns: { state: "unavailable", cause: "dns_metadata_unavailable" },
      tls: { state: "unavailable", cause: "tls_metadata_unavailable" },
      http: { state: "unavailable", cause: "http_metadata_unavailable" },
      headers: { state: "unavailable", cause: "headers_metadata_unavailable" },
    }));
    expect(run).toMatchObject({ status: "incomplete", finalHostname: null, finalScheme: null });
    expect(report.status).toBe("incomplete");
  });

  it("keeps the DNS evidence of a domain that resolves but never answers over HTTPS", () => {
    const { run, report } = aggregate(capture({
      tls: { state: "unavailable", cause: "tls_metadata_unavailable" },
      http: { state: "unavailable", cause: "http_metadata_unavailable" },
      headers: { state: "unavailable", cause: "headers_metadata_unavailable" },
    }));
    const observed = run.deterministicMeasurements.observations
      .filter(({ phase, status }) => phase === "before_consent" && status === "observed").map(({ controlId }) => controlId);
    expect(report.status).toBe("incomplete");
    // El nombre se localizó: el control de DNS está observado aunque HTTPS no responda.
    expect(observed).toEqual(["DS-DNS-01"]);
    expect(run.deterministicMeasurements.evidence.filter(({ kind }) => kind === "dns")).toHaveLength(2);
  });
});

/** Sin aviso en dos cargas: las tecnologías previas son un hallazgo (dictamen 45). */
function withoutNotice(input: PublicAuditBaselineCaptureInputV2) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: input, reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID, consentNotice: NO_NOTICE,
  });
}

describe("assemblePublicAuditBaselineAggregateV2 legal finding (regla A)", () => {
  it("publishes an accredited legal violation with its consequence, source and grouped fact, unscored and capped at 50", () => {
    const { run, report } = withoutNotice(capture({ browser: browserWithAnalyticsCookie() }));

    expect(report.summaryCode).toBe("confirmed_legal_violation");
    expect(report.status).toBe("incomplete");
    expectNotFinal(report.score);
    const legal = report.findings.filter(({ classification }) => classification === "legal");
    expect(legal).toHaveLength(1);
    expect(legal[0]).toMatchObject({
      findingCode: "tracking_storage_before_choice", status: "accredited", severity: "grave", certainty: "confirmed",
      sourceRefs: ["es-lssi"], legalBasisRefs: ["es-lssi"],
    });
    expect(report.legalConsequences).toEqual([expect.objectContaining({ findingId: legal[0]!.findingId })]);
    expect(report.sources.map(({ sourceRef }) => sourceRef)).toContain("es-lssi");
    expect(run.sources.map(({ sourceRef }) => sourceRef)).toEqual(["es-lssi"]);
    expect(report.factGroups).toEqual(expect.arrayContaining([expect.objectContaining({
      causalRuleRef: "tracker_storage_before_choice_v1", findingIds: [legal[0]!.findingId],
    })]));
    expect(report.score).not.toHaveProperty("severityCaps");
  });

  it("keeps the technical summary and no legal source when no curated non-necessary row exists", () => {
    const { run, report } = withoutNotice(capture({ browser: { cookies: [], webStorage: [], thirdPartyRequests: [], browserLoadComplete: true } }));

    expect(report.findings.filter(({ classification }) => classification === "legal")).toEqual([]);
    expect(report.legalConsequences).toEqual([]);
    expect(report.sources).toEqual([]);
    expect(run.sources).toEqual([]);
    // The reference capture has no CSP, so only the technical header finding is accredited.
    expect(report.summaryCode).toBe("accredited_findings");
  });

  it("does not accredit an unrecognized cookie even when the browser observed it", () => {
    const unrecognized = annotateBrowserObservationWithRecognition({
      observedAt: T,
      pageLoad: "complete",
      cookies: [{ name: "lang", domain: SITE, secure: true, httpOnly: false, sameSite: "lax", session: true, setBy: "unknown" }],
      webStorage: [], thirdPartyRequests: [],
    }, SITE, CATALOG);
    const { report } = withoutNotice(capture({ browser: unrecognized }));
    expect(report.findings.map(({ classification }) => classification)).not.toContain("legal");
    expect(report.summaryCode).not.toBe("confirmed_legal_violation");
  });

  it("keeps the technical finding in the same report as the legal one", () => {
    const { report } = withoutNotice(capture({
      browser: browserWithAnalyticsCookie(),
      tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "expired", hostnameMatch: "match" } },
    }));
    expect(report.findings.map(({ findingCode }) => findingCode).sort()).toEqual([
      "security_header_csp_absent", "tls_certificate_expired", "tracking_storage_before_choice",
    ]);
    expect(report.summaryCode).toBe("confirmed_legal_violation");
    expect(report.factGroups).toHaveLength(3);
  });
});

/** Browser facts of one checkpoint with no cookies and a complete load (no finding source). */
const CLEAN_BROWSER = { cookies: [], webStorage: [], thirdPartyRequests: [], browserLoadComplete: true } as const;

describe("assemblePublicAuditBaselineAggregateV2 con etapa de consentimiento (T5c, PR 1)", () => {
  function completeCapture(overrides: Partial<PublicAuditBaselineCaptureInputV2> = {}) {
    return capture({
      // Cabeceras completas: sin hallazgo técnico, el resumen debe ser el de auditoría completa.
      headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true } },
      browser: { ...CLEAN_BROWSER },
      browserAfterReject: { ...CLEAN_BROWSER, observedAt: T },
      ...overrides,
    } as Partial<PublicAuditBaselineCaptureInputV2>);
  }

  function withConsent(input: PublicAuditBaselineCaptureInputV2, consentStage: Parameters<typeof assemblePublicAuditBaselineAggregateV2>[0]["consentStage"]) {
    return assemblePublicAuditBaselineAggregateV2({
      capture: input, reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
      completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID, consentStage,
      consentNotice: NO_NOTICE, nonExemptCookiesBeforeChoice: false,
    });
  }

  it("has essential observation complete with transport, browser and a resolved consent stage, and a numeric score", () => {
    const { run, report, captureFacts } = withConsent(completeCapture(), { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" });

    // Luna fuera del MVP (informativa, peso cero): con la observación esencial completa el run es `complete`.
    expect(run.status).toBe("complete");
    expect(run.coverage).toMatchObject({ essentialObservationStatus: "complete", unobserved: [] });
    // CUB2 A3: la rama aceptar y retirar no se ejecuta en esta versión y no bloquea la captura observada (carga inicial y rechazo).
    expect(run.stages.find(({ stage }) => stage === "capture")).toEqual({ stage: "capture", state: "complete" });
    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({ stage: "consent", state: "complete" });
    expect(captureFacts.captureComplete).toBe(false);
    expect(report).toMatchObject({
      status: "complete",
      summaryCode: "audit_complete",
      consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" },
      score: { state: "scored" },
      coverage: {
        unobserved: [],
        essentialObservationStatus: "complete",
      },
    });
    expect(report.score.value).toEqual(expect.any(Number));
  });

  it("publishes the browser category of a failed consent observation instead of the generic motive", () => {
    const capture = completeCapture();
    const { run, report } = assemblePublicAuditBaselineAggregateV2({
      capture, reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z", completedAt: "2026-12-15T10:00:10.000Z",
      createId: randomUUID, consentStage: { status: "indeterminate", motive: "observation_failed" },
      consentObservationCause: "consent_browser_timeout",
    });

    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({
      stage: "consent", state: "incomplete", causeCode: "consent_browser_timeout",
    });
    expect(run.coverage.unobserved).toEqual([
      { controlId: "DS-CONSENT-01", stage: "consent", causeCode: "consent_browser_timeout" },
    ]);
    expect(report.coverage.unobserved).toEqual([
      { controlId: "DS-CONSENT-01", stage: "consent", causeCode: "consent_browser_timeout", diagnosticCode: "assessment_incomplete" },
    ]);
  });

  it("keeps the legacy consent cause when the failure has no browser category", () => {
    const { run } = assemblePublicAuditBaselineAggregateV2({
      capture: completeCapture(), reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
      completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID,
      consentStage: { status: "indeterminate", motive: "observation_failed" },
    });
    expect(run.coverage.unobserved).toEqual([
      { controlId: "DS-CONSENT-01", stage: "consent", causeCode: "consent_observation_failed" },
    ]);
  });

  it("keeps the report incomplete with the concrete consent motive when the stage is indeterminate", () => {
    const { run, report } = withConsent(completeCapture(), { status: "indeterminate", motive: "observation_failed" });

    expect(run.status).toBe("incomplete");
    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({
      stage: "consent", state: "incomplete", causeCode: "consent_observation_failed",
    });
    expect(run.coverage.unobserved).toEqual([
      { controlId: "DS-CONSENT-01", stage: "consent", causeCode: "consent_observation_failed" },
    ]);
    expect(report).toMatchObject({
      status: "incomplete",
      consentStage: { status: "indeterminate", motive: "observation_failed" },
      coverage: { essentialObservationStatus: "incomplete" },
    });
  });

  it("publishes the browser capture cause in the consent stage when the browser did not complete", () => {
    const { run, report } = withConsent(
      completeCapture({ browserAfterReject: undefined }),
      { status: "indeterminate", motive: "observation_failed" },
    );

    expect(run.stages.find(({ stage }) => stage === "capture")).toEqual({
      stage: "capture", state: "incomplete", causeCode: "capture_observation_incomplete",
    });
    expect(run.coverage.unobserved).toEqual([
      { controlId: "DS-CONSENT-01", stage: "consent", causeCode: "capture_observation_incomplete" },
    ]);
    expect(report.status).toBe("incomplete");
  });

  it("publishes the omitted assisted analysis with its own cause, never the capture cause", () => {
    const complete = withConsent(completeCapture(), { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" });
    expect(complete.run.status).toBe("complete");
    expect(complete.run.stages.find(({ stage }) => stage === "luna_analysis")).toEqual({
      stage: "luna_analysis", state: "skipped", causeCode: "assisted_analysis_not_available",
    });
    expect(complete.report.timeline.find(({ stage }) => stage === "luna_analysis")).toMatchObject({
      state: "skipped", causeCode: "assisted_analysis_not_available",
    });

    const incomplete = withConsent(completeCapture(), { status: "indeterminate", motive: "observation_failed" });
    expect(incomplete.run.stages.find(({ stage }) => stage === "luna_analysis")).toEqual({
      stage: "luna_analysis", state: "skipped", causeCode: "assisted_analysis_not_available",
    });
  });

  it("rejects a complete run whose incomplete capture stage declares no gap", () => {
    const { run, captureFacts } = withConsent(completeCapture(), { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" });
    expect(parsePublicAuditRunV2(run, { facts: captureFacts }).status).toBe("complete");
    const undeclared = {
      ...run,
      stages: run.stages.map((stage) => stage.stage === "capture"
        ? { stage: "capture" as const, state: "incomplete" as const, causeCode: "capture_observation_incomplete" }
        : stage),
    };
    expect(() => parsePublicAuditRunV2(undeclared, { facts: captureFacts })).toThrow("public_audit_run_v2_invalid");
  });

  it("does not require the reject step when the consent stage is not applicable (sin cookies no exentas ni control de rechazo)", () => {
    // El paso de rechazo devuelve `control_not_found`: no hay `browserAfterReject`. Sin cookies no exentas no hay nada que rechazar.
    const { run, report } = withConsent(completeCapture({ browserAfterReject: undefined }), { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" });

    expect(run).toMatchObject({ status: "complete" });
    expect(run.coverage).toMatchObject({
      essentialObservationStatus: "complete",
      unobserved: [],
    });
    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({ stage: "consent", state: "complete" });
    expect(run.consentStates.rejected).toBe("unavailable");
    expect(report).toMatchObject({
      status: "complete",
      consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" },
      // Sin medición sin cookies (P1) y sin nada que rechazar, Privacidad no se evalúa; Legal sí, con el aviso medido.
      score: { dimensions: { legal: { status: "scored", score: 100 }, privacy: { status: "not_evaluated" } } },
      coverage: {
        unobserved: [],
        essentialObservationStatus: "complete",
      },
    });
  });

  function concluded(consentStage: Parameters<typeof withConsent>[1]) {
    return assemblePublicAuditBaselineAggregateV2({
      capture: completeCapture({ browserAfterReject: undefined }), reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
      completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID, consentStage, rejectSearchLimitation: "consent_reject_option_not_located",
    });
  }

  it.each([
    { status: "applicable", motive: "cookie_policy_not_located" },
    { status: "indeterminate", motive: "unrecognized_undeclared" },
    { status: "indeterminate", motive: "unrecognized_declared_technical" },
    { status: "indeterminate", motive: "unrecognized_declared_tracking" },
  ] as const)("INC56: completes the observation when the reject search concluded ($motive)", (consentStage) => {
    const { run, report } = concluded(consentStage);

    expect(run.coverage.essentialObservationStatus).toBe("complete");
    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({ stage: "consent", state: "complete" });
    expect(run.consentStates.rejected).toBe("unavailable");
    expect(report.coverage.unobserved.map(({ controlId }) => controlId)).not.toContain("DS-CONSENT-01");
    expect(report.findings).toEqual([]);
    expect(report.limitations).toContain("consent_reject_option_not_located");
  });

  it("INC56: an uncatalogued technology does not leave the report incomplete when the rejected reading exists", () => {
    const { run } = withConsent(completeCapture(), { status: "indeterminate", motive: "unrecognized_undeclared" });

    expect(run.coverage.essentialObservationStatus).toBe("complete");
  });

  it("INC56: a failed consent observation stays incomplete even if the reject search concluded", () => {
    const { run } = concluded({ status: "indeterminate", motive: "observation_failed" });

    expect(run.coverage.essentialObservationStatus).toBe("incomplete");
  });

  it("keeps the reject step required when the consent stage is applicable without a reject observation", () => {
    const { run, report } = withConsent(
      completeCapture({ browserAfterReject: undefined }),
      { status: "applicable", motive: "unexempt_cookies_normal_flow" },
    );

    expect(run.coverage.essentialObservationStatus).toBe("incomplete");
    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({
      stage: "consent", state: "incomplete", causeCode: "capture_observation_incomplete",
    });
    expectNotFinal(report.score);
  });

  it("keeps a not applicable stage incomplete when the browser did not complete the observation", () => {
    const { run } = assemblePublicAuditBaselineAggregateV2({
      capture: completeCapture({ browserAfterReject: undefined }), reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
      completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID, captureCauseCode: "capture_timeout",
      consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" },
    });

    expect(run.coverage.essentialObservationStatus).toBe("incomplete");
    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({
      stage: "consent", state: "incomplete", causeCode: "capture_timeout",
    });
  });

  it("keeps the generic consent cause when no consent stage is supplied (flag off)", () => {
    const { run, report } = aggregate(completeCapture());

    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({
      stage: "consent", state: "incomplete", causeCode: "capture_observation_incomplete",
    });
    expect(report).not.toHaveProperty("consentStage");
    expect(report.status).toBe("incomplete");
  });

  // El consentimiento resuelto con un check determinista sin medir dejaba la observación esencial incompleta y la
  // cobertura sin ninguna entrada: el contrato la rechaza y el job acababa en `report_validation_failed`.
  it.each([
    ["dns", "dns_metadata_unavailable", "DS-DNS-01"],
    ["tls", "tls_metadata_unavailable", "DS-TLS-01"],
    ["headers", "headers_redirect_response_not_attributable", "DS-HDR-01"],
  ] as const)("declares the gap when consent is resolved but the %s check is unavailable", (source, cause, controlId) => {
    const { run, report } = withConsent(
      completeCapture({ [source]: { state: "unavailable", cause } }),
      { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" },
    );

    expect(run.coverage.essentialObservationStatus).toBe("incomplete");
    expect(run.coverage.unobserved).toContainEqual({ controlId, stage: "deterministic_checks", causeCode: cause });
    expect(report.coverage.unobserved).toContainEqual({
      controlId, stage: "deterministic_checks", causeCode: cause, diagnosticCode: "assessment_incomplete",
    });
    expectNotFinal(report.score);
  });

  // Combinación de CUB2 (limitación de ambigüedad del rechazo) y TYP (huecos deterministas): ambas deben convivir en el
  // mismo informe sin que una sustituya a la otra en `coverage.unobserved` ni en `limitations`.
  it("keeps both the reject ambiguity limitation and the deterministic gap when both apply", () => {
    const { run, report } = assemblePublicAuditBaselineAggregateV2({
      capture: completeCapture({ headers: { state: "unavailable", cause: "headers_redirect_response_not_attributable" } }),
      reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z", completedAt: "2026-12-15T10:00:10.000Z",
      createId: randomUUID, rejectAmbiguityLimitation: true,
      consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" },
    });

    expect(run.coverage.essentialObservationStatus).toBe("incomplete");
    expect(run.coverage.unobserved).toContainEqual({
      controlId: "DS-HDR-01", stage: "deterministic_checks", causeCode: "headers_redirect_response_not_attributable",
    });
    expect(report.limitations).toEqual(["accept_withdraw_not_executed_in_version", "consent_reject_control_ambiguous"]);
    expect(report.diagnostics.limitations).toContainEqual(
      { code: "consent_reject_control_ambiguous", scope: "control", controlId: "DS-CONSENT-01" },
    );
  });
});

describe("assemblePublicAuditBaselineAggregateV2 TLS obsoleto (corte 3b-3, hallazgo A)", () => {
  const withTls = (evidence: Record<string, boolean | string>) => capture({
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match", ...evidence } as never },
  });

  it("publishes one technical moderate finding when TLS 1.0 is accepted, listing the measured version in the TLS row", () => {
    const { run, report } = aggregate(withTls({ tls10Accepted: true, tls11Accepted: false }));

    const obsolete = report.findings.filter(({ findingCode }) => findingCode === "tls_obsolete_protocols_accepted");
    expect(obsolete).toEqual([expect.objectContaining({
      classification: "technical", severity: "moderate", certainty: "confirmed", legalBasisRefs: [], sourceRefs: [],
      acceptedVersions: ["TLS 1.0"],
    })]);
    const tlsRows = run.deterministicMeasurements.evidence.filter((row) => row.kind === "tls");
    expect(tlsRows.some((row) => (row as { tls10Accepted?: boolean }).tls10Accepted === true)).toBe(true);
  });

  it("publishes no obsolete finding when both obsolete versions are rejected, and keeps the TLS rows without the new keys when the probe did not run", () => {
    const rejected = aggregate(withTls({ tls10Accepted: false, tls11Accepted: false }));
    expect(rejected.report.findings.map(({ findingCode }) => findingCode)).not.toContain("tls_obsolete_protocols_accepted");

    const notMeasured = aggregate(withTls({}));
    expect(notMeasured.report.findings.map(({ findingCode }) => findingCode)).not.toContain("tls_obsolete_protocols_accepted");
    for (const row of notMeasured.run.deterministicMeasurements.evidence.filter((item) => item.kind === "tls")) {
      expect(row).not.toHaveProperty("tls10Accepted");
      expect(row).not.toHaveProperty("tls11Accepted");
    }
  });
});

describe("assemblePublicAuditBaselineAggregateV2: Transparencia", () => {
  const measurement = {
    measurementVersion: "public-audit-transparency-v1" as const,
    observedAt: T,
    signals: PUBLIC_AUDIT_TRANSPARENCY_SIGNAL_CODES_V1.map((code) => code === "TR-A1"
      ? { code, state: "detected" as const }
      : { code, state: "not_measured" as const }),
    declaration: null,
  };

  it("conecta la medición en el compositor sin tocar nota, cobertura ni evidencia", () => {
    const without = aggregate(capture());
    const withIt = aggregate(capture({ transparencyMeasurement: measurement }));

    expect(withIt.report.transparencyMeasurement).toEqual(measurement);
    expect(withIt.report.score).toEqual(without.report.score);
    expect(withIt.report.coverage).toEqual(without.report.coverage);
    expect(withIt.captureFacts).toEqual(without.captureFacts);
  });
});
