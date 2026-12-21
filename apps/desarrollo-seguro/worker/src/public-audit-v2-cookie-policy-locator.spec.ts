import { describe, expect, it } from "vitest";
import { locateAndReadCookiePolicy } from "./public-audit-v2-cookie-policy-locator.js";
import type { PolicyPageLink } from "./public-audit-v2-cookie-policy-link-selector.js";
import {
  FakeTimers,
  SHELL_HTML,
  USABLE_HTML_WITH_TABLE,
  okResponse,
  redirectResponse,
  scriptedBrowserPort,
  scriptedHttpPort,
  statusResponse,
} from "./public-audit-v2-cookie-policy-page-fixtures.js";

const SITE = "tienda.example.es";
const COOKIEBOT_LINK = "https://consent.cookiebot.com/declaracion/cookies";

function input(links: readonly PolicyPageLink[]) {
  return { siteHostname: SITE, links };
}

const SITE_FOOTER_LINK: PolicyPageLink = {
  href: "https://tienda.example.es/politica-de-cookies",
  text: "Política de cookies",
  location: "footer",
};

describe("localización y lectura de la política de cookies", () => {
  it("sin enlace candidato no lee nada y no prueba rutas habituales", async () => {
    const http = scriptedHttpPort([]);
    const result = await locateAndReadCookiePolicy(
      input([{ href: "https://tienda.example.es/ayuda", text: "Ayuda", location: "footer" }]),
      { http, timers: new FakeTimers() },
    );
    expect(result).toEqual({ status: "not_read", reason: "not_found", selection: { status: "none" } });
    expect(http.calls).toEqual([]);
  });

  it("lee la página del enlace seleccionado y devuelve la selección con los desempates", async () => {
    const http = scriptedHttpPort([okResponse(USABLE_HTML_WITH_TABLE)]);
    const result = await locateAndReadCookiePolicy(
      input([
        SITE_FOOTER_LINK,
        { href: "https://tienda.example.es/otra-cookies", text: "Cookies", location: "footer" },
      ]),
      { http, timers: new FakeTimers() },
    );
    expect(result).toEqual({
      status: "read",
      selection: {
        status: "selected",
        url: "https://tienda.example.es/politica-de-cookies",
        priority: 2,
        tieBreak: true,
        otherCandidatesCount: 1,
      },
      page: {
        format: "html",
        body: USABLE_HTML_WITH_TABLE,
        source: "http",
        requestsCount: 1,
        redirectCount: 0,
      },
    });
    expect(http.calls.map((call) => call.url)).toEqual(["https://tienda.example.es/politica-de-cookies"]);
  });

  it("lee la declaración del CMP reconocido cuando es el enlace de mayor prioridad", async () => {
    const http = scriptedHttpPort([okResponse(USABLE_HTML_WITH_TABLE)]);
    const result = await locateAndReadCookiePolicy(
      input([
        SITE_FOOTER_LINK,
        { href: COOKIEBOT_LINK, text: "Cookies", location: "other" },
      ]),
      { http, timers: new FakeTimers() },
    );
    expect(result).toMatchObject({
      status: "read",
      selection: { url: COOKIEBOT_LINK, priority: 1, otherCandidatesCount: 1 },
    });
  });

  it("admite una redirección del enlace a un CMP reconocido", async () => {
    const http = scriptedHttpPort([
      redirectResponse(COOKIEBOT_LINK),
      okResponse(USABLE_HTML_WITH_TABLE),
    ]);
    const result = await locateAndReadCookiePolicy(input([SITE_FOOTER_LINK]), {
      http,
      timers: new FakeTimers(),
    });
    expect(result).toMatchObject({ status: "read", page: { requestsCount: 2, redirectCount: 1 } });
  });

  it("una página 404 es no encontrada y conserva la selección", async () => {
    const http = scriptedHttpPort([statusResponse(404)]);
    const result = await locateAndReadCookiePolicy(input([SITE_FOOTER_LINK]), {
      http,
      timers: new FakeTimers(),
    });
    expect(result).toMatchObject({
      status: "not_read",
      reason: "not_found",
      selection: { status: "selected", priority: 2 },
    });
  });

  it("una página sin contenido utilizable pasa al navegador a través de la composición", async () => {
    const http = scriptedHttpPort([okResponse(SHELL_HTML)]);
    const browser = scriptedBrowserPort({ kind: "rendered", html: USABLE_HTML_WITH_TABLE, exceededLimit: false });
    const result = await locateAndReadCookiePolicy(input([SITE_FOOTER_LINK]), {
      http,
      browser,
      timers: new FakeTimers(),
    });
    expect(result).toMatchObject({ status: "read", page: { source: "browser", requestsCount: 2 } });
  });
});
