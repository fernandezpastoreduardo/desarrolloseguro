import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_NO_NOTICE_COPY } from "./public-audit-v2-no-notice-copy.js";

/** Lee la sección 4 del dictamen #10 y devuelve sus textos literales, sin reescribirlos. */
function dictamenSection4Copy(): { title: string; legalDescription: string[]; specificDisclaimer: string[] } {
  const dictamen = readFileSync(
    new URL("../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-no-notice-cookies.md", import.meta.url),
    "utf8",
  );
  const section = dictamen.slice(dictamen.indexOf("## 4. Textos definitivos"), dictamen.indexOf("## 5. Reconocimiento visual"));
  const lines = section.split("\n").map((line) => line.trim());
  const at = (label: string): number => {
    const index = lines.indexOf(label);
    if (index === -1) throw new Error(`dictamen_label_missing:${label}`);
    return index;
  };
  const paragraphsBetween = (start: number, end: number): string[] =>
    lines.slice(start + 1, end).filter((line) => line.length > 0);

  const titleAt = at("Título del hallazgo:");
  const descriptionAt = at("Descripción jurídica:");
  const disclaimerAt = at("Descargo específico:");
  const disclaimerEnd = lines.findIndex((line, index) => index > disclaimerAt && line.startsWith("Se conserva además"));
  if (disclaimerEnd === -1) throw new Error("dictamen_disclaimer_end_missing");

  return {
    title: paragraphsBetween(titleAt, descriptionAt).join(" "),
    legalDescription: paragraphsBetween(descriptionAt, disclaimerAt),
    specificDisclaimer: paragraphsBetween(disclaimerAt, disclaimerEnd),
  };
}

/** Literal aprobado por el abogado (dictamen 37 §6, «Texto: «…»»). AMT1 sustituye el párrafo jurídico del dictamen #10. */
function approvedLegalLiteralV1(): string {
  const dictamen = readFileSync(
    new URL("../../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-37-2026-12-24.md", import.meta.url),
    "utf8",
  );
  const match = /Texto: «([^»]+)»/u.exec(dictamen);
  if (!match?.[1]) throw new Error("dictamen_37_literal_missing");
  return match[1];
}

describe("textos publicables de la regla de ausencia de aviso", () => {
  it("es la sección 4 del dictamen #10 con la calificación sustituida por el literal del dictamen 39, p.2", () => {
    const dictamen = dictamenSection4Copy();
    expect(PUBLIC_AUDIT_V2_NO_NOTICE_COPY).toEqual({
      ...dictamen,
      legalDescription: [...dictamen.legalDescription.slice(0, 3),
        "La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente."],
    });
  });

  it("cita el artículo 22.2 como requisito, sin calificación, cuantía ni preceptos sancionadores", () => {
    const text = PUBLIC_AUDIT_V2_NO_NOTICE_COPY.legalDescription.join(" ");
    expect(text).toContain("artículo 22.2");
    expect(text).not.toMatch(/infracción|multa|sancion|38\.4|39\.1|43\.1|30\.000|150\.000|Reglamento|RGPD/u);
  });
});
