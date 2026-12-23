import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_CONDUCT_CODE_V1,
  PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_FINDING_CODE_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_FINDING_CODE_V1,
} from "@desarrolloseguro/core";
import {
  NO_NOTICE_CONDUCT_CODE,
  NO_NOTICE_FINDING_CODE,
  NO_NOTICE_CONDUCT_HEADING,
  NO_NOTICE_CONDUCT_LABEL,
  NO_NOTICE_DISCLAIMER_HEADING,
  NO_NOTICE_INCONCLUSIVE_LABEL,
  NO_NOTICE_INCONCLUSIVE_TEXT,
  NO_NOTICE_QUALIFIED_NOTE,
  NO_NOTICE_SPECIFIC_DISCLAIMER,
  TRACKER_STORAGE_FINDING_CODE,
} from "./no-notice-copy.js";

// Vitest se ejecuta desde apps/desarrollo-seguro/web; las guías están en la raíz del repositorio.
const read = (name: string): string =>
  readFileSync(resolve(process.cwd(), "../../../agentic-guidelines/desarrollo-seguro", name), "utf8");

/** Párrafos del descargo específico de la sección 4 del dictamen n.º 10, tal como están escritos. */
function dictamenDisclaimer(): string[] {
  const dictamen = read("legal-dictamen-no-notice-cookies.md");
  const section = dictamen.slice(dictamen.indexOf("## 4. Textos definitivos"), dictamen.indexOf("## 5. Reconocimiento visual"));
  const lines = section.split("\n").map((line) => line.trim());
  const start = lines.indexOf("Descargo específico:");
  const end = lines.findIndex((line, index) => index > start && line.startsWith("Se conserva además"));
  if (start === -1 || end === -1) throw new Error("dictamen_disclaimer_missing");
  return lines.slice(start + 1, end).filter((line) => line.length > 0);
}

describe("textos de la presentación de la ausencia de aviso", () => {
  it("el descargo específico coincide literalmente con el dictamen n.º 10", () => {
    expect([...NO_NOTICE_SPECIFIC_DISCLAIMER]).toEqual(dictamenDisclaimer());
  });

  it("los códigos del web coinciden con los de core", () => {
    expect(NO_NOTICE_FINDING_CODE).toBe(PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_FINDING_CODE_V1);
    expect(NO_NOTICE_CONDUCT_CODE).toBe(PUBLIC_AUDIT_NO_NOTICE_UNEXEMPT_COOKIES_CONDUCT_CODE_V1);
    expect(TRACKER_STORAGE_FINDING_CODE).toBe(PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_FINDING_CODE_V1);
  });

  it("los textos T5 son los literales del dictamen n.º 19", () => {
    expect(NO_NOTICE_CONDUCT_LABEL).toBe(
      "Cookies sujetas a consentimiento instaladas antes de cualquier elección, sin que se haya localizado un mecanismo visible de consentimiento durante la navegación analizada.");
    expect(NO_NOTICE_CONDUCT_HEADING).toBe("Hecho observado");
    expect(NO_NOTICE_QUALIFIED_NOTE).toBe(
      "Este hallazgo incorpora, además de la instalación previa de las cookies, la falta de localización de un mecanismo visible de consentimiento durante la navegación analizada. La instalación de las mismas cookies no se penaliza dos veces.");
    expect(NO_NOTICE_DISCLAIMER_HEADING).toBe("Alcance de este resultado");
    expect(NO_NOTICE_INCONCLUSIVE_LABEL).toBe("No concluyente");
    expect(NO_NOTICE_INCONCLUSIVE_TEXT).toBe(
      "No se ha podido determinar si existía un mecanismo visible de consentimiento durante la navegación analizada. Esta comprobación adicional no genera una penalización propia.");
  });

  it("los textos evitan el vocabulario prohibido del texto principal", () => {
    const forbidden = /cumpl|infracci|riesgo|sanci|€|multa|\d{2}\.\d{3}/iu;
    for (const text of [NO_NOTICE_CONDUCT_LABEL, NO_NOTICE_QUALIFIED_NOTE, NO_NOTICE_INCONCLUSIVE_TEXT]) expect(text).not.toMatch(forbidden);
  });
});
