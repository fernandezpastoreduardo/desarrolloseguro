import { describe, expect, it } from "vitest";
import { classifyDidomiSdkOrigin } from "./privacy-didomi-sdk-origin.js";

describe("classifyDidomiSdkOrigin", () => {
  it("un host de Didomi no es dominio propio", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "sdk.didomi.io", pageHost: "www.ejemplo.es" })).toBe("didomi_host");
    expect(classifyDidomiSdkOrigin({ sdkHost: "didomi.io", pageHost: "www.ejemplo.es" })).toBe("didomi_host");
  });

  it("un subdominio de la página es dominio propio", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "consent.ejemplo.es", pageHost: "www.ejemplo.es" })).toBe(
      "first_party_custom_domain",
    );
  });

  it("el propio host de la página cuenta como dominio propio", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "www.ejemplo.es", pageHost: "www.ejemplo.es" })).toBe(
      "first_party_custom_domain",
    );
  });

  it("un host de tercero es other", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "cdn.tercero.com", pageHost: "www.ejemplo.es" })).toBe("other");
  });

  it("un host con sufijo parecido no se confunde con un subdominio", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "evilejemplo.es", pageHost: "www.ejemplo.es" })).toBe("other");
    expect(classifyDidomiSdkOrigin({ sdkHost: "ejemplo.es.evil.com", pageHost: "www.ejemplo.es" })).toBe("other");
  });

  it("didomi.io con sufijo parecido no es host de Didomi", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "notdidomi.io", pageHost: "www.ejemplo.es" })).toBe("other");
  });

  it("host ausente o vacío es unknown, nunca otra clase", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: undefined, pageHost: "www.ejemplo.es" })).toBe("unknown");
    expect(classifyDidomiSdkOrigin({ sdkHost: "consent.ejemplo.es", pageHost: "  " })).toBe("unknown");
  });

  it("normaliza mayúsculas y punto final", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "Consent.Ejemplo.ES.", pageHost: "www.ejemplo.es" })).toBe(
      "first_party_custom_domain",
    );
  });
});
