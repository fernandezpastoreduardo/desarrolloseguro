import { describe, expect, it } from "vitest";
import {
  PublicAuditLunaUserinfoErrorV1,
  removePublicAuditLunaUrlUserinfoV1,
  removePublicAuditLunaUserinfoFromUrlV1,
} from "./public-audit-luna-evidence-userinfo-v1.js";

describe("eliminación de userinfo en URL (LV5d, sección 8.3)", () => {
  it.each([
    ["usuario y contraseña con barra final", "https://usuario:clave@example.com/", "https://example.com/"],
    ["correo codificado con percent-encoding", "https://usuario%40correo.es@example.com/", "https://example.com/"],
    ["usuario con ruta", "https://usuario@example.com/politica", "https://example.com/politica"],
    ["correo en userinfo sin barra final", "https://ana@ejemplo.es", "https://ejemplo.es"],
    ["solo contraseña", "https://:clave@example.com/x", "https://example.com/x"],
    ["con puerto", "https://usuario:clave@example.com:8443/ruta", "https://example.com:8443/ruta"],
    ["con consulta y fragmento", "https://u@example.com/a?b=1#c", "https://example.com/a?b=1#c"],
    ["esquema http", "http://u:p@example.com/", "http://example.com/"],
    ["userinfo con @ codificado y dos arrobas", "https://a@b@example.com/", "https://example.com/"],
    ["userinfo desconocido", "https://tok123!x@example.com/", "https://example.com/"],
    ["en texto libre, con puntuación final", "Ver https://u:p@example.com/a.", "Ver https://example.com/a."],
    ["entre paréntesis", "(https://u@example.com/)", "(https://example.com/)"],
  ])("elimina el userinfo: %s", (_label, input, expected) => {
    expect(removePublicAuditLunaUrlUserinfoV1(input).text).toBe(expected);
  });

  it("cuenta cada URL modificada y no cuenta las que no tenían userinfo", () => {
    expect(
      removePublicAuditLunaUrlUserinfoV1("https://u@a.es/ y https://b.es/ y https://c:d@e.es/"),
    ).toEqual({ text: "https://a.es/ y https://b.es/ y https://e.es/", removals: 2 });
  });

  it.each([
    ["URL sin userinfo", "https://example.com/politica"],
    ["correo en la ruta de una URL sin barra final", "https://example.com/ana@ejemplo.es"],
    ["correo en parámetro", "https://example.com/?email=ana@ejemplo.es"],
    ["correo suelto sin URL", "escriba a ana@ejemplo.es"],
    ["arroba sin esquema", "u:p@example.com"],
    ["userinfo vacío", "https://@example.com/"],
    ["sin host (no se puede analizar)", "https://u@/ruta"],
    ["texto sin URL", "Sin enlaces aquí."],
  ])("no altera: %s", (_label, input) => {
    expect(removePublicAuditLunaUrlUserinfoV1(input)).toEqual({ text: input, removals: 0 });
  });

  it("no toca el texto alrededor de la URL", () => {
    expect(removePublicAuditLunaUrlUserinfoV1("Antes https://u:p@x.es/a?b=1 después").text).toBe(
      "Antes https://x.es/a?b=1 después",
    );
  });

  it("rechaza entradas que no son texto", () => {
    expect(() => removePublicAuditLunaUrlUserinfoV1(42 as unknown as string)).toThrow(PublicAuditLunaUserinfoErrorV1);
  });
});

describe("eliminación de userinfo de un candidato", () => {
  it("devuelve null cuando no hay userinfo o no se puede analizar", () => {
    expect(removePublicAuditLunaUserinfoFromUrlV1("https://example.com/")).toBeNull();
    expect(removePublicAuditLunaUserinfoFromUrlV1("https://u@/")).toBeNull();
  });

  it("corta la autoridad en su último arroba, como el analizador", () => {
    expect(removePublicAuditLunaUserinfoFromUrlV1("https://a@b@example.com/x")).toBe("https://example.com/x");
  });
});

describe("rendimiento con entradas largas", () => {
  it("termina en tiempo acotado con muchas letras sin separadores", () => {
    const input = "a".repeat(50000);
    const started = performance.now();
    expect(removePublicAuditLunaUrlUserinfoV1(input).text).toBe(input);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe("entradas largas o adversarias con tiempo acotado (LV5d)", () => {
  const cases: Array<[string, string]> = [
    ["letras sin separador de esquema", "a".repeat(100000)],
    ["separadores repetidos", "://".repeat(50000)],
    ["esquemas encadenados sin espacio", "a://".repeat(40000)],
    ["esquema seguido de muchos signos de puntuación", "https://u@h" + ")".repeat(100000)],
    ["userinfo seguido de muchos dos puntos", "https://u:" + ":".repeat(100000) + "@h/"],
    ["puntos y guiones de esquema", "a.-".repeat(50000) + "://u@h"],
    ["arrobas sin fin de autoridad", "https://" + "@".repeat(100000)],
    ["muchos candidatos rechazados", "http://[::".repeat(20000)],
  ];

  it.each(cases)("termina en tiempo acotado: %s", (_label, input) => {
    const started = performance.now();
    const result = removePublicAuditLunaUrlUserinfoV1(input);
    expect(typeof result.text).toBe("string");
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("sigue eliminando el userinfo de una URL dentro de un texto largo", () => {
    const input = "x".repeat(50000) + " https://u:p@example.com/a " + "y".repeat(50000);
    const result = removePublicAuditLunaUrlUserinfoV1(input);
    expect(result.removals).toBe(1);
    expect(result.text).toBe("x".repeat(50000) + " https://example.com/a " + "y".repeat(50000));
  });
});
