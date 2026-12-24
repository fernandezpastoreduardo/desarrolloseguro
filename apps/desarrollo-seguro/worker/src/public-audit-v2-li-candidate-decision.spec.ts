import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS } from "./public-audit-v2-li-options-fact.js";
import { PUBLIC_AUDIT_V2_LI_CANDIDATE_TEXT } from "./public-audit-v2-li-candidate-text.js";
import { decidePublicAuditV2LiCandidate } from "./public-audit-v2-li-candidate-decision.js";
import type {
  PublicAuditV2LiCandidateOption,
  PublicAuditV2LiCandidateReason,
} from "./public-audit-v2-li-candidate-types.js";
import { createTechCatalog, type TechCatalog } from "./public-audit-v2-tech-catalog.js";
import { TECH_CATALOG_SEED_BUILD } from "./public-audit-v2-tech-catalog-seed.js";
import { PUBLIC_AUDIT_V2_TECH_CATALOG_VERSION } from "./public-audit-v2-tech-catalog-version.js";
import type { TechCatalogEntry } from "./public-audit-v2-tech-catalog-types.js";

/* Catálogo de prueba: cuatro tecnologías de dos proveedores, una de medición y una de comprobación. */

function entry(overrides: Partial<TechCatalogEntry> & Pick<TechCatalogEntry, "providerId" | "product">): TechCatalogEntry {
  return {
    storage: { type: "cookie", names: [`_${overrides.providerId}`] },
    scope: "third_party",
    hostnames: [`collect.${overrides.providerId}.test`],
    endpoints: [{ hostname: `collect.${overrides.providerId}.test`, pathPrefix: "/collect" }],
    purpose: "individualized_tracking",
    purposeDescription: "Seguimiento individualizado de prueba.",
    tcf: { vendorId: null, purposeIds: [] },
    primarySourceUrl: "https://docs.example.test/cookies",
    legalBasis: "No declarado en la fuente primaria.",
    exceptions: [],
    reviewedAt: "2026-12-19",
    ruleVersion: "tech-catalog-rule-v1",
    confidence: "high",
    ...overrides,
  };
}

const testEntries: TechCatalogEntry[] = [
  entry({
    providerId: "provider-a",
    product: "Provider A Tracker",
    storage: { type: "cookie", names: ["_pa", "_pa_*"] },
    hostnames: ["collect.provider-a.test"],
    endpoints: [{ hostname: "collect.provider-a.test", pathPrefix: "/collect" }],
  }),
  entry({
    providerId: "provider-b",
    product: "Provider B Tracker",
    storage: { type: "local_storage", names: ["pb_id"] },
    hostnames: ["track.provider-b.test"],
    endpoints: [{ hostname: "track.provider-b.test", pathPrefix: "/track" }],
  }),
  entry({
    providerId: "provider-a",
    product: "Provider A Measure",
    storage: { type: "cookie", names: ["_pam"] },
    hostnames: ["m.provider-a.test"],
    endpoints: [{ hostname: "m.provider-a.test", pathPrefix: "/m" }],
    purpose: "audience_measurement",
  }),
  entry({
    providerId: "provider-m",
    product: "Provider M Measure",
    storage: { type: "cookie", names: ["_pm"] },
    hostnames: ["m.provider-m.test"],
    endpoints: [{ hostname: "m.provider-m.test", pathPrefix: "/m" }],
    purpose: "audience_measurement",
  }),
  entry({
    providerId: "provider-c",
    product: "Provider C Check",
    storage: { type: "cookie", names: ["_pcheck"] },
    hostnames: ["check.provider-c.test"],
    endpoints: [{ hostname: "check.provider-c.test", pathPrefix: "/check" }],
    purpose: "technical_check",
  }),
];

function buildCatalog(entries: TechCatalogEntry[]): TechCatalog {
  const built = createTechCatalog(entries);
  if (!built.ok) throw new Error("catálogo de prueba inválido");
  return built.catalog;
}

const catalog = buildCatalog(testEntries);

function option(providerId: string | null, purpose: PublicAuditV2LiCandidateOption["purpose"], state: "active" | "inactive" = "active"): PublicAuditV2LiCandidateOption {
  return { semantics: "direct", state, providerId, purpose };
}

function measured(...options: PublicAuditV2LiCandidateOption[]) {
  return { status: "measured" as const, options };
}

function tech(storage: { type: "cookie" | "local_storage" | "session_storage"; name: string }[] = [], requests: { hostname: string; pathname: string }[] = []) {
  return { status: "measured" as const, storage, requests };
}

function context(contextId: string, options = measured(option("provider-a", "individualized_tracking")), techActivity = tech([{ type: "cookie", name: "_pa" }])) {
  return { contextId, cleanContext: true, options, techActivity };
}

/** Caso positivo: en ambos contextos, opción LI activa de provider-a y actividad de provider-a. */
function positiveInput() {
  return { contexts: [context("ctx-1"), context("ctx-2")] };
}

function expectNotCandidate(decision: ReturnType<typeof decidePublicAuditV2LiCandidate>, reason: PublicAuditV2LiCandidateReason, lowerLevel: "separate_facts" | "not_evaluable") {
  expect(decision).toEqual({ status: "not_candidate", reason, lowerLevel });
}

describe("decidePublicAuditV2LiCandidate (pieza D, parte pura)", () => {
  it("D1: candidato con proveedor, finalidad y texto aprobados cuando ambos contextos coinciden", () => {
    const decision = decidePublicAuditV2LiCandidate(positiveInput(), catalog);
    expect(decision).toEqual({
      status: "candidate",
      providerId: "provider-a",
      purpose: "individualized_tracking",
      blockTitle: PUBLIC_AUDIT_V2_LI_APPROVED_TEXTS.blockTitle,
      text: PUBLIC_AUDIT_V2_LI_CANDIDATE_TEXT,
      catalogVersion: PUBLIC_AUDIT_V2_TECH_CATALOG_VERSION,
    });
  });

  it("D1: funciona con el catálogo semilla real (Google Analytics) en ambos contextos", () => {
    if (!TECH_CATALOG_SEED_BUILD.ok) throw new Error("semilla inválida");
    const gaContext = (id: string) =>
      context(
        id,
        measured(option("google-analytics", "individualized_tracking")),
        tech([{ type: "cookie", name: "_ga" }], [{ hostname: "www.google-analytics.com", pathname: "/j/collect" }]),
      );
    const decision = decidePublicAuditV2LiCandidate({ contexts: [gaContext("ga-1"), gaContext("ga-2")] }, TECH_CATALOG_SEED_BUILD.catalog);
    expect(decision.status).toBe("candidate");
    if (decision.status === "candidate") expect(decision.providerId).toBe("google-analytics");
  });

  it("B2: una cookie _ga sin contexto de Google Analytics ni Google Tag no se reconoce: no hay candidato", () => {
    if (!TECH_CATALOG_SEED_BUILD.ok) throw new Error("semilla inválida");
    const gaCookieOnly = (id: string) =>
      context(id, measured(option("google-analytics", "individualized_tracking")), tech([{ type: "cookie", name: "_ga" }]));
    const decision = decidePublicAuditV2LiCandidate({ contexts: [gaCookieOnly("ga-1"), gaCookieOnly("ga-2")] }, TECH_CATALOG_SEED_BUILD.catalog);
    expectNotCandidate(decision, "no_catalogued_tracking", "separate_facts");
  });

  it("B2: Google Tag Manager (gtm.js) no confirma el contexto: la cookie _ga sigue sin reconocerse", () => {
    if (!TECH_CATALOG_SEED_BUILD.ok) throw new Error("semilla inválida");
    const gtmContext = (id: string) =>
      context(
        id,
        measured(option("google-analytics", "individualized_tracking")),
        tech([{ type: "cookie", name: "_ga" }], [{ hostname: "www.googletagmanager.com", pathname: "/gtm.js" }]),
      );
    const decision = decidePublicAuditV2LiCandidate({ contexts: [gtmContext("gtm-1"), gtmContext("gtm-2")] }, TECH_CATALOG_SEED_BUILD.catalog);
    expectNotCandidate(decision, "no_catalogued_tracking", "separate_facts");
  });

  it("B2: Google Tag (gtag/js) en el mismo contexto confirma la cookie _ga y hay candidato", () => {
    if (!TECH_CATALOG_SEED_BUILD.ok) throw new Error("semilla inválida");
    const gtagContext = (id: string) =>
      context(
        id,
        measured(option("google-analytics", "individualized_tracking")),
        tech([{ type: "cookie", name: "_ga" }], [{ hostname: "www.googletagmanager.com", pathname: "/gtag/js" }]),
      );
    const decision = decidePublicAuditV2LiCandidate({ contexts: [gtagContext("gtag-1"), gtagContext("gtag-2")] }, TECH_CATALOG_SEED_BUILD.catalog);
    expect(decision.status).toBe("candidate");
  });

  it("D2: un solo contexto con correspondencia no produce candidato y deja hechos separados", () => {
    const withoutLink = context("ctx-2", measured(option(null, null)), tech([]));
    const decision = decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), withoutLink] }, catalog);
    expectNotCandidate(decision, "no_catalogued_tracking", "separate_facts");
  });

  it("D2: un contexto con opción LI activa y sin actividad tecnológica no produce candidato", () => {
    const noActivity = context("ctx-2", measured(option("provider-a", "individualized_tracking")), tech([]));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), noActivity] }, catalog), "no_catalogued_tracking", "separate_facts");
  });

  it("proveedor distinto en un contexto: no hay candidato", () => {
    const otherProvider = context("ctx-2", measured(option("provider-b", "individualized_tracking")));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), otherProvider] }, catalog), "provider_or_purpose_mismatch", "separate_facts");
  });

  it("proveedor distinto entre contextos: no hay candidato aunque cada contexto esté vinculado", () => {
    const providerBContext = context("ctx-2", measured(option("provider-b", "individualized_tracking")), tech([{ type: "local_storage", name: "pb_id" }]));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), providerBContext] }, catalog), "pair_differs_between_contexts", "separate_facts");
  });

  it("finalidad distinta: la opción LI declara medición y la actividad es de seguimiento", () => {
    const measureOption = context("ctx-2", measured(option("provider-a", "audience_measurement")));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), measureOption] }, catalog), "provider_or_purpose_mismatch", "separate_facts");
  });

  it("finalidad de medición sin seguimiento individualizado: no es candidato", () => {
    const measureContext = (id: string) =>
      context(id, measured(option("provider-m", "audience_measurement")), tech([{ type: "cookie", name: "_pm" }]));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [measureContext("ctx-1"), measureContext("ctx-2")] }, catalog), "purpose_not_tracking", "separate_facts");
  });

  it("tecnología fuera de catálogo: no hay candidato", () => {
    const uncatalogued = context("ctx-2", measured(option("provider-a", "individualized_tracking")), tech([{ type: "cookie", name: "_otra" }]));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), uncatalogued] }, catalog), "no_catalogued_tracking", "separate_facts");
  });

  it("solo comprobación técnica catalogada: no forma correspondencia", () => {
    const checkOnly = context("ctx-2", measured(option("provider-c", "individualized_tracking")), tech([{ type: "cookie", name: "_pcheck" }]));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), checkOnly] }, catalog), "no_catalogued_tracking", "separate_facts");
  });

  it("dos proveedores de seguimiento en un contexto: no cruza", () => {
    const twoProviders = context("ctx-2", measured(option("provider-a", "individualized_tracking")), tech([{ type: "cookie", name: "_pa" }, { type: "local_storage", name: "pb_id" }]));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), twoProviders] }, catalog), "multiple_providers_in_context", "separate_facts");
  });

  it("dos finalidades de seguimiento del mismo proveedor en un contexto: no cruza", () => {
    const twoPurposes = context("ctx-2", measured(option("provider-a", "individualized_tracking")), tech([{ type: "cookie", name: "_pa" }, { type: "cookie", name: "_pam" }]));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), twoPurposes] }, catalog), "multiple_purposes_in_context", "separate_facts");
  });

  it("dos opciones LI activas de proveedores distintos: no se cruza ni se elige una", () => {
    const twoOptions = context("ctx-2", measured(option("provider-a", "individualized_tracking"), option("provider-b", "individualized_tracking")));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), twoOptions] }, catalog), "multiple_active_pairs", "separate_facts");
  });

  it("opción LI activa sin proveedor identificado bloquea el candidato", () => {
    const unlinked = context("ctx-2", measured(option("provider-a", "individualized_tracking"), option(null, null)));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), unlinked] }, catalog), "unlinked_active_option", "separate_facts");
  });

  it("opciones LI todas inactivas: no hay candidato", () => {
    const inactive = context("ctx-2", measured(option("provider-a", "individualized_tracking", "inactive")));
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), inactive] }, catalog), "no_active_linked_option", "separate_facts");
  });

  it("contexto no evaluable (panel no leído): no candidato y nivel no evaluable", () => {
    const unreadable = { ...context("ctx-2"), options: { status: "not_evaluable" as const, reason: "panel_not_found" as const } };
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), unreadable] }, catalog), "context_not_evaluable", "not_evaluable");
  });

  it("actividad tecnológica no evaluable: no candidato y nivel no evaluable", () => {
    const noActivity = { ...context("ctx-2"), techActivity: { status: "not_evaluable" as const, reason: "activity_unavailable" as const } };
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), noActivity] }, catalog), "context_not_evaluable", "not_evaluable");
  });

  it("contexto no limpio: no candidato y nivel no evaluable", () => {
    const dirty = { ...context("ctx-2"), cleanContext: false };
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("ctx-1"), dirty] }, catalog), "context_not_clean", "not_evaluable");
  });

  it("dos contextos con el mismo identificador no son independientes", () => {
    expectNotCandidate(decidePublicAuditV2LiCandidate({ contexts: [context("same"), context("same")] }, catalog), "contexts_not_independent", "not_evaluable");
  });

  it("coincidencia de catálogo ambigua: no evaluable, sin candidato", () => {
    const ambiguousCatalog = buildCatalog([
      testEntries[0],
      entry({
        providerId: "provider-z",
        product: "Provider Z Tracker",
        storage: { type: "cookie", names: ["_pa_x"] },
        hostnames: ["z.provider-z.test"],
        endpoints: [{ hostname: "z.provider-z.test", pathPrefix: "/z" }],
      }),
    ]);
    const decision = decidePublicAuditV2LiCandidate(
      { contexts: [context("ctx-1", measured(option("provider-a", "individualized_tracking")), tech([{ type: "cookie", name: "_pa_x" }])), context("ctx-2")] },
      ambiguousCatalog,
    );
    expectNotCandidate(decision, "catalog_match_ambiguous", "not_evaluable");
  });

  it("entradas inválidas: fail-closed, sin candidato y sin eco de los valores", () => {
    const secret = "VALOR-SECRETO-123";
    const invalidInputs: unknown[] = [
      null,
      "texto",
      { contexts: [positiveInput().contexts[0]] },
      { contexts: [positiveInput().contexts[0], positiveInput().contexts[1]], extra: secret },
      { contexts: [{ ...context("ctx-1"), cleanContext: "sí" }, context("ctx-2")] },
      { contexts: [{ ...context("ctx-1"), contextId: secret + " con espacios" }, context("ctx-2")] },
      { contexts: [context("ctx-1", measured(option("Provider A", "individualized_tracking"))), context("ctx-2")] },
      { contexts: [context("ctx-1", measured(option("provider-a", "tracking-invented" as never))), context("ctx-2")] },
      { contexts: [context("ctx-1", measured(option("provider-a", "individualized_tracking"))), context("ctx-2", measured(), tech([{ type: "cookie", name: secret + " x" }]))] },
      { contexts: [context("ctx-1", measured(option("provider-a", "individualized_tracking"))), context("ctx-2", measured(), { status: "measured", storage: [], requests: [{ hostname: "collect.provider-a.test", pathname: "/collect?cid=" + secret }] })] },
    ];
    for (const input of invalidInputs) {
      const decision = decidePublicAuditV2LiCandidate(input, catalog);
      expect(decision).toEqual({ status: "not_candidate", reason: "invalid_input", lowerLevel: "not_evaluable" });
      expect(JSON.stringify(decision)).not.toContain(secret);
    }
  });

  it("determinismo: la misma entrada da la misma decisión y no muta la entrada", () => {
    const input = positiveInput();
    const snapshot = JSON.stringify(input);
    const first = decidePublicAuditV2LiCandidate(input, catalog);
    const second = decidePublicAuditV2LiCandidate(input, catalog);
    expect(second).toEqual(first);
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it("el texto del candidato es el aprobado literal de la especificación y no contiene cifras", () => {
    const specText = readFileSync(
      new URL("../../../../agentic-guidelines/desarrollo-seguro/public-audit-v2-legitimate-interest-options.md", import.meta.url),
      "utf8",
    );
    expect(specText).toContain(PUBLIC_AUDIT_V2_LI_CANDIDATE_TEXT);
    expect(PUBLIC_AUDIT_V2_LI_CANDIDATE_TEXT).toBe(
      "Tras rechazar el consentimiento, se han observado opciones de interés legítimo activas asociadas a un proveedor y una finalidad de seguimiento para los que también se ha registrado actividad tecnológica. Esta coincidencia requiere una evaluación adicional de la relación entre las preferencias registradas y el tratamiento realizado. La observación no acredita por sí sola una infracción legal.",
    );
    expect(PUBLIC_AUDIT_V2_LI_CANDIDATE_TEXT).not.toMatch(/\d|€|euro/i);
  });
});
