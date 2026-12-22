import { describe, expect, it } from "vitest";
import {
  TECHNOLOGY_TABLE_GENERAL_NOTE,
  buildProviderAttributionText,
  type ProviderAttributionEvidence,
} from "./privacy-tracker-attribution.js";

const PINTEREST_ADVERTISING = { referenceProvider: "Pinterest", referencePurpose: "advertising" } as const;
const GOOGLE_ANALYTICS = { referenceProvider: "Google Analytics", referencePurpose: "analytics" } as const;
const NO_PURPOSE = { referenceProvider: "Acme", referencePurpose: null } as const;

describe("buildProviderAttributionText (dictamen n.º 13, 5.c)", () => {
  it("name and domain coincidence: association with the reference catalog", () => {
    expect(buildProviderAttributionText(PINTEREST_ADVERTISING, "catalog_match")).toBe(
      "Tecnología asociada a Pinterest en el catálogo de referencia.",
    );
    expect(buildProviderAttributionText(GOOGLE_ANALYTICS, "catalog_match")).toBe(
      "Tecnología asociada a Google Analytics en el catálogo de referencia.",
    );
  });

  it("official documentation with advertising purpose: documented by provider with advertising purpose", () => {
    expect(buildProviderAttributionText(PINTEREST_ADVERTISING, "official_documentation")).toBe(
      "Tecnología documentada por Pinterest con finalidad publicitaria.",
    );
  });

  it("official documentation without advertising purpose: no publishable text", () => {
    expect(buildProviderAttributionText(GOOGLE_ANALYTICS, "official_documentation")).toBeNull();
    expect(buildProviderAttributionText(NO_PURPOSE, "official_documentation")).toBeNull();
  });

  it("technical identification: identified during the audit", () => {
    expect(buildProviderAttributionText(PINTEREST_ADVERTISING, "technical_identification")).toBe(
      "Tecnología de Pinterest identificada durante la auditoría.",
    );
  });

  it("observed communication: infrastructure identified for the provider", () => {
    expect(buildProviderAttributionText(PINTEREST_ADVERTISING, "observed_communication")).toBe(
      "Se ha observado una comunicación con infraestructura identificada de Pinterest.",
    );
  });

  it("observed transmission: does not name the provider, refers to the identified evidence", () => {
    expect(buildProviderAttributionText(PINTEREST_ADVERTISING, "observed_transmission")).toBe(
      "Se ha observado la transmisión de los datos identificados en la evidencia.",
    );
  });

  it("is pure: the same input gives the same output and does not mutate the source", () => {
    const source = { referenceProvider: "Pinterest", referencePurpose: "advertising" as const };
    const first = buildProviderAttributionText(source, "catalog_match");
    expect(buildProviderAttributionText(source, "catalog_match")).toBe(first);
    expect(source).toEqual({ referenceProvider: "Pinterest", referencePurpose: "advertising" });
  });
});

describe("proveedor de referencia vacío: sin texto de atribución", () => {
  const EVIDENCES: ProviderAttributionEvidence[] = [
    "catalog_match",
    "official_documentation",
    "technical_identification",
    "observed_communication",
    "observed_transmission",
  ];
  const EMPTY_PROVIDERS = ["", "   ", "\t\n"];

  it.each(
    EMPTY_PROVIDERS.flatMap((referenceProvider) =>
      EVIDENCES.map((evidence) => [referenceProvider, evidence] as const),
    ),
  )("proveedor %j con evidencia %s devuelve null", (referenceProvider, evidence) => {
    const source = { referenceProvider, referencePurpose: "advertising" } as const;
    expect(buildProviderAttributionText(source, evidence)).toBeNull();
  });
});

describe("TECHNOLOGY_TABLE_GENERAL_NOTE", () => {
  it("contains the general disclaimer of the dictamen, literally", () => {
    expect(TECHNOLOGY_TABLE_GENERAL_NOTE).toEqual([
      "La identificación de proveedores y finalidades de referencia se fundamenta en las coincidencias obtenidas mediante el catálogo de tecnologías de DesarrolloSeguro y sus fuentes documentales.",
      "Estas asociaciones no acreditan por sí solas la intervención efectiva del proveedor en la sesión analizada, la recepción de información por su parte ni la finalidad concreta con la que el titular del sitio utiliza la tecnología.",
    ]);
  });
});
