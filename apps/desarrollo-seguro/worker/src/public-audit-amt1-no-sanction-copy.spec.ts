import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_NO_NOTICE_COPY } from "./public-audit-v2-no-notice-copy.js";
import { INSUFFICIENT_INFORMATION_COPY } from "./public-audit-v2-cookie-policy-copy-texts.js";

// Literal aprobado (dictamen 37 §6). Ver core/src/public-audit-amt1-approved-legal-literal.spec.ts.
const APPROVED_NO_NOTICE_LITERAL_V1 =
  "Durante la primera carga de la página analizada, realizada en un navegador sin cookies ni preferencias de consentimiento previamente almacenadas, se acreditó la instalación de cookies no exentas antes de una elección del usuario. Durante el periodo de observación no se identificó un mecanismo visible que permitiera manifestar el consentimiento antes de dicha instalación. Estos hechos pueden ser incompatibles con las obligaciones previstas en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico. La calificación administrativa de los hechos y la eventual imposición de medidas o sanciones corresponden a la autoridad competente.";
const APPROVED_CLOSING_SENTENCE_V1 = "La calificación administrativa de los hechos y la eventual imposición de medidas o sanciones corresponden a la autoridad competente.";

const SANCTION_WORDING = /30[.\s]?000|38\.4|39\.1|43\.1|multa|€|euros|infracción administrativa leve|sancionable|máxima legal|Agencia Española de Protección de Datos es el organismo competente/iu;

describe("AMT1 · textos del worker sin cuantías ni formulaciones sancionadoras", () => {
  it("el hallazgo de ausencia de aviso usa el literal aprobado como único párrafo jurídico", () => {
    expect(PUBLIC_AUDIT_V2_NO_NOTICE_COPY.legalDescription).toEqual([APPROVED_NO_NOTICE_LITERAL_V1]);
  });

  it("la información insuficiente no cita multa, artículo 38.4.g ni la AEPD como órgano sancionador", () => {
    const text = INSUFFICIENT_INFORMATION_COPY.after.join(" ");
    expect(text).not.toMatch(SANCTION_WORDING);
    expect(INSUFFICIENT_INFORMATION_COPY.after).toContain(APPROVED_CLOSING_SENTENCE_V1);
  });

  it("ningún párrafo jurídico del hallazgo de ausencia de aviso contiene formulaciones prohibidas", () => {
    expect(PUBLIC_AUDIT_V2_NO_NOTICE_COPY.legalDescription.join(" ")).not.toMatch(SANCTION_WORDING);
  });
});
