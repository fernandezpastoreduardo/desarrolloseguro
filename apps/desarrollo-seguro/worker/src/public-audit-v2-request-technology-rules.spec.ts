import { describe, expect, it } from "vitest";
import { REQUEST_TECHNOLOGY_RULES } from "./public-audit-v2-identifier-purpose-rules-table.js";
import { classifyRequestTechnology, type RequestTechnologyInput } from "./public-audit-v2-request-technology-rules.js";

const INCONCLUSIVE_LITERAL = "Tecnología de analítica no identificada de forma concluyente.";
const MP_LITERAL = "Petición compatible con Google Analytics 4 Measurement Protocol observada en el endpoint documentado por Google.";
const GA = "google-analytics";
const collect = (overrides: Partial<RequestTechnologyInput> = {}): RequestTechnologyInput => ({
  providerId: GA,
  hostname: "www.google-analytics.com",
  pathname: "/collect",
  queryParams: [{ name: "cid", value: "123456789.1700000000" }],
  ...overrides,
});
/** Copia de prueba con la regla `/mp/collect` activada: en producción está inactiva (condiciones no verificadas). */
const WITH_MP_ACTIVE = REQUEST_TECHNOLOGY_RULES.map((rule) => (rule.pathPrefix === "/mp/collect" ? { ...rule, active: true } : rule));
const MP = { pathname: "/mp/collect", queryParams: [{ name: "measurement_id", value: "G-ABC123XYZ" }] };

describe("tabla de tecnología por petición (producción)", () => {
  it("keeps /mp/collect inactive and never lists /g/collect", () => {
    const mp = REQUEST_TECHNOLOGY_RULES.find((rule) => rule.pathPrefix === "/mp/collect");
    expect(mp?.active).toBe(false);
    expect(REQUEST_TECHNOLOGY_RULES.some((rule) => rule.pathPrefix === "/g/collect")).toBe(false);
  });
});

describe("classifyRequestTechnology: /collect con cid (inconclusiva)", () => {
  it("registers the inconclusive literal for a cid on the official host, without attributing a provider", () => {
    expect(classifyRequestTechnology(collect())).toEqual({ level: "inconclusive", registration: INCONCLUSIVE_LITERAL });
  });

  it("accepts the regional analytics host and an uppercase parameter name", () => {
    expect(classifyRequestTechnology(collect({ hostname: "analytics.google.com", queryParams: [{ name: "CID", value: "x" }] })))
      .toMatchObject({ level: "inconclusive" });
  });

  it("does not apply without cid, on a false host suffix, or on a path that only shares the prefix", () => {
    expect(classifyRequestTechnology(collect({ queryParams: [{ name: "uid", value: "x" }] }))).toBeNull();
    expect(classifyRequestTechnology(collect({ hostname: "evilgoogle-analytics.com" }))).toBeNull();
    expect(classifyRequestTechnology(collect({ pathname: "/collection" }))).toBeNull();
  });
});

describe("classifyRequestTechnology: /g/collect queda indeterminado", () => {
  it("returns null for /g/collect with cid (no active rule, no literal, no finding)", () => {
    expect(classifyRequestTechnology(collect({ pathname: "/g/collect" }))).toBeNull();
  });
});

describe("classifyRequestTechnology: /mp/collect", () => {
  it("returns null in production, where the rule is inactive, even with a valid measurement_id", () => {
    expect(classifyRequestTechnology({ providerId: GA, hostname: "www.google-analytics.com", ...MP })).toBeNull();
  });

  it("with the rule active, a documented request with measurement_id on an official host is probable technology", () => {
    expect(classifyRequestTechnology({ providerId: GA, hostname: "www.google-analytics.com", ...MP }, WITH_MP_ACTIVE))
      .toEqual({ level: "probable_technology", registration: MP_LITERAL });
  });

  it("with the rule active, the cid alone never suffices", () => {
    expect(classifyRequestTechnology(collect({ pathname: "/mp/collect" }), WITH_MP_ACTIVE)).toBeNull();
  });

  it("with the rule active, a missing or malformed measurement_id does not match", () => {
    expect(classifyRequestTechnology({ providerId: GA, hostname: "www.google-analytics.com", pathname: "/mp/collect", queryParams: [] }, WITH_MP_ACTIVE))
      .toBeNull();
    expect(classifyRequestTechnology({ providerId: GA, hostname: "www.google-analytics.com", pathname: "/mp/collect", queryParams: [{ name: "measurement_id", value: "UA-1234" }] }, WITH_MP_ACTIVE))
      .toBeNull();
  });

  it("with the rule active, another host, a longer path or another provider does not match", () => {
    expect(classifyRequestTechnology({ providerId: GA, hostname: "www.google.com", ...MP }, WITH_MP_ACTIVE)).toBeNull();
    expect(classifyRequestTechnology({ providerId: GA, hostname: "www.google-analytics.com", ...MP, pathname: "/mp/collectx" }, WITH_MP_ACTIVE))
      .toBeNull();
    expect(classifyRequestTechnology({ providerId: "other", hostname: "www.google-analytics.com", ...MP }, WITH_MP_ACTIVE)).toBeNull();
  });
});
