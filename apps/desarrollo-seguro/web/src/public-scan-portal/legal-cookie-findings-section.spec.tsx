import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LegalCookieFindingsSection } from "./legal-cookie-findings-section.js";
import { type LegalCookieFinding } from "@desarrolloseguro/core/legal-cookie-findings";

const finding: LegalCookieFinding = {
  ruleId: "lssi-cookie-no-prior-consent-v1",
  ruleVersion: "1.0.0",
  status: "accredited",
  title: "Cookie no esencial antes del consentimiento",
  description: "Se observó una cookie de analítica antes de que se eligiera una opción.",
  jurisdiction: "ES",
  articles: ["22.2", "38.4.g", "39.1.c", "43.1"].map((article) => ({
    law: "LSSI",
    article: article as "22.2" | "38.4.g" | "39.1.c" | "43.1",
    url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758",
  })),
  infringementClass: "minor",
  sanction: { type: "statutory_maximum", currency: "EUR", maximum: 30_000 },
  authority: "Agencia Española de Protección de Datos",
  evidence: [{
    flow: "initial",
    phase: "before_choice",
    capturedAtMs: 250,
    cookieName: "_ga",
    cookieDomain: "example.net",
    provider: "Google Analytics",
    purpose: "analytics",
    attributionRuleId: "google-analytics-ga-v1",
    correlatedRequestHosts: ["www.google-analytics.com"],
    auditBlockedRequestHosts: ["region1.google-analytics.com"],
    corroborationPhase: "before_choice",
  }],
  evidenceComplete: true,
};

describe("LegalCookieFindingsSection", () => {
  afterEach(cleanup);

  it("presents the accredited finding, the duty precept, authority and observed facts, without fine or sanction articles (AMT1)", () => {
    render(<LegalCookieFindingsSection findings={[finding]} />);

    const section = screen.getByRole("region", { name: "Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro" });
    expect(within(section).getByRole("heading", { name: finding.title })).toBeVisible();
    expect(within(section).getAllByText(/LSSI, artículo 22\.2/u)[0]).toBeVisible();
    expect(within(section).getByText("Observación técnica")).toBeVisible();
    expect(within(section).getByText(finding.description)).toBeVisible();
    expect(within(section).queryByText("Infracción leve")).toBeNull();
    expect(within(section).getByText("Organismo competente")).toBeVisible();
    expect(within(section).getByText("Agencia Española de Protección de Datos")).toBeVisible();
    expect(within(section).queryByText("Multa legal máxima")).toBeNull();
    expect(within(section).queryByText(/Hasta 30\.000/u)).toBeNull();
    expect(section.textContent).not.toMatch(/(?<![\d.])(?:38\.4|39\.1|43\.1)(?!\d)/u);
    expect(within(section).getByText(/Cookie _ga en example\.net; Google Analytics, finalidad analytics; antes de elegir \(250 ms\)/u)).toBeVisible();
    expect(within(section).getByText(/bloqueada por el auditor antes de transmitirse/u)).toBeVisible();
    expect(within(section).getAllByRole("link")).toHaveLength(1);
    expect(within(section).getAllByRole("link", { name: "LSSI, artículo 22.2" })[0]).toHaveAttribute(
      "href",
      "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758",
    );
  });

  it("keeps provider corroboration distinct from requests blocked by the auditor", () => {
    const corroborated = {
      ...finding,
      ruleId: "lssi-cookie-after-rejection-v1" as const,
      evidence: [{
        ...finding.evidence[0],
        flow: "reject" as const,
        phase: "after_choice" as const,
        corroborationPhase: "before_choice" as const,
        auditBlockedRequestHosts: [],
      }],
    };
    render(<LegalCookieFindingsSection findings={[corroborated]} />);

    expect(screen.getByText(/después de rechazar \(250 ms\)/u)).toBeVisible();
    expect(screen.getByText(/Atribución del proveedor corroborada por una solicitud de la misma cookie antes de elegir/u)).toBeVisible();
    expect(screen.queryByText(/bloqueada por el auditor/u)).not.toBeInTheDocument();
  });

  it("identifies a cookie observed after dismissing an informational notice without labeling it consent", () => {
    const noticeFinding = {
      ...finding,
      evidence: [{
        ...finding.evidence[0]!,
        flow: "information_notice" as const,
        phase: "after_choice" as const,
        correlatedRequestHosts: [],
        auditBlockedRequestHosts: [],
        corroborationPhase: undefined,
      }],
    };
    render(<LegalCookieFindingsSection findings={[noticeFinding]} />);

    expect(screen.getByText(/después de cerrar el aviso con «Entendido»/u)).toBeVisible();
    expect(screen.queryByText(/después de aceptar/u)).not.toBeInTheDocument();
  });
});
