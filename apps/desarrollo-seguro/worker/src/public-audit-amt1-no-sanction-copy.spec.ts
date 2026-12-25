import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_NO_NOTICE_COPY } from "./public-audit-v2-no-notice-copy.js";
import { INSUFFICIENT_INFORMATION_COPY } from "./public-audit-v2-cookie-policy-copy-texts.js";

// Cierre prudente aprobado (dictamen 39 §2). Sustituye al del dictamen 37 §6 (norma 32). Ver core/src/public-audit-amt1-approved-legal-literal.spec.ts.
const APPROVED_CLOSING_SENTENCE_V1 =
  "La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.";

const SANCTION_WORDING = /30[.\s]?000|38\.4|39\.1|43\.1|multa|€|euros|infracción administrativa leve|sancionable|máxima legal|Agencia Española de Protección de Datos es el organismo competente/iu;

describe("AMT1 · textos del worker sin cuantías ni formulaciones sancionadoras", () => {
  it("el hallazgo de ausencia de aviso termina con el cierre prudente aprobado", () => {
    expect(PUBLIC_AUDIT_V2_NO_NOTICE_COPY.legalDescription.at(-1)).toBe(APPROVED_CLOSING_SENTENCE_V1);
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
