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

describe("textos publicables de la regla de ausencia de aviso", () => {
  it("coincide literalmente, párrafo a párrafo, con la sección 4 del dictamen #10", () => {
    expect(PUBLIC_AUDIT_V2_NO_NOTICE_COPY).toEqual(dictamenSection4Copy());
  });

  it("mantiene la cuantía y el precepto del dictamen sin cifras de RGPD ni de 150.000 euros", () => {
    const text = PUBLIC_AUDIT_V2_NO_NOTICE_COPY.legalDescription.join(" ");
    expect(text).toContain("artículo 38.4.g");
    expect(text).toContain("hasta 30.000 euros");
    expect(text).toContain("artículo 43.1 de la LSSI");
    expect(text).not.toMatch(/150\.000|20 M|4 %|Reglamento|RGPD/u);
  });
});
