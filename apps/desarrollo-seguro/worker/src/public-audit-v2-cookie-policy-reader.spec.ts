import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MAX_COOKIE_POLICY_BYTES, readCookiePolicy } from "./public-audit-v2-cookie-policy-reader.js";
import { MAX_POLICY_NESTING_DEPTH } from "./public-audit-v2-cookie-policy-document.js";

const declaredPairs = (markup: string) => {
  const reading = readCookiePolicy(markup);
  if (reading.status !== "read") {
    throw new Error(`la política debía leerse y se obtuvo ${reading.reason}`);
  }
  return reading.declarations.map((declaration) => `${declaration.category}:${declaration.name}`);
};

describe("lector de declaraciones de la política de cookies", () => {
  describe("tablas HTML (R4)", () => {
    it("cuenta nombres de una tabla con columnas de nombre y de finalidad", () => {
      const markup = `
        <table>
          <thead><tr><th>Nombre</th><th>Finalidad</th><th>Duración</th></tr></thead>
          <tbody>
            <tr><td>_ga</td><td>Analítica</td><td>2 años</td></tr>
            <tr><td>_fbp</td><td>Publicidad</td><td>90 días</td></tr>
            <tr><td>session_id</td><td>Técnica</td><td>sesión</td></tr>
          </tbody>
        </table>`;

      const reading = readCookiePolicy(markup);

      expect(reading).toMatchObject({ status: "read", declaredCount: 2 });
      expect(declaredPairs(markup)).toEqual(["analytics:_ga", "advertising:_fbp"]);
    });

    it("cuenta una tabla con columna «Categoría» y columna «Cookie»", () => {
      const markup = `<table><tr><th>Cookie</th><th>Categoría</th></tr><tr><td>_clck</td><td>Mapas de calor</td></tr></table>`;

      expect(declaredPairs(markup)).toEqual(["heatmap:_clck"]);
    });

    it("no cuenta una celda de categoría con varias categorías", () => {
      const markup = `<table><tr><th>Nombre</th><th>Finalidad</th></tr>
        <tr><td>_ga</td><td>Analítica y publicidad</td></tr>
        <tr><td>_gid</td><td>Analítica, marketing</td></tr></table>`;

      expect(readCookiePolicy(markup)).toMatchObject({ status: "read", declaredCount: 0, declarations: [] });
    });

    it("no cuenta una tabla sin columna de categoría reconocible", () => {
      const markup = `<table><tr><th>Nombre</th><th>Descripción</th></tr><tr><td>_ga</td><td>Analítica</td></tr></table>`;

      expect(declaredPairs(markup)).toEqual([]);
    });
  });

  describe("listas y texto libre (R2 y R3)", () => {
    it("cuenta nombres exactos de una lista bajo un encabezado de una sola categoría", () => {
      const markup = `
        <h2>Analítica</h2>
        <ul><li>_ga</li><li>_gid</li></ul>
        <h2>Publicidad</h2>
        <ul><li>_fbp</li></ul>`;

      expect(declaredPairs(markup)).toEqual(["analytics:_ga", "analytics:_gid", "advertising:_fbp"]);
    });

    it("lee texto libre en líneas: el encabezado y los nombres contiguos", () => {
      const text = "Seguimiento\n_hjid\n_hjSession\n\nCookies técnicas\n_sid";

      expect(declaredPairs(text)).toEqual(["tracking:_hjid", "tracking:_hjSession"]);
    });

    it("un párrafo entre el encabezado y los nombres corta la categoría (conservador)", () => {
      const markup = `<h2>Analítica</h2><p>Estas cookies miden el uso.</p><ul><li>_ga</li></ul>`;

      expect(declaredPairs(markup)).toEqual([]);
    });

    it("una tabla o un párrafo posterior no hereda la categoría de una lista anterior", () => {
      const markup = `<h2>Analítica</h2><ul><li>_ga</li></ul><p>Cookies técnicas:</p><ul><li>sid</li></ul>`;

      expect(declaredPairs(markup)).toEqual(["analytics:_ga"]);
    });

    it("conserva el nombre tal como se declara; la coincidencia exacta se aplica al cruzar (R2)", () => {
      const markup = `<h3>Analítica</h3><ul><li>_GA</li><li>_ga_ABC</li><li> _ga </li></ul>`;

      expect(declaredPairs(markup)).toEqual(["analytics:_GA", "analytics:_ga_ABC", "analytics:_ga"]);
    });

    it("un encabezado multicategoría no cuenta sus cookies", () => {
      const markup = `<h2>Analítica y publicidad</h2><ul><li>_ga</li><li>_fbp</li></ul>`;

      expect(declaredPairs(markup)).toEqual([]);
    });

    it("un encabezado multicategoría en texto libre anula la categoría anterior", () => {
      const text = "Analítica\n_ga\nAnalítica y publicidad\n_fbp";

      expect(declaredPairs(text)).toEqual(["analytics:_ga"]);
    });

    it("un encabezado sin categoría anula la categoría anterior", () => {
      const markup = `<h2>Analítica</h2><ul><li>_ga</li></ul><h2>Qué son las cookies</h2><ul><li>_fbp</li></ul>`;

      expect(declaredPairs(markup)).toEqual(["analytics:_ga"]);
    });

    it("un nombre sin encabezado de categoría no cuenta", () => {
      expect(declaredPairs("<ul><li>_ga</li></ul>")).toEqual([]);
    });
  });

  describe("sinónimos de R1", () => {
    it("reconoce cada grupo de sinónimos como categoría cerrada", () => {
      const markup = `
        <h2>Estadística</h2><ul><li>stat_a</li></ul>
        <h2>Medición</h2><ul><li>stat_b</li></ul>
        <h2>Marketing</h2><ul><li>mkt_a</li></ul>
        <h2>Personalización de anuncios</h2><ul><li>ads_a</li></ul>
        <h2>Rendimiento publicitario</h2><ul><li>ads_b</li></ul>
        <h2>Mapas de calor</h2><ul><li>heat_a</li></ul>
        <h2>Redes sociales</h2><ul><li>social_a</li></ul>`;

      expect(declaredPairs(markup)).toEqual([
        "analytics:stat_a",
        "analytics:stat_b",
        "advertising:mkt_a",
        "advertising:ads_a",
        "advertising:ads_b",
        "heatmap:heat_a",
        "social:social_a",
      ]);
    });

    it("ignora declaraciones que no están en R1, sin inventar sinónimos", () => {
      const markup = `<h2>Cookies analíticas</h2><ul><li>_ga</li></ul><h2>Preferencias</h2><ul><li>lang</li></ul>`;

      expect(declaredPairs(markup)).toEqual([]);
    });
  });

  describe("cookies técnicas o necesarias declaradas", () => {
    it("una cookie declarada solo como técnica no cuenta como declaración de R1, pero se conserva como técnica", () => {
      const markup = `<h2>Técnica</h2><ul><li>session_id</li></ul>`;

      expect(readCookiePolicy(markup)).toEqual({
        status: "read",
        declarations: [],
        declaredCount: 0,
        technicalNames: ["session_id"],
        textSha256: expect.stringMatching(/^[0-9a-f]{64}$/u),
      });
    });

    it("conserva como técnicas los nombres bajo «Necesarias» y «Técnicas» en lista y en texto libre", () => {
      const markup = `<h3>Necesarias</h3><ul><li>csrf_token</li></ul><h3>Técnicas</h3><ul><li>lang</li></ul>`;
      const text = "Necesaria\nPHPSESSID\n\nTécnicas\nsid";

      expect(readCookiePolicy(markup)).toMatchObject({ status: "read", declarations: [], technicalNames: ["csrf_token", "lang"] });
      expect(readCookiePolicy(text)).toMatchObject({ status: "read", declarations: [], technicalNames: ["PHPSESSID", "sid"] });
    });

    it("una cookie técnica en tabla se conserva como técnica sin contar como declaración de R1", () => {
      const markup = `<table><tr><th>Cookie</th><th>Finalidad</th></tr>
        <tr><td>sid</td><td>Técnica</td></tr><tr><td>_ga</td><td>Analítica</td></tr></table>`;

      expect(readCookiePolicy(markup)).toMatchObject({ status: "read", technicalNames: ["sid"] });
      expect(declaredPairs(markup)).toEqual(["analytics:_ga"]);
    });

    it("un encabezado técnico corta la categoría anterior: sus nombres no heredan analítica", () => {
      const markup = `<h2>Analítica</h2><ul><li>_ga</li></ul><h2>Técnica</h2><ul><li>sid</li></ul>`;

      expect(readCookiePolicy(markup)).toMatchObject({ status: "read", technicalNames: ["sid"] });
      expect(declaredPairs(markup)).toEqual(["analytics:_ga"]);
    });

    it("una etiqueta fuera de R1 y del grupo técnico no se conserva", () => {
      const markup = `<h2>Otras cookies</h2><ul><li>lang</li></ul>`;

      expect(readCookiePolicy(markup)).toMatchObject({ status: "read", declarations: [], technicalNames: [] });
    });

    it("los sinónimos del grupo técnico ampliado (funcional, sesión, gestión del CMP) se conservan como técnicos", () => {
      const markup = `<h2>Funcional</h2><ul><li>lang</li></ul><h2>Gestión del CMP</h2><ul><li>cmp_state</li></ul>`;

      expect(readCookiePolicy(markup)).toMatchObject({ status: "read", declarations: [], technicalNames: ["lang", "cmp_state"] });
    });

    it("un nombre en R1 y en el grupo técnico es ambiguo: queda en declarations y también en technicalNames", () => {
      const markup = `<h2>Analítica</h2><ul><li>_ga</li></ul><h2>Técnica</h2><ul><li>_ga</li></ul>`;

      expect(readCookiePolicy(markup)).toMatchObject({ status: "read", declarations: [{ name: "_ga", category: "analytics" }], technicalNames: ["_ga"] });
    });

    it("una cookie técnica en tabla no anula la declaración de analítica de otra fila", () => {
      const markup = `<table><tr><th>Cookie</th><th>Finalidad</th></tr>
        <tr><td>sid</td><td>Técnica</td></tr><tr><td>_ga</td><td>Analítica</td></tr></table>`;

      expect(declaredPairs(markup)).toEqual(["analytics:_ga"]);
    });
  });

  describe("contenido vacío y límites", () => {
    it("el contenido vacío no es interpretable", () => {
      expect(readCookiePolicy("")).toEqual({ status: "not_read", reason: "not_interpretable" });
      expect(readCookiePolicy("<html><body>  \n </body></html>")).toEqual({
        status: "not_read",
        reason: "not_interpretable",
      });
    });

    it("corta con motivo «demasiado grande» por encima de 1 MiB", () => {
      const markup = `<h2>Analítica</h2>${"<p>texto</p>".repeat(Math.ceil(MAX_COOKIE_POLICY_BYTES / 11))}`;

      expect(Buffer.byteLength(markup, "utf8")).toBeGreaterThan(MAX_COOKIE_POLICY_BYTES);
      expect(readCookiePolicy(markup)).toEqual({ status: "not_read", reason: "too_large" });
    });

    it("acepta contenido justo en el límite de 1 MiB", () => {
      const base = "<h2>Analítica</h2><ul><li>_ga</li></ul>";
      const padding = " ".repeat(MAX_COOKIE_POLICY_BYTES - Buffer.byteLength(base, "utf8"));

      expect(readCookiePolicy(base + padding)).toMatchObject({ status: "read", declaredCount: 1 });
    });

    it("corta con motivo «no interpretable» cuando el anidamiento excede el límite", () => {
      const markup = `${"<div>".repeat(MAX_POLICY_NESTING_DEPTH + 10)}_ga${"</div>".repeat(MAX_POLICY_NESTING_DEPTH + 10)}`;

      expect(readCookiePolicy(markup)).toEqual({ status: "not_read", reason: "not_interpretable" });
    });
  });

  describe("salida y privacidad (R9)", () => {
    const POLICY_SENTENCE = "Usamos esta información para medir el uso de nuestro sitio con detalle";

    it("la salida no contiene el texto de la política ni etiquetas", () => {
      const markup = `<h1>Política</h1><p>${POLICY_SENTENCE}.</p><h2>Analítica</h2><ul><li>_ga</li></ul>`;

      const serialized = JSON.stringify(readCookiePolicy(markup));

      expect(serialized).not.toContain("medir el uso");
      expect(serialized).not.toContain("<");
      expect(serialized).toContain("_ga");
    });

    it("el hash es SHA-256 del texto normalizado y no depende de etiquetas ni espacios", () => {
      const compact = "<p>Analítica</p><p>_ga</p>";
      const spaced = "<div>\n   <p>  Analítica  </p>\n\n<p>_ga</p>  </div>";

      const expected = createHash("sha256").update("Analítica _ga", "utf8").digest("hex");

      expect(readCookiePolicy(compact)).toMatchObject({ textSha256: expected });
      expect(readCookiePolicy(spaced)).toMatchObject({ textSha256: expected });
    });

    it("cambiar el texto cambia el hash", () => {
      const first = readCookiePolicy("<p>Analítica</p>");
      const second = readCookiePolicy("<p>Analítica.</p>");

      expect(first).toMatchObject({ status: "read" });
      expect(second).toMatchObject({ status: "read" });
      expect(first.status === "read" && second.status === "read" && first.textSha256 !== second.textSha256).toBe(true);
    });

    it("no cuenta declaraciones duplicadas de la misma categoría", () => {
      const markup = `<h2>Analítica</h2><ul><li>_ga</li><li>_ga</li></ul><h2>Analítica</h2><ul><li>_ga</li></ul>`;

      expect(readCookiePolicy(markup)).toMatchObject({ status: "read", declaredCount: 1 });
      expect(declaredPairs(markup)).toEqual(["analytics:_ga"]);
    });
  });
});
