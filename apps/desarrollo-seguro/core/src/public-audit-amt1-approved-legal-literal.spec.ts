import { describe, expect, it } from "vitest";
import {
  NO_NOTICE_LEGAL_DESCRIPTION_V1,
  PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1,
  resolvePublicAuditFindingCopyV1,
} from "./public-audit-published-copy-v1.js";

// Literal prudente aprobado (dictamen 39 §2). Sustituye al cierre del dictamen 37 §6 (norma 32).
const APPROVED_PRUDENT_QUALIFICATION_V1 =
  "La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.";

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
  // Decidido por el abogado (dictamen 39 §2, norma 32): el cierre prudente sustituye al de los dictámenes 37 §6 y 10.
  it("el hallazgo de ausencia de aviso termina con el literal prudente, sin cuantía ni artículos sancionadores", () => {
    expect(NO_NOTICE_LEGAL_DESCRIPTION_V1.at(-1)).toBe(APPROVED_PRUDENT_QUALIFICATION_V1);
    expect(NO_NOTICE_LEGAL_DESCRIPTION_V1.join(" ")).not.toMatch(SANCTION_WORDING);
  });

  it("el bloque jurídico común abre con el literal prudente y no contiene formulaciones sancionadoras", () => {
    expect(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1.startsWith(APPROVED_PRUDENT_QUALIFICATION_V1)).toBe(true);
    expect(PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1).not.toMatch(SANCTION_WORDING);
  });

  it.each(LEGAL_FINDING_CODES_V1)("el texto publicado de «%s» no contiene cuantías, multas ni formulaciones sancionadoras", (code) => {
    const copy = resolvePublicAuditFindingCopyV1(code);
    expect(`${copy.title} ${copy.description}`).not.toMatch(SANCTION_WORDING);
  });
});
