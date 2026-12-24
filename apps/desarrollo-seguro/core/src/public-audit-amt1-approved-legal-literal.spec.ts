import { describe, expect, it } from "vitest";
import {
  NO_NOTICE_LEGAL_DESCRIPTION_V1,
  PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1,
  resolvePublicAuditFindingCopyV1,
} from "./public-audit-published-copy-v1.js";

// Literal aprobado por el abogado (dictamen 37 §6; copia íntegra en agentic-guidelines/desarrollo-seguro/).
const APPROVED_NO_NOTICE_LITERAL_V1 =
  "Durante la primera carga de la página analizada, realizada en un navegador sin cookies ni preferencias de consentimiento previamente almacenadas, se acreditó la instalación de cookies no exentas antes de una elección del usuario. Durante el periodo de observación no se identificó un mecanismo visible que permitiera manifestar el consentimiento antes de dicha instalación. Estos hechos pueden ser incompatibles con las obligaciones previstas en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico. La calificación administrativa de los hechos y la eventual imposición de medidas o sanciones corresponden a la autoridad competente.";
const APPROVED_CLOSING_SENTENCES_V1 =
  "Estos hechos pueden ser incompatibles con las obligaciones previstas en el artículo 22.2 de la Ley 34/2002, de servicios de la sociedad de la información y de comercio electrónico. La calificación administrativa de los hechos y la eventual imposición de medidas o sanciones corresponden a la autoridad competente.";

const SANCTION_WORDING = /30[.\s]?000|38\.4|39\.1|43\.1|multa|€|euros|Calificación legal|infracción administrativa leve|sancionable|máxima legal|Agencia Española de Protección de Datos es el organismo competente/iu;

const LEGAL_FINDING_CODES_V1 = [
  "tracking_storage_before_choice",
  "tracking_storage_persists_after_reject",
  "tracking_storage_appears_after_reject",
  "tracking_identifier_before_choice",
  "tracking_identifier_after_reject",
  "no_notice_unexempt_cookies_before_choice",
] as const;

describe("AMT1 · literal aprobado del hallazgo jurídico", () => {
  it("el hallazgo de ausencia de aviso publica el literal aprobado, sin cuantía ni artículos sancionadores", () => {
    expect(NO_NOTICE_LEGAL_DESCRIPTION_V1).toEqual([APPROVED_NO_NOTICE_LITERAL_V1]);
  });

  it("el bloque jurídico común conserva solo las frases aprobadas", () => {
    expect(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1).toBe(APPROVED_CLOSING_SENTENCES_V1);
  });

  it.each(LEGAL_FINDING_CODES_V1)("el texto publicado de «%s» no contiene cuantías, multas ni formulaciones sancionadoras", (code) => {
    const copy = resolvePublicAuditFindingCopyV1(code);
    expect(`${copy.title} ${copy.description}`).not.toMatch(SANCTION_WORDING);
  });
});
