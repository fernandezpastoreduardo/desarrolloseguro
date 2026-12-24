import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { type PublicServiceComparison } from "./public-scan-contract.js";
import {
  getPublicServiceComparisonSummary,
  PublicServiceComparisonSection,
} from "./public-service-comparison-section.js";

const comparison = (overrides: Partial<PublicServiceComparison> = {}): PublicServiceComparison => ({
  policyVersion: "public-service-comparison-v1",
  status: "pass",
  reasonCode: "services_disclosed",
  items: [],
  ...overrides,
});

describe("PublicServiceComparisonSection", () => {
  afterEach(cleanup);

  it("keeps a distinct summary for a missing public policy and the default passing state", () => {
    expect(getPublicServiceComparisonSummary(comparison({
      status: "unknown",
      reasonCode: "public_policy_missing",
    }))).toBe("No se encontró información pública suficiente para conocer y contrastar los servicios externos del sitio.");
    expect(getPublicServiceComparisonSummary(comparison())).toBe("Los servicios externos observados aparecen explicados por el sitio. Los servicios declarados que no se vieron durante esta revisión se muestran aparte y no se consideran actividad confirmada.");
  });

  it("presents unknown observations and domains without provider attribution separately", () => {
    render(<PublicServiceComparisonSection
      comparison={comparison({
        status: "unknown",
        reasonCode: "auditor_error",
        items: [{ providerId: "google-analytics", observation: "observed", observedDomains: ["www.google-analytics.com"], declaredPurposes: [] }],
      })}
      observedDomains={["www.google-analytics.com", "metrics.example.net"]}
      catalogVersion="2026-11"
    />);

    expect(screen.getByRole("heading", { name: "Servicios externos detectados" })).toBeVisible();
    expect(screen.getByText("La comparación de servicios sigue en revisión porque falló una comprobación técnica.")).toBeVisible();
    expect(screen.getByText("Servicio observado · declaración sin comprobar")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Otros dominios externos observados" })).toBeVisible();
    expect(screen.getByText("metrics.example.net")).toBeVisible();
    expect(screen.getByText("Versión del catálogo oficial aplicado:").parentElement).toHaveTextContent("2026-11");
  });

  it("shows accredited legal evidence and source documents for a confirmed contradiction, without a sanction scale (AMT1)", async () => {
    const user = userEvent.setup();
    render(<PublicServiceComparisonSection
      comparison={comparison({
        status: "fail",
        reasonCode: "provider_documentation_contradiction",
        providerDocumentation: [{
          providerId: "google-analytics",
          status: "contradiction_confirmed",
          comparisons: [{
            factId: "data-use",
            siteStatement: { title: "Declaración de privacidad", url: "https://example.com/privacy", excerpt: "No compartimos estos datos." },
            siteValue: false,
            providerFact: { title: "Condiciones de Google Analytics", url: "https://policies.google.com/privacy", excerpt: "Google puede utilizar los datos recibidos." },
            providerValue: true,
            relation: "opposes",
            legalFinding: {
              status: "infraccion_legal_acreditada",
              instrument: "RGPD",
              articles: ["5", "13"],
              authority: "AEPD",
              sanction: { alternatives: [{ type: "fixed_amount", amount: 20000, currency: "EUR" }] },
              officialSources: [{ sourceId: "rgpd", title: "Reglamento (UE) 2016/679", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj", issuer: "Unión Europea", version: "2016", checkedAt: "2026-11-01T00:00:00Z" }],
              supportingSources: {
                provider_receives_matching_data: [{ sourceId: "provider", title: "Política del proveedor", url: "https://policies.google.com/privacy", excerpt: "Datos recibidos." }],
              },
            },
          }],
        }],
      })}
      observedDomains={[]}
      catalogVersion={null}
    />);

    expect(screen.getByText("Se confirmó una contradicción entre lo que declara el sitio y la documentación oficial de un proveedor.")).toBeVisible();
    expect(screen.getByText("Incumplimiento legal acreditado")).toBeVisible();
    expect(screen.getByText(/RGPD, artículos 5, 13\. Organismo competente: AEPD/u)).toBeVisible();
    expect(screen.queryByText(/Escala sancionadora prevista|20\.000 EUR/u)).toBeNull();
    expect(screen.getByRole("link", { name: "Reglamento (UE) 2016/679" })).toHaveAttribute("href", "https://eur-lex.europa.eu/eli/reg/2016/679/oj");
    await user.click(screen.getByText("Fuentes de los elementos legales"));
    expect(screen.getByRole("link", { name: "Política del proveedor" })).toBeVisible();
  });

  it("distinguishes provider-documentation gaps without converting them to contradictions", () => {
    render(<PublicServiceComparisonSection
      comparison={comparison({
        providerDocumentation: [
          { providerId: "unknown-provider", status: "source_not_located", comparisons: [] },
          { providerId: "unavailable-provider", status: "source_unavailable", comparisons: [], sourceEvidence: [{ documentId: "privacy", title: "Privacidad", url: "https://example.net/privacy", status: "unavailable", sha256: null, checkedAt: "2026-11-01T00:00:00Z" }] },
          { providerId: "not-comparable-provider", status: "not_comparable", comparisons: [] },
        ],
      })}
      observedDomains={[]}
    />);

    expect(screen.getByText(/No se localizó documentación oficial/u)).toBeVisible();
    expect(screen.getByText(/no pudo recuperarse/u)).toBeVisible();
    expect(screen.getByText(/no se pudo comparar con una declaración explícita equivalente/u)).toBeVisible();
    expect(screen.queryByText("Incumplimiento legal acreditado")).toBeNull();
  });

  it("keeps the current embedded form without its own summary or heading", () => {
    render(<PublicServiceComparisonSection
      comparison={comparison({
        reasonCode: "observed_service_undisclosed",
        items: [{ providerId: "unknown-provider", observation: "declared", observedDomains: [], declaredPurposes: ["analytics"] }],
      })}
      observedDomains={[]}
      catalogVersion="2026-11"
      embedded
    />);

    const section = document.querySelector('[data-embedded="true"]');
    expect(section).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Servicios externos detectados" })).toBeNull();
    expect(screen.queryByText(/Incumplimiento observado/u)).toBeNull();
    expect(screen.getByText("Declarado · no observado en esta revisión")).toBeVisible();
  });
});
