import { describe, expect, it } from "vitest";
import {
  deriveSafeStatus,
  getRequiredEvidence,
  getSafeCheckLimitation,
  getSafeCheckSummary,
} from "./scan-check-result-policy.js";
import { DOMAIN_V5_PERFORMANCE_REQUIRED_EVIDENCE } from "./domain-v5-performance-ingestion-policy.js";
import type { SafeEvidenceValue } from "./scan-profile-contract-policy.js";

const completePerformanceEvidence: Record<string, SafeEvidenceValue> = {
  mobileFcpMs: 1_100,
  mobileSpeedIndexMs: 1_200,
  mobileScoreModelVersion: "lighthouse-13.6.0",
  mobileLcpMs: 1_300,
  mobileClsMilli: 1,
  mobileTbtMs: 100,
  mobileTtfbMs: 100,
  mobileTransferBytes: 120_000,
  mobileScore: 97,
  desktopFcpMs: 500,
  desktopLcpMs: 600,
  desktopClsMilli: 0,
  desktopTbtMs: 10,
  desktopTtfbMs: 20,
  desktopTransferBytes: 120_000,
  desktopScore: 100,
};

describe("scan check result policy", () => {
  it("keeps the existing required evidence by profile", () => {
    expect(getRequiredEvidence("domain-v5", "DS-QUAL-02")).toEqual(
      DOMAIN_V5_PERFORMANCE_REQUIRED_EVIDENCE,
    );
    expect(getRequiredEvidence("domain-v4", "DS-PRIV-05")).toEqual([
      "inspected",
      "cookieCount",
      "insecureCookieCount",
      "catalogMatchCount",
      "consentPromptDetected",
      "browserObservationComplete",
      "browserCookieCount",
      "browserInsecureCookieCount",
      "browserCatalogMatchCount",
    ]);
    expect(getRequiredEvidence("controls-v1", "DS-HDR-01")).toEqual([
      "hsts",
      "nosniff",
      "frameProtection",
      "referrerPolicy",
      "csp",
    ]);
  });

  it("keeps domain-v5 performance unknown until every required metric exists", () => {
    const partial = { ...completePerformanceEvidence };
    delete partial.mobileLcpMs;
    expect(deriveSafeStatus("domain-v5", "DS-QUAL-02", "GET", "pass", partial)).toBe(
      "unknown",
    );
    expect(
      deriveSafeStatus(
        "domain-v5",
        "DS-QUAL-02",
        "GET",
        "pass",
        completePerformanceEvidence,
      ),
    ).toBe("pass");
    expect(
      deriveSafeStatus(
        "domain-v5",
        "DS-QUAL-02",
        "GET",
        "fail",
        completePerformanceEvidence,
      ),
    ).toBe("fail");
  });

  it("preserves protocol-specific unknown precedence before the submitted status", () => {
    for (const status of ["pass", "fail", "not_applicable"]) {
      expect(
        deriveSafeStatus("domain-v5", "DS-HTTP-01", "HEAD", status, {
          statusCode: 405,
          redirectedToHttps: true,
          finalScheme: "https",
        }),
      ).toBe("unknown");
    }
    expect(
      deriveSafeStatus("domain-v3", "DS-HDR-01", "GET", "fail", {
        finalScheme: "http",
      }),
    ).toBe("unknown");
  });

  it("keeps submitted failure and not-applicable status behavior", () => {
    expect(
      deriveSafeStatus("controls-v1", "DS-DNS-01", "DNS", "fail", {}),
    ).toBe("fail");
    expect(
      deriveSafeStatus("controls-v1", "DS-DNS-01", "DNS", "not_applicable", {}),
    ).toBe("unknown");
    expect(
      deriveSafeStatus("controls-v1", "DS-DNS-01", "DNS", "pass", {
        addressClass: "public",
        aRecordCount: 1,
        aaaaRecordCount: 0,
      }),
    ).toBe("pass");
  });

  it("preserves the domain-v4 cookie and tracking precedence", () => {
    expect(
      deriveSafeStatus("domain-v4", "DS-PRIV-05", "GET", "pass", {
        catalogMatchCount: 1,
      }),
    ).toBe("fail");
    expect(
      deriveSafeStatus("domain-v4", "DS-PRIV-06", "GET", "pass", {
        browserKnownTrackingRequestCount: 1,
      }),
    ).toBe("fail");
    expect(
      deriveSafeStatus("domain-v4", "DS-PRIV-05", "GET", "pass", {
        inspected: true,
        cookieCount: 0,
        insecureCookieCount: 0,
        catalogMatchCount: 0,
        consentPromptDetected: false,
        browserObservationComplete: true,
        browserCookieCount: 0,
        browserInsecureCookieCount: 0,
        browserCatalogMatchCount: 0,
      }),
    ).toBe("pass");
  });

  it("keeps privacy, performance, and TLS summaries exact", () => {
    expect(
      getSafeCheckSummary("DS-QUAL-02", "unknown", {
        mobileDiagnosticCode: "required_measurement_missing",
        mobileMissingMetricsMask: 4,
        desktopDiagnosticCode: "browser_timeout",
        desktopMissingMetricsMask: 0,
      }),
    ).toBe(
      "Medición incompleta: Móvil: faltan LCP; Escritorio: se agotó el tiempo de espera del navegador.",
    );
    expect(
      getSafeCheckSummary("DS-QUAL-02", "fail", {
        responseTimeMs: 2_501,
        mobileDiagnosticCode: "browser_timeout",
        mobileMissingMetricsMask: 0,
      }),
    ).toBe(
      "Respuesta inicial: 2501 ms; supera el umbral de 2.500 ms. Medición incompleta: Móvil: se agotó el tiempo de espera del navegador.",
    );
    expect(
      getSafeCheckSummary("DS-PRIV-05", "fail", {
        browserObservationComplete: true,
        browserCookieCount: 1,
        browserCatalogMatchCount: 1,
        browserInsecureCookieCount: 0,
      }),
    ).toBe(
      "Antes de elegir, Chromium observó 1 cookie; 1 coincidía con cookies conocidas del catálogo y 0 carecían del atributo Secure.",
    );
    expect(
      getSafeCheckSummary("DS-TLS-01", "unknown", {
        probeErrorCode: "request_timeout",
      }),
    ).toBe(
      "El lector no pudo completar esta comprobación: se agotó el tiempo de espera.",
    );
    expect(
      getSafeCheckSummary("DS-PRIV-06", "fail", {
        browserObservationComplete: true,
        browserThirdPartyRequestCount: 3,
        browserKnownTrackingRequestCount: 1,
        browserBlockedTrackingRequestCount: 1,
        browserTrackingResponseCount: 0,
      }),
    ).toBe(
      "Antes de elegir, Chromium inició 3 solicitudes a terceros, incluidas 1 a rastreadores conocidos; se bloquearon 1 intento y 0 solicitudes recibieron respuesta.",
    );
    expect(
      getSafeCheckSummary("DS-TLS-02", "unknown", {
        tls10ProbeError: "request_timeout",
      }),
    ).toBe(
      "No se pudieron completar todas las pruebas de TLS. TLS 1.0: se agotó el tiempo de espera.",
    );
    expect(
      getSafeCheckSummary("DS-TLS-02", "unknown", {
        tls10Accepted: true,
      }),
    ).toBe(
      "No se pudieron determinar todas las versiones de TLS; faltan resultados de una o más pruebas.",
    );
  });

  it("keeps profile and domain-v4 privacy limitations exact", () => {
    const profileLimit =
      "Resultado limitado a las rutas públicas declaradas del perfil domain-v4.";
    expect(
      getSafeCheckLimitation("DS-PRIV-05", "domain-v4", {
        browserObservationComplete: false,
      }),
    ).toBe(profileLimit);
    expect(
      getSafeCheckLimitation("DS-PRIV-05", "domain-v4", {
        browserObservationComplete: true,
      }),
    ).toBe(
      "Cookies observadas por Chromium antes de elegir. La atribución a un servicio requiere coincidencia con el catálogo local y una solicitud del mismo flujo.",
    );
    expect(
      getSafeCheckLimitation("DS-PRIV-06", "domain-v4", {
        browserObservationComplete: true,
      }),
    ).toBe(
      "Una solicitud iniciada demuestra un intento; las bloqueadas por el auditor no demuestran transmisión de datos. El conteo de respuestas indica solicitudes que sí recibieron respuesta.",
    );
  });
});
