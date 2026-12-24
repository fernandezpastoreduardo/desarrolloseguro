import { describe, expect, it } from "vitest";
import { decidePublicAuditV2LiCandidate } from "./public-audit-v2-li-candidate-decision.js";
import type { PublicAuditV2LiCandidateOption, PublicAuditV2LiCandidateReason } from "./public-audit-v2-li-candidate-types.js";
import { createTechCatalog, type TechCatalog } from "./public-audit-v2-tech-catalog.js";
import { TECH_CATALOG_SEED_BUILD } from "./public-audit-v2-tech-catalog-seed.js";
import type { TechCatalogEntry } from "./public-audit-v2-tech-catalog-types.js";

/* Dictamen 35, punto 3: contexto directo (Google Analytics) y contexto auxiliar (Tag Manager / gtag.js), que solo
 * corrobora junto a la cookie observada. Catálogo de prueba con una entrada sin cookie y otra con cookie. */

function baseEntry(overrides: Partial<TechCatalogEntry> & Pick<TechCatalogEntry, "providerId" | "product">): TechCatalogEntry {
  return {
    storage: { type: "cookie", names: [] },
    scope: "third_party",
    hostnames: ["collect.example.test"],
    endpoints: [],
    purpose: "individualized_tracking",
    purposeDescription: "Seguimiento individualizado de prueba.",
    tcf: { vendorId: null, purposeIds: [] },
    primarySourceUrl: "https://docs.example.test/cookies",
    legalBasis: "No declarado en la fuente primaria.",
    exceptions: [],
    reviewedAt: "2026-12-24",
    ruleVersion: "tech-catalog-rule-v1",
    confidence: "high",
    ...overrides,
  };
}

const auxiliary = { hostname: "googletagmanager.com", pathPrefix: "/gtag/js", role: "auxiliary" as const };

const roleCatalog: TechCatalog = (() => {
  const built = createTechCatalog([
    baseEntry({
      providerId: "tagless-x",
      product: "Tagless X",
      hostnames: ["collect.tagless.test"],
      endpoints: [{ hostname: "collect.tagless.test", pathPrefix: "/collect" }],
      contextEvidence: [auxiliary],
    }),
    baseEntry({
      providerId: "tagged-x",
      product: "Tagged X",
      storage: { type: "cookie", names: ["_tl"] },
      hostnames: ["tagged.test"],
      contextEvidence: [auxiliary],
    }),
  ]);
  if (!built.ok) throw new Error("catálogo de prueba inválido");
  return built.catalog;
})();

function option(providerId: string): PublicAuditV2LiCandidateOption {
  return { semantics: "direct", state: "active", providerId, purpose: "individualized_tracking" };
}

function ctx(
  contextId: string,
  providerId: string,
  storage: { type: "cookie"; name: string }[],
  requests: { hostname: string; pathname: string }[],
) {
  return {
    contextId,
    cleanContext: true,
    options: { status: "measured" as const, options: [option(providerId)] },
    techActivity: { status: "measured" as const, storage, requests },
  };
}

function expectNotCandidate(
  decision: ReturnType<typeof decidePublicAuditV2LiCandidate>,
  reason: PublicAuditV2LiCandidateReason,
) {
  expect(decision).toEqual({ status: "not_candidate", reason, lowerLevel: "separate_facts" });
}

describe("dictamen 35 p.3: contexto auxiliar y directo", () => {
  it("auxiliar sin cookie observada: gtag/js junto a una entrada por endpoint no confirma", () => {
    const requests = [
      { hostname: "collect.tagless.test", pathname: "/collect" },
      { hostname: "www.googletagmanager.com", pathname: "/gtag/js" },
    ];
    const decision = decidePublicAuditV2LiCandidate(
      { contexts: [ctx("a-1", "tagless-x", [], requests), ctx("a-2", "tagless-x", [], requests)] },
      roleCatalog,
    );
    expectNotCandidate(decision, "no_catalogued_tracking");
  });

  it("auxiliar con cookie observada: gtag/js junto a la cookie de la entrada confirma", () => {
    const requests = [{ hostname: "www.googletagmanager.com", pathname: "/gtag/js" }];
    const decision = decidePublicAuditV2LiCandidate(
      {
        contexts: [
          ctx("b-1", "tagged-x", [{ type: "cookie", name: "_tl" }], requests),
          ctx("b-2", "tagged-x", [{ type: "cookie", name: "_tl" }], requests),
        ],
      },
      roleCatalog,
    );
    expect(decision.status).toBe("candidate");
    if (decision.status === "candidate") expect(decision.providerId).toBe("tagged-x");
  });

  it("host engañoso de Tag Manager (evilgoogletagmanager.com/gtag/js) no confirma", () => {
    const requests = [{ hostname: "evilgoogletagmanager.com", pathname: "/gtag/js" }];
    const decision = decidePublicAuditV2LiCandidate(
      {
        contexts: [
          ctx("c-1", "tagged-x", [{ type: "cookie", name: "_tl" }], requests),
          ctx("c-2", "tagged-x", [{ type: "cookie", name: "_tl" }], requests),
        ],
      },
      roleCatalog,
    );
    expectNotCandidate(decision, "no_catalogued_tracking");
  });

  it("host engañoso de GA (evilgoogle-analytics.com) no confirma la cookie _ga del catálogo real", () => {
    if (!TECH_CATALOG_SEED_BUILD.ok) throw new Error("semilla inválida");
    const requests = [{ hostname: "evilgoogle-analytics.com", pathname: "/j/collect" }];
    const gaCtx = (id: string) => ({
      contextId: id,
      cleanContext: true,
      options: { status: "measured" as const, options: [option("google-analytics")] },
      techActivity: { status: "measured" as const, storage: [{ type: "cookie" as const, name: "_ga" }], requests },
    });
    const decision = decidePublicAuditV2LiCandidate({ contexts: [gaCtx("d-1"), gaCtx("d-2")] }, TECH_CATALOG_SEED_BUILD.catalog);
    expectNotCandidate(decision, "no_catalogued_tracking");
  });

  it("directo: un subdominio válido de google-analytics.com confirma la cookie _ga", () => {
    if (!TECH_CATALOG_SEED_BUILD.ok) throw new Error("semilla inválida");
    const requests = [{ hostname: "region1.google-analytics.com", pathname: "/g/collect" }];
    const gaCtx = (id: string) => ({
      contextId: id,
      cleanContext: true,
      options: { status: "measured" as const, options: [option("google-analytics")] },
      techActivity: { status: "measured" as const, storage: [{ type: "cookie" as const, name: "_ga" }], requests },
    });
    const decision = decidePublicAuditV2LiCandidate({ contexts: [gaCtx("e-1"), gaCtx("e-2")] }, TECH_CATALOG_SEED_BUILD.catalog);
    expect(decision.status).toBe("candidate");
  });
});
