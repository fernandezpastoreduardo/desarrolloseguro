import { describe, expect, it } from "vitest";
import { getCauseLabel, getLimitationLabel } from "./public-audit-report-copy";

describe("causas claras de la respuesta del sitio", () => {
  it.each([
    "baseline_response_missing", "baseline_destination_unresolved", "baseline_destinations_diverged", "baseline_source_unavailable",
  ])("la causa %s tiene texto propio, no el genérico", (code) => {
    expect(getCauseLabel(code)).not.toBe("Causa técnica registrada.");
  });

  it.each([
    "site_response_timeout", "site_access_denied", "site_server_error", "site_redirect_loop", "site_homepage_not_html",
    "site_certificate_expired", "site_certificate_invalid", "site_without_ipv4", "site_connection_interrupted",
  ])("el límite %s tiene texto", (code) => {
    expect(getLimitationLabel(code as never)).toMatch(/\.$/u);
  });
});

describe("causas del sitio: literales del dictamen 52", () => {
  it.each([
    ["site_access_denied", "La respuesta observada denegó el acceso a la portada (401 o 403)."],
    ["site_certificate_expired", "El certificado presentado durante la observación estaba caducado."],
    ["site_homepage_not_html", "La respuesta observada no era una página web HTML; por ejemplo, era un PDF descargable."],
    ["site_response_timeout", "La portada no respondió dentro del tiempo previsto para esta observación."],
  ] as const)("%s", (code, literal) => {
    expect(getLimitationLabel(code)).toBe(literal);
  });
});
