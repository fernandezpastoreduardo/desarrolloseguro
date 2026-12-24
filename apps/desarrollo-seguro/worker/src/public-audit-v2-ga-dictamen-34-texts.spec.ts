import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GA_AUXILIARY_CONTEXT_TEXT, GA_COOKIE_TEXT, GA_UNDETERMINED_REQUEST_TEXT } from "./public-audit-v2-ga-dictamen-34-texts.js";

/* Dictamen 34, sección B2: textos literales para la petición indeterminada y para la cookie _ga.
 * Dictamen 35, punto 3: texto interno sobre el contexto auxiliar de Google Tag Manager y gtag.js. */

const dictamen = readFileSync(
  new URL("../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-34.md", import.meta.url),
  "utf8",
);
const dictamen35 = readFileSync(
  new URL("../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-35.md", import.meta.url),
  "utf8",
);

it("dictamen 35 p.3: el texto interno sobre contexto auxiliar es el literal del dictamen", () => {
  expect(GA_AUXILIARY_CONTEXT_TEXT).toBe(
    "La presencia de Google Tag Manager o de gtag.js se considera contexto auxiliar y no prueba por sí sola que la cookie _ga pertenezca a Google Analytics.",
  );
  expect(dictamen35).toContain(GA_AUXILIARY_CONTEXT_TEXT);
});

describe("textos literales del dictamen 34 (B2, cookie _ga)", () => {
  it("la petición indeterminada usa el texto literal del dictamen", () => {
    expect(GA_UNDETERMINED_REQUEST_TEXT).toBe(
      "Se observó una petición a un dominio asociado a servicios de Google que incluía un identificador o parámetro de correlación. No se ha podido confirmar mediante documentación actual el producto concreto ni su finalidad efectiva.",
    );
  });

  it("la cookie _ga usa el texto literal del dictamen", () => {
    expect(GA_COOKIE_TEXT).toBe(
      "Se observó una cookie _ga, que la documentación de Google describe como identificador de cliente utilizado para distinguir usuarios y sesiones en Google Analytics.",
    );
  });

  it("ambos textos aparecen literalmente en la copia del dictamen", () => {
    expect(dictamen).toContain(GA_UNDETERMINED_REQUEST_TEXT);
    expect(dictamen).toContain(GA_COOKIE_TEXT);
  });
});
