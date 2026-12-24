import { describe, expect, it } from "vitest";
import { readPassiveCookiePolicy } from "./public-audit-v2-cookie-policy-passive-read.js";
import type {
  PassiveCookiePolicyInput,
  PassiveCookiePolicyDependencies,
  PassiveCookiePolicyOption,
} from "./public-audit-v2-cookie-policy-passive-read.js";
import type { PolicyPageLink } from "./public-audit-v2-cookie-policy-link-selector.js";
import { readCookiePolicy } from "./public-audit-v2-cookie-policy-reader.js";
import {
  COOKIE_POLICY_PAGE_LIMITS,
} from "./public-audit-v2-cookie-policy-page-port.js";
import {
  FakeTimers,
  SHELL_HTML,
  USABLE_HTML_WITH_TABLE,
  failedResponse,
  hangingHttpPort,
  okResponse,
  redirectResponse,
  scriptedBrowserPort,
  scriptedHttpPort,
  statusResponse,
} from "./public-audit-v2-cookie-policy-page-fixtures.js";
import type { PolicyHttpResponse } from "./public-audit-v2-cookie-policy-page-port.js";

const SITE = "tienda.example.es";
const ON = { enabled: true } satisfies PassiveCookiePolicyOption;

/** Párrafo de más de 200 caracteres: hace utilizable una página sin tablas. Va siempre antes de los encabezados. */
const PADDING = `<p>${"Esta página resume las cookies utilizadas en el sitio y su finalidad. ".repeat(4)}</p>`;

const FOOTER_POLICY: PolicyPageLink = {
  href: "https://tienda.example.es/politica-cookies",
  text: "Política de cookies",
  location: "footer",
};
const COOKIEBOT_POLICY: PolicyPageLink = {
  href: "https://consent.cookiebot.com/declaracion/cookies",
  text: "Declaración de cookies",
  location: "other",
};

/** Hash que calcula el lector de declaraciones (CP1) sobre el mismo markup; falla si la página no se pudo leer. */
function hashOf(markup: string): string {
  const reading = readCookiePolicy(markup);
  if (reading.status !== "read") throw new Error(`la página debía leerse y se obtuvo ${reading.reason}`);
  return reading.textSha256;
}

function input(links: readonly PolicyPageLink[]): PassiveCookiePolicyInput {
  return { siteHostname: SITE, links };
}

function dependencies(
  overrides: Partial<PassiveCookiePolicyDependencies> & Pick<PassiveCookiePolicyDependencies, "http">,
): PassiveCookiePolicyDependencies {
  return { timers: new FakeTimers(), ...overrides };
}

describe("lectura pasiva de la política de cookies (CP3)", () => {
  describe("opción apagada por defecto", () => {
    it("sin opción no toca la red y devuelve disabled", async () => {
      const http = scriptedHttpPort([]);
      const result = await readPassiveCookiePolicy(input([FOOTER_POLICY]), dependencies({ http }));
      expect(result).toEqual({ status: "disabled" });
      expect(http.calls).toEqual([]);
    });

    it("con la opción explícitamente apagada tampoco lee", async () => {
      const http = scriptedHttpPort([]);
      const result = await readPassiveCookiePolicy(input([FOOTER_POLICY]), dependencies({ http }), { enabled: false });
      expect(result).toEqual({ status: "disabled" });
      expect(http.calls).toEqual([]);
    });
  });

  describe("casos positivos por formato y origen", () => {
    it("tabla HTML en la página del enlace del pie: prioridad 2, sin CMP", async () => {
      const http = scriptedHttpPort([okResponse(USABLE_HTML_WITH_TABLE)]);
      const result = await readPassiveCookiePolicy(input([FOOTER_POLICY]), dependencies({ http }), ON);
      expect(result).toEqual({
        status: "read",
        source: { priority: 2, cmpId: null, tieBreak: false, otherCandidatesCount: 0 },
        declarations: [{ name: "_ga", category: "analytics" }],
        technicalNames: [],
        declaredCount: 1,
        textSha256: hashOf(USABLE_HTML_WITH_TABLE),
      });
      expect(http.calls.map((call) => call.url)).toEqual(["https://tienda.example.es/politica-cookies"]);
    });

    it("lista bajo encabezados de una sola categoría", async () => {
      const body = `<html><body>${PADDING}
        <h2>Analítica</h2><ul><li>_ga</li><li>_gid</li></ul>
        <h2>Publicidad</h2><ul><li>_fbp</li></ul>
        </body></html>`;
      const result = await readPassiveCookiePolicy(
        input([{ href: "https://tienda.example.es/cookies", text: "Cookies", location: "notice" }]),
        dependencies({ http: scriptedHttpPort([okResponse(body)]) }),
        ON,
      );
      expect(result).toMatchObject({
        status: "read",
        source: { priority: 2, cmpId: null },
        declarations: [
          { name: "_ga", category: "analytics" },
          { name: "_gid", category: "analytics" },
          { name: "_fbp", category: "advertising" },
        ],
        declaredCount: 3,
      });
    });

    it("texto libre con párrafos bajo un encabezado de categoría", async () => {
      const body = `<html><body>${PADDING}<h3>Seguimiento</h3><p>_gcl_au</p></body></html>`;
      const result = await readPassiveCookiePolicy(
        input([{ href: "https://tienda.example.es/cookies", text: "Cookies", location: "other" }]),
        dependencies({ http: scriptedHttpPort([okResponse(body)]) }),
        ON,
      );
      expect(result).toMatchObject({
        status: "read",
        source: { priority: 3 },
        declarations: [{ name: "_gcl_au", category: "tracking" }],
      });
    });

    it("declaración del CMP Cookiebot: prioridad 1 y cmpId cookiebot", async () => {
      const http = scriptedHttpPort([okResponse(USABLE_HTML_WITH_TABLE)]);
      const result = await readPassiveCookiePolicy(input([COOKIEBOT_POLICY]), dependencies({ http }), ON);
      expect(result).toMatchObject({
        status: "read",
        source: { priority: 1, cmpId: "cookiebot", tieBreak: false, otherCandidatesCount: 0 },
        declaredCount: 1,
      });
      expect(http.calls.map((call) => call.url)).toEqual(["https://consent.cookiebot.com/declaracion/cookies"]);
    });

    it("el CMP tiene prioridad sobre el enlace del pie y anota el otro candidato", async () => {
      const http = scriptedHttpPort([okResponse(USABLE_HTML_WITH_TABLE)]);
      const result = await readPassiveCookiePolicy(input([FOOTER_POLICY, COOKIEBOT_POLICY]), dependencies({ http }), ON);
      expect(result).toMatchObject({
        status: "read",
        source: { priority: 1, cmpId: "cookiebot", otherCandidatesCount: 1 },
      });
      expect(http.calls.map((call) => call.url)).toEqual(["https://consent.cookiebot.com/declaracion/cookies"]);
    });

    it("declaración del CMP Iubenda reconocido", async () => {
      const iubenda: PolicyPageLink = {
        href: "https://www.iubenda.com/privacy-policy/123/cookie-policy",
        text: "Cookies",
        location: "other",
      };
      const result = await readPassiveCookiePolicy(
        input([iubenda]),
        dependencies({ http: scriptedHttpPort([okResponse(USABLE_HTML_WITH_TABLE)]) }),
        ON,
      );
      expect(result).toMatchObject({ status: "read", source: { priority: 1, cmpId: "iubenda" } });
    });

    it("empate del mismo nivel: gana el primero del documento y se anota el otro candidato", async () => {
      const first: PolicyPageLink = { href: "https://tienda.example.es/cookies-a", text: "Cookies", location: "footer" };
      const second: PolicyPageLink = { href: "https://tienda.example.es/cookies-b", text: "Cookies", location: "footer" };
      const http = scriptedHttpPort([okResponse(USABLE_HTML_WITH_TABLE)]);
      const result = await readPassiveCookiePolicy(input([first, second]), dependencies({ http }), ON);
      expect(result).toMatchObject({
        status: "read",
        source: { priority: 2, tieBreak: true, otherCandidatesCount: 1 },
      });
      expect(http.calls.map((call) => call.url)).toEqual(["https://tienda.example.es/cookies-a"]);
    });

    it("un encabezado que agrupa varias categorías no cuenta sus cookies", async () => {
      const body = `<html><body>${PADDING}<h2>Analítica y publicidad</h2><ul><li>_ga</li></ul></body></html>`;
      const result = await readPassiveCookiePolicy(
        input([FOOTER_POLICY]),
        dependencies({ http: scriptedHttpPort([okResponse(body)]) }),
        ON,
      );
      expect(result).toMatchObject({ status: "read", declarations: [], declaredCount: 0 });
    });
  });

  describe("motivos cerrados de no lectura", () => {
    it("sin enlace candidato: not_found y ninguna ruta habitual probada", async () => {
      const http = scriptedHttpPort([]);
      const result = await readPassiveCookiePolicy(
        input([{ href: "https://tienda.example.es/ayuda", text: "Ayuda", location: "footer" }]),
        dependencies({ http }),
        ON,
      );
      expect(result).toEqual({ status: "not_read", reason: "not_found" });
      expect(http.calls).toEqual([]);
    });

    it("página 404: not_found", async () => {
      const result = await readPassiveCookiePolicy(
        input([FOOTER_POLICY]),
        dependencies({ http: scriptedHttpPort([statusResponse(404)]) }),
        ON,
      );
      expect(result).toEqual({ status: "not_read", reason: "not_found" });
    });

    it("respuesta de error o red caída: inaccessible", async () => {
      const result = await readPassiveCookiePolicy(
        input([FOOTER_POLICY]),
        dependencies({ http: scriptedHttpPort([failedResponse]) }),
        ON,
      );
      expect(result).toEqual({ status: "not_read", reason: "inaccessible" });
    });

    it("tipo de contenido no interpretable: not_interpretable", async () => {
      const pdf: PolicyHttpResponse = okResponse("%PDF-1.7", "application/pdf");
      const result = await readPassiveCookiePolicy(
        input([FOOTER_POLICY]),
        dependencies({ http: scriptedHttpPort([pdf]) }),
        ON,
      );
      expect(result).toEqual({ status: "not_read", reason: "not_interpretable" });
    });

    it("cáscara sin contenido y sin navegador inyectado: not_interpretable", async () => {
      const result = await readPassiveCookiePolicy(
        input([FOOTER_POLICY]),
        dependencies({ http: scriptedHttpPort([okResponse(SHELL_HTML)]) }),
        ON,
      );
      expect(result).toEqual({ status: "not_read", reason: "not_interpretable" });
    });

    it("cáscara con navegador que falla: inaccessible, con el navegador como única petición extra", async () => {
      const browser = scriptedBrowserPort({ kind: "failed" });
      const result = await readPassiveCookiePolicy(
        input([FOOTER_POLICY]),
        dependencies({ http: scriptedHttpPort([okResponse(SHELL_HTML)]), browser }),
        ON,
      );
      expect(result).toEqual({ status: "not_read", reason: "inaccessible" });
      expect(browser.calls).toEqual(["https://tienda.example.es/politica-cookies"]);
    });

    it("política enorme: too_large", async () => {
      const huge = "a".repeat(COOKIE_POLICY_PAGE_LIMITS.maxBytes + 1);
      const result = await readPassiveCookiePolicy(
        input([FOOTER_POLICY]),
        dependencies({ http: scriptedHttpPort([okResponse(huge)]) }),
        ON,
      );
      expect(result).toEqual({ status: "not_read", reason: "too_large" });
    });

    it("lectura lenta: read_limit_exceeded al agotarse el plazo de 10 s", async () => {
      const timers = new FakeTimers();
      const http = hangingHttpPort();
      const pending = readPassiveCookiePolicy(input([FOOTER_POLICY]), dependencies({ http, timers }), ON);
      timers.advance(COOKIE_POLICY_PAGE_LIMITS.timeMs);
      const result = await pending;
      expect(result).toEqual({ status: "not_read", reason: "read_limit_exceeded" });
    });

    it("más peticiones que el presupuesto por redirecciones: read_limit_exceeded", async () => {
      const http = scriptedHttpPort([
        redirectResponse("https://tienda.example.es/a"),
        redirectResponse("https://tienda.example.es/b"),
        redirectResponse("https://tienda.example.es/c"),
      ]);
      const result = await readPassiveCookiePolicy(input([FOOTER_POLICY]), dependencies({ http }), ON);
      expect(result).toEqual({ status: "not_read", reason: "read_limit_exceeded" });
    });
  });

  describe("registro mínimo y privacidad (R9, Q11)", () => {
    const SECRET_TEXT = "TEXTO_NO_PUBLICABLE_DE_LA_POLITICA";

    it("la salida no contiene el texto de la política, ni la URL ni citas", async () => {
      const body = `<html><body>${PADDING}<p>${SECRET_TEXT}</p><h2>Analítica</h2><ul><li>_ga</li></ul></body></html>`;
      const result = await readPassiveCookiePolicy(
        input([FOOTER_POLICY]),
        dependencies({ http: scriptedHttpPort([okResponse(body)]) }),
        ON,
      );
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain(SECRET_TEXT);
      expect(serialized).not.toContain("tienda.example.es");
      expect(serialized).not.toContain("https://");
      expect(serialized).toContain("_ga");
    });

    it("el hash coincide con el que calcula el lector de declaraciones sobre la misma página", async () => {
      const body = `<html><body>${PADDING}<h2>Publicidad</h2><ul><li>_fbp</li></ul></body></html>`;
      const result = await readPassiveCookiePolicy(
        input([FOOTER_POLICY]),
        dependencies({ http: scriptedHttpPort([okResponse(body)]) }),
        ON,
      );
      expect(result).toMatchObject({ status: "read", textSha256: hashOf(body) });
      expect(hashOf(body)).toMatch(/^[0-9a-f]{64}$/);
    });

    it("las claves del registro son solo las permitidas", async () => {
      const result = await readPassiveCookiePolicy(
        input([FOOTER_POLICY]),
        dependencies({ http: scriptedHttpPort([okResponse(USABLE_HTML_WITH_TABLE)]) }),
        ON,
      );
      expect(result.status === "read" ? Object.keys(result).sort() : []).toEqual([
        "declarations",
        "declaredCount",
        "source",
        "status",
        "technicalNames",
        "textSha256",
      ]);
    });
  });

  describe("no interacción (R8)", () => {
    it("con HTTP utilizable no se pide navegador", async () => {
      const browser = scriptedBrowserPort({ kind: "failed" });
      await readPassiveCookiePolicy(
        input([FOOTER_POLICY]),
        dependencies({ http: scriptedHttpPort([okResponse(USABLE_HTML_WITH_TABLE)]), browser }),
        ON,
      );
      expect(browser.calls).toEqual([]);
    });
  });
});
