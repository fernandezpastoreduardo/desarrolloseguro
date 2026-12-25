import {
  compareProviderDocumentation,
  toPublicLegalCookieFindings,
  toPublicServiceComparisonWithoutSanctions,
  type ProviderEvidenceSource,
  type ProviderLegalEvidence,
} from "@desarrolloseguro/core";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PublicServiceComparisonSection } from "./public-service-comparison-section.js";
import { PUBLIC_REPORT } from "./public-scan-portal.fixtures.js";
import { isPublicReport } from "./public-scan-report-policy.js";

const LAW_URL = "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758";

function source(
  sourceId: string,
  documentKind: ProviderEvidenceSource["documentKind"],
  sourceKind: ProviderEvidenceSource["sourceKind"],
  url: string,
  excerpt: string,
): ProviderEvidenceSource {
  return { sourceId, version: "scan-2026-11-24", title: sourceId, url, capturedAt: "2026-11-24T03:00:00Z", excerpt, documentKind, sourceKind };
}

const siteSource = source("audited-privacy-policy", "privacy", "audited_site", "https://audited.example/privacy?lang=es",
  "El responsable no comunica datos personales a proveedores externos.");
const providerSource = source("vendor-data-controls", "service", "provider_official", "https://vendor.example/privacy/data-controls",
  "The API provider receives prompts and responses for abuse monitoring.");
const origin = source("collection-origin", "privacy", "audited_site", "https://audited.example/privacy",
  "La persona facilita directamente sus datos al registrarse.");
const satisfied = (evidence: ProviderEvidenceSource) => ({ status: "satisfied" as const, evidence: [evidence] });

const legalEvidence: ProviderLegalEvidence = {
  dataOrigin: { value: "obtained_from_subject", evidence: [origin] },
  elements: {
    site_denies_or_omits_recipient: satisfied(siteSource),
    provider_receives_matching_data: satisfied(providerSource),
    personal_data_in_flow: satisfied(source("observed-personal-data-category", "technical-evidence", "auditor_observation",
      "https://audited.example/privacy", "El flujo incluye la dirección de correo electrónico asociada a una cuenta.")),
    audited_entity_is_controller: satisfied(source("controller-declaration", "privacy", "audited_site",
      "https://audited.example/privacy", "La entidad auditada se identifica como responsable del tratamiento.")),
    data_origin_is_established: satisfied(origin),
    aepd_jurisdiction_is_established: satisfied(source("spanish-jurisdiction-evidence", "legal", "audited_site",
      "https://audited.example/legal", "El servicio se ofrece a personas usuarias en España.")),
  },
};

// Informe V1 tal como quedó guardado: con cuantía, clasificación y artículos sancionadores.
const storedCookieFinding = {
  ruleId: "lssi-cookie-no-prior-consent-v1" as const,
  ruleVersion: "1.0.0" as const,
  status: "accredited" as const,
  title: "Cookie no esencial antes del consentimiento",
  description: "Se observó una cookie de analítica antes de que se eligiera una opción.",
  jurisdiction: "ES" as const,
  articles: (["22.2", "38.4.g", "39.1.c", "43.1"] as const).map((article) => ({ law: "LSSI" as const, article, url: LAW_URL })),
  infringementClass: "minor" as const,
  sanction: { type: "statutory_maximum" as const, currency: "EUR" as const, maximum: 30000 as const },
  authority: "Agencia Española de Protección de Datos" as const,
  evidence: [{
    flow: "initial" as const,
    phase: "before_choice" as const,
    capturedAtMs: 1,
    cookieName: "_ga",
    cookieDomain: "example.com",
    provider: "Google Analytics",
    purpose: "Analítica de uso.",
    attributionRuleId: "google-analytics-cookie-ga-v1",
    correlatedRequestHosts: ["www.googletagmanager.com"],
  }],
  evidenceComplete: true as const,
};

function storedReport() {
  const documentation = compareProviderDocumentation({
    providerId: "openai-api",
    sourceStatus: "located",
    siteStatements: [{ factId: "provider_receives_personal_data", value: false, basis: "explicit_claim", source: siteSource }],
    providerFacts: [{ factId: "provider_receives_personal_data", value: true, source: providerSource }],
    legalEvidence,
  });
  if (!documentation?.comparisons[0]?.legalFinding) throw new Error("el caso necesita un hallazgo legal guardado");
  return {
    ...PUBLIC_REPORT,
    profileVersion: "domain-v5",
    scannerVersion: "domain-v5-network-adapter-2",
    ethicsAssessment: { ...PUBLIC_REPORT.ethicsAssessment, policyVersion: "domain-ethics-v6" },
    verdict: "fail",
    globalAssessment: {
      ...PUBLIC_REPORT.globalAssessment,
      policyVersion: "mvp-global-v3",
      status: "scored",
      score: 0,
      legalViolationAccredited: true,
    },
    checks: PUBLIC_REPORT.checks.map((check) => ({ ...check, status: "fail" })),
    legalCookieFindings: [storedCookieFinding],
    publicServiceComparison: {
      policyVersion: "public-service-comparison-v1" as const,
      status: "fail" as const,
      reasonCode: "provider_documentation_contradiction" as const,
      items: [],
      providerDocumentation: [documentation],
    },
  };
}

describe("informe V1 guardado con cuantía y clasificación antiguas", () => {
  it("carga en la web con la forma que sirve la API, sin cuantía, clasificación ni artículos sancionadores", () => {
    const stored = storedReport();
    const served = {
      ...stored,
      legalCookieFindings: toPublicLegalCookieFindings(stored.legalCookieFindings),
      publicServiceComparison: toPublicServiceComparisonWithoutSanctions(stored.publicServiceComparison),
    };

    expect(isPublicReport(served)).toBe(true);
    const { container } = render(
      <PublicServiceComparisonSection comparison={served.publicServiceComparison as never} observedDomains={[]} />,
    );
    expect(container.textContent).toContain("contradicción documental confirmada");
    expect(container.textContent).not.toMatch(/sanci|multa|20\.000\.000|€|artículos [^.]*\b8[34]/iu);
  });
});
