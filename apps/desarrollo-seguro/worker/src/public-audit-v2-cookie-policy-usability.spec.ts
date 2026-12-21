import { describe, expect, it } from "vitest";
import {
  MIN_USABLE_TEXT_LENGTH,
  isUsableBody,
  measureBodyUsability,
} from "./public-audit-v2-cookie-policy-usability.js";
import { SHELL_HTML, USABLE_HTML_TEXT, USABLE_HTML_WITH_TABLE } from "./public-audit-v2-cookie-policy-page-fixtures.js";

describe("utilidad del contenido leído por HTTP", () => {
  it("una página con tabla es utilizable aunque tenga poco texto", () => {
    expect(measureBodyUsability(USABLE_HTML_WITH_TABLE, "html").hasTable).toBe(true);
    expect(isUsableBody(USABLE_HTML_WITH_TABLE, "html")).toBe(true);
  });

  it("una página con suficiente texto visible es utilizable", () => {
    expect(isUsableBody(USABLE_HTML_TEXT, "html")).toBe(true);
  });

  it("una cáscara sin texto visible no es utilizable aunque tenga scripts largos", () => {
    const usability = measureBodyUsability(SHELL_HTML, "html");
    expect(usability).toEqual({ hasTable: false, textLength: 0 });
    expect(isUsableBody(SHELL_HTML, "html")).toBe(false);
  });

  it("el texto dentro de plantillas, estilos y noscript no cuenta", () => {
    const hidden = `<html><body><style>${"a".repeat(300)}</style><noscript>${"b".repeat(300)}</noscript><template>${"c".repeat(300)}</template></body></html>`;
    expect(measureBodyUsability(hidden, "html").textLength).toBe(0);
  });

  it("el texto plano es utilizable a partir del umbral", () => {
    expect(isUsableBody("a".repeat(MIN_USABLE_TEXT_LENGTH), "text")).toBe(true);
    expect(isUsableBody("a".repeat(MIN_USABLE_TEXT_LENGTH - 1), "text")).toBe(false);
  });

  it("normaliza los espacios antes de medir el texto", () => {
    expect(measureBodyUsability("<p>  uno \n\t dos  </p>", "html").textLength).toBe("uno dos".length);
  });
});
