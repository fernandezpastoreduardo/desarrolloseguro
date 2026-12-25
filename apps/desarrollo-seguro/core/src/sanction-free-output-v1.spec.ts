import { describe, expect, it } from "vitest";
import { compareProviderDocumentation, type ProviderEvidenceSource, type ProviderLegalEvidence } from "./provider-documentation-contradictions.js";
import { parseLegalCookieFindings, parsePublicLegalCookieFindings, toPublicLegalCookieFindings, type LegalCookieFinding } from "./legal-cookie-findings.js";
import { parsePublicServiceComparison } from "./public-service-comparison.js";
import { toPublicServiceComparisonWithoutSanctions } from "./sanction-free-output-v1.js";

const LAW_URL = "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758";

const storedFinding: LegalCookieFinding = {
  ruleId: "lssi-cookie-no-prior-consent-v1",
  ruleVersion: "1.0.0",
  status: "accredited",
  title: "Cookies no exentas instaladas antes de la elección",
  description: "Se acreditó la instalación de cookies no exentas antes de una elección del usuario.",
  jurisdiction: "ES",
  articles: [
    { law: "LSSI", article: "22.2", url: LAW_URL },
    { law: "LSSI", article: "38.4.g", url: LAW_URL },
    { law: "LSSI", article: "39.1.c", url: LAW_URL },
    { law: "LSSI", article: "43.1", url: LAW_URL },
  ],
  infringementClass: "minor",
  sanction: { type: "statutory_maximum", currency: "EUR", maximum: 30000 },
  authority: "Agencia Española de Protección de Datos",
  evidence: [{
    flow: "initial",
    phase: "before_choice",
    capturedAtMs: 1,
    cookieName: "_ga",
    cookieDomain: "example.com",
    provider: "Analítica",
    purpose: "Medición",
    attributionRuleId: "rule-1",
    correlatedRequestHosts: ["example.com"],
  }],
  evidenceComplete: true,
};

function source(sourceId: string, documentKind: ProviderEvidenceSource["documentKind"], sourceKind: ProviderEvidenceSource["sourceKind"], url: string, excerpt: string): ProviderEvidenceSource {
  return { sourceId, version: "scan-2026-11-24", title: sourceId, url, capturedAt: "2026-11-24T03:00:00Z", excerpt, documentKind, sourceKind };
}

const siteSource = source("audited-privacy-policy", "privacy", "audited_site", "https://audited.example/privacy?lang=es",
  "El responsable no comunica datos personales a proveedores externos.");
const providerSource = source("vendor-data-controls", "service", "provider_official", "https://vendor.example/privacy/data-controls",
  "The API provider receives prompts and responses for abuse monitoring.");

function legalEvidence(): ProviderLegalEvidence {
  const personalData = source("observed-personal-data-category", "technical-evidence", "auditor_observation", "https://audited.example/privacy",
    "El flujo incluye la dirección de correo electrónico asociada a una cuenta.");
  const controller = source("controller-declaration", "privacy", "audited_site", "https://audited.example/privacy",
    "La entidad auditada se identifica como responsable del tratamiento.");
  const jurisdiction = source("spanish-jurisdiction-evidence", "legal", "audited_site", "https://audited.example/legal",
    "El servicio se ofrece a personas usuarias en España.");
  const origin = source("collection-origin", "privacy", "audited_site", "https://audited.example/privacy",
    "La persona facilita directamente sus datos al registrarse.");
  return {
    dataOrigin: { value: "obtained_from_subject", evidence: [origin] },
    elements: {
      site_denies_or_omits_recipient: { status: "satisfied", evidence: [siteSource] },
      provider_receives_matching_data: { status: "satisfied", evidence: [providerSource] },
      personal_data_in_flow: { status: "satisfied", evidence: [personalData] },
      audited_entity_is_controller: { status: "satisfied", evidence: [controller] },
      data_origin_is_established: { status: "satisfied", evidence: [origin] },
      aepd_jurisdiction_is_established: { status: "satisfied", evidence: [jurisdiction] },
    },
  } as ProviderLegalEvidence;
}

describe("salida pública sin cuantías ni clasificación sancionadora (AMT2)", () => {
  it("parses the stored shape, which still requires the full sanction fields", () => {
    expect(parseLegalCookieFindings([storedFinding])).not.toBeNull();
  });

  it("serves only the 22.2 duty article and drops sanction, classification and sanction articles", () => {
    const [publicFinding] = toPublicLegalCookieFindings([storedFinding]);
    const serialized = JSON.stringify(publicFinding);

    expect(publicFinding!.articles.map(({ article }) => article)).toEqual(["22.2"]);
    expect(publicFinding).not.toHaveProperty("sanction");
    expect(publicFinding).not.toHaveProperty("infringementClass");
    // Provisiones y cuantías como valores completos: «39.1» dentro de una marca de tiempo (…:39.152Z) no cuenta.
    expect(serialized).not.toMatch(/(?<![\d.])(?:38\.4|39\.1|43\.1)(?!\d)|(?<![\d.,])30000(?!\d)|statutory_maximum|infringementClass/u);
  });

  it("keeps the accreditation facts, the authority and the evidence", () => {
    const [publicFinding] = toPublicLegalCookieFindings([storedFinding]);

    expect(publicFinding).toMatchObject({
      ruleId: storedFinding.ruleId,
      status: "accredited",
      title: storedFinding.title,
      authority: "Agencia Española de Protección de Datos",
      evidence: storedFinding.evidence,
      evidenceComplete: true,
    });
  });

  it("validates the public shape and rejects any output that still carries sanction data", () => {
    const [publicFinding] = toPublicLegalCookieFindings([storedFinding]);

    expect(parsePublicLegalCookieFindings([publicFinding])).not.toBeNull();
    expect(parsePublicLegalCookieFindings([storedFinding])).toBeNull();
    expect(parsePublicLegalCookieFindings([{ ...publicFinding, sanction: storedFinding.sanction }])).toBeNull();
    expect(parsePublicLegalCookieFindings([{
      ...publicFinding,
      articles: [...publicFinding!.articles, { law: "LSSI", article: "38.4.g", url: LAW_URL }],
    }])).toBeNull();
  });

  it("removes sanction scale, classification and GDPR art. 83/84 from a real confirmed contradiction, and validates the public form", () => {
    const stored = compareProviderDocumentation({
      providerId: "openai-api",
      sourceStatus: "located",
      siteStatements: [{ factId: "provider_receives_personal_data", value: false, basis: "explicit_claim", source: siteSource }],
      providerFacts: [{ factId: "provider_receives_personal_data", value: true, source: providerSource }],
      legalEvidence: legalEvidence(),
    });
    expect(stored?.comparisons[0]?.legalFinding).toBeDefined();
    const storedComparison = { policyVersion: "public-service-comparison-v1", status: "fail", reasonCode: "provider_documentation_contradiction", items: [], providerDocumentation: [stored] };
    const parsed = parsePublicServiceComparison(storedComparison);
    expect(parsed).not.toBeNull();

    const output = toPublicServiceComparisonWithoutSanctions(parsed!);
    const serialized = JSON.stringify(output);

    expect(serialized).not.toMatch(/sanction|nationalClassification|"classification"|20000000|83\(5\)|"percentage"/u);
    expect(output.providerDocumentation?.[0]?.comparisons[0]?.legalFinding?.articles.every((article) => !/^8[34](?!\d)/u.test(article))).toBe(true);
    expect(parsePublicServiceComparison(output)).toBeNull();
    expect(parsePublicServiceComparison(output, { publicOutput: true })).not.toBeNull();
  });
});
