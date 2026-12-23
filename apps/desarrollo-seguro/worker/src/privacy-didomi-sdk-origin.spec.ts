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

  it("con sufijo de dos etiquetas (co.uk) un tercero no es dominio propio", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "tercero.co.uk", pageHost: "www.empresa.co.uk" })).toBe("other");
    expect(classifyDidomiSdkOrigin({ sdkHost: "co.uk", pageHost: "www.empresa.co.uk" })).toBe("other");
  });

  it("con sufijo de dos etiquetas el subdominio de la misma marca sí es dominio propio", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "consent.empresa.co.uk", pageHost: "www.empresa.co.uk" })).toBe(
      "first_party_custom_domain",
    );
    expect(classifyDidomiSdkOrigin({ sdkHost: "empresa.co.uk", pageHost: "www.empresa.co.uk" })).toBe(
      "first_party_custom_domain",
    );
  });

  it("otros sufijos de dos etiquetas (com.au, gob.es) separan marcas distintas", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "otra.com.au", pageHost: "www.empresa.com.au" })).toBe("other");
    expect(classifyDidomiSdkOrigin({ sdkHost: "cdn.otra.gob.es", pageHost: "www.empresa.gob.es" })).toBe("other");
    expect(classifyDidomiSdkOrigin({ sdkHost: "consent.empresa.gob.es", pageHost: "www.empresa.gob.es" })).toBe(
      "first_party_custom_domain",
    );
  });

  it("una página cuyo host es un sufijo público no tiene base y todo lo ajeno es other", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "tercero.co.uk", pageHost: "co.uk" })).toBe("other");
  });

  it("didomi.io sigue siendo didomi_host con página en sufijo de dos etiquetas", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "sdk.didomi.io", pageHost: "www.empresa.co.uk" })).toBe("didomi_host");
  });

  it("una IP como host de página solo coincide consigo misma, no con otra IP del mismo rango", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "5.0.0.1", pageHost: "9.0.0.1" })).toBe("other");
    expect(classifyDidomiSdkOrigin({ sdkHost: "127.0.0.1", pageHost: "127.0.0.1" })).toBe("first_party_custom_domain");
    expect(classifyDidomiSdkOrigin({ sdkHost: "10.0.0.1", pageHost: "127.0.0.1" })).toBe("other");
  });

  it("normaliza mayúsculas y punto final", () => {
    expect(classifyDidomiSdkOrigin({ sdkHost: "Consent.Ejemplo.ES.", pageHost: "www.ejemplo.es" })).toBe(
      "first_party_custom_domain",
    );
  });
});
