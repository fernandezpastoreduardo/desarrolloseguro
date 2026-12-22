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
  NO_NOTICE_PROVISIONAL_TEXTS,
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

/** Filas de la tabla de la sección «Ausencia de aviso con cookies no exentas (T5)» de la lista del abogado: Id y texto. */
function lawyerListRows(): Map<string, string> {
  const list = read("textos-a-comprobar-por-el-abogado.md");
  const start = list.indexOf("## Ausencia de aviso con cookies no exentas (T5)");
  if (start === -1) throw new Error("lawyer_list_section_missing");
  const next = list.indexOf("\n## ", start + 1);
  const rows = new Map<string, string>();
  for (const line of list.slice(start, next === -1 ? undefined : next).split("\n")) {
    const cells = line.split("|").map((cell) => cell.trim());
    if (/^T5-\d+$/u.test(cells[1] ?? "")) rows.set(cells[1]!, cells[3] ?? "");
  }
  return rows;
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

  it("cada Id de la lista del abogado existe en el código con el mismo texto, y no hay textos provisionales sin anotar", () => {
    const rows = lawyerListRows();
    expect([...rows.keys()].sort()).toEqual(Object.keys(NO_NOTICE_PROVISIONAL_TEXTS).sort());
    for (const [id, text] of rows) expect(NO_NOTICE_PROVISIONAL_TEXTS[id]).toBe(text);
  });

  it("los textos provisionales evitan el vocabulario prohibido del texto principal", () => {
    const forbidden = /cumpl|infracci|riesgo|sanci|€|multa|\d{2}\.\d{3}/iu;
    for (const text of Object.values(NO_NOTICE_PROVISIONAL_TEXTS)) expect(text).not.toMatch(forbidden);
  });
});
