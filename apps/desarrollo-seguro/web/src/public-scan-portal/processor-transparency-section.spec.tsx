import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import {
  type PublicProcessorDisclosure,
  type PublicProcessorTransparencyAssessment,
  type PublicServiceComparison,
} from "./public-scan-contract.js";
import { ProcessorTransparencySection } from "./processor-transparency-section.js";

const disclosure = (overrides: Partial<PublicProcessorDisclosure> = {}): PublicProcessorDisclosure => ({
  providerId: "openai-api",
  displayName: "OpenAI",
  product: "API",
  disclosureStatus: "published",
  purpose: "Procesamiento de solicitudes de IA",
  policyUrl: "https://example.com/privacy#openai",
  declaredStatements: ["No se usa para entrenar modelos."],
  ...overrides,
});

const assessment = (
  processors: PublicProcessorDisclosure[] = [],
  hostname: "grumphya.com" | "desarrolloseguro.org" = "grumphya.com",
): PublicProcessorTransparencyAssessment => ({
  policyVersion: "processor-inventory-v1",
  status: "pass",
  reasonCode: "inventory_complete_and_disclosed",
  inventory: {
    policyVersion: "processor-inventory-v1",
    observedAt: "2026-11-29T10:00:00.000Z",
    validUntil: "2026-11-30T10:00:00.000Z",
    hostname,
    deploymentDigest: `sha256:${"a".repeat(64)}`,
    inventoryStatus: "complete",
    privacyPolicy: { url: `https://${hostname}/privacy`, revision: "test-v1" },
    processors,
    attestation: { verified: true, keyId: "test-release" },
  },
});

const comparison = (overrides: Partial<PublicServiceComparison> = {}): PublicServiceComparison => ({
  policyVersion: "public-service-comparison-v1",
  status: "pass",
  reasonCode: "services_disclosed",
  items: [],
  ...overrides,
});

describe("ProcessorTransparencySection", () => {
  afterEach(cleanup);

  it("shows the complete empty inventory and the owner from its attestation", () => {
    render(<ProcessorTransparencySection
      assessment={assessment([], "desarrolloseguro.org")}
      comparison={null}
      observedDomains={[]}
    />);

    expect(screen.getByRole("heading", { name: "Servicios externos utilizados por Desarrollo Seguro" })).toBeVisible();
    expect(screen.getByText("El inventario completo no encontró procesadores backend externos activos en el registro cubierto.")).toBeVisible();
  });

  it("shows a published purpose, statements and privacy policy link", async () => {
    const user = userEvent.setup();
    render(<ProcessorTransparencySection
      assessment={assessment([disclosure()])}
      comparison={null}
      observedDomains={[]}
    />);

    const provider = screen.getByText("OpenAI").closest("details");
    expect(provider).not.toHaveAttribute("open");
    await user.click(within(provider!).getByText("OpenAI"));
    expect(screen.getByText("Propósito declarado:").parentElement).toHaveTextContent("Procesamiento de solicitudes de IA");
    expect(screen.getByText("Declaraciones de Grumphya:")).toBeVisible();
    expect(screen.getByText("No se usa para entrenar modelos.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Ver política de privacidad de Grumphya" }))
      .toHaveAttribute("href", "https://example.com/privacy#openai");
  });

  it("states when an active provider has no declared purpose or conditions", async () => {
    const user = userEvent.setup();
    render(<ProcessorTransparencySection
      assessment={assessment([disclosure({
        providerId: "sentry",
        displayName: "Sentry",
        disclosureStatus: "missing",
        purpose: undefined,
        policyUrl: undefined,
        declaredStatements: undefined,
      })])}
      comparison={null}
      observedDomains={[]}
    />);

    const provider = screen.getByText("Sentry").closest("details");
    await user.click(within(provider!).getByText("Sentry"));
    expect(screen.getByText("Proveedor activo sin propósito ni condiciones declarados en la política.")).toBeVisible();
    expect(screen.queryByText("Propósito declarado:")).toBeNull();
  });

  it("groups provider aliases and product names without case duplicates", () => {
    render(<ProcessorTransparencySection
      assessment={assessment([
        disclosure({ product: "API" }),
        disclosure({ providerId: "openai", product: "api", purpose: "Otro texto de producto" }),
        disclosure({ providerId: "openai-api", product: "Responses API", purpose: "Otro texto de producto" }),
      ])}
      comparison={null}
      observedDomains={[]}
    />);

    expect(document.querySelectorAll(".ds-portal__processor-list > li")).toHaveLength(1);
    expect(screen.getByText("OpenAI").closest("summary")).toHaveTextContent("(API, Responses API)");
  });

  it("embeds the provider comparison and its documentation within the matching disclosure", async () => {
    const user = userEvent.setup();
    render(<ProcessorTransparencySection
      assessment={assessment([], "desarrolloseguro.org")}
      comparison={comparison({
        items: [{ providerId: "google-analytics", observation: "observed", observedDomains: ["www.google-analytics.com"], declaredPurposes: [] }],
        providerDocumentation: [{ providerId: "google-analytics", status: "source_not_located", comparisons: [] }],
      })}
      observedDomains={[]}
    />);

    const provider = screen.getByText("Google Analytics").closest("details");
    await user.click(within(provider!).getByText("Google Analytics"));
    expect(within(provider!).getByText("Servicio observado · sin finalidad declarada")).toBeVisible();
    expect(within(provider!).getByText(/No se localizó documentación oficial/u)).toBeVisible();
    expect(within(provider!).queryByRole("heading", { name: "Servicios externos detectados" })).toBeNull();
  });

  it("keeps comparison context and unclassified observed domains in the evidence disclosure", async () => {
    const user = userEvent.setup();
    render(<ProcessorTransparencySection
      assessment={assessment()}
      comparison={comparison({ status: "fail", reasonCode: "observed_service_undisclosed" })}
      observedDomains={["metrics.example.net"]}
      catalogVersion="2026-11"
    />);

    const evidence = screen.getByText("Cómo se revisa la información").closest("details");
    await user.click(within(evidence!).getByText("Cómo se revisa la información"));
    expect(within(evidence!).getByText("Incumplimiento observado: se detectó un servicio externo sin información pública del sitio que identifique su finalidad.")).toBeVisible();
    expect(within(evidence!).getByText("metrics.example.net")).toBeVisible();
    expect(within(evidence!).getByText(/Versión del catálogo oficial aplicado/u)).toHaveTextContent("2026-11");
  });

  it("preserves the existing Grumphya fallback when the attested inventory is absent", () => {
    const noInventoryAssessment = { ...assessment(), inventory: null };
    render(<ProcessorTransparencySection
      assessment={noInventoryAssessment}
      comparison={null}
      observedDomains={[]}
    />);

    expect(screen.getByRole("heading", { name: "Servicios externos utilizados por Grumphya" })).toBeVisible();
    expect(screen.queryByText("Cómo se revisa la información")).toBeNull();
  });
});
