import { describe, expect, it } from "vitest";
import { readCookiePolicyPage } from "./public-audit-v2-cookie-policy-page-reader.js";
import type { CookiePolicyPageReaderDependencies } from "./public-audit-v2-cookie-policy-page-reader.js";
import {
  COOKIE_POLICY_PAGE_LIMITS,
} from "./public-audit-v2-cookie-policy-page-port.js";
import {
  FakeTimers,
  SHELL_HTML,
  USABLE_HTML_TEXT,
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

const START = "https://tienda.example.es/cookies";
const ALLOWED = new Set(["tienda.example.es", "cmp.example"]);

function dependencies(
  overrides: Partial<CookiePolicyPageReaderDependencies> & Pick<CookiePolicyPageReaderDependencies, "http">,
): CookiePolicyPageReaderDependencies {
  return { allowedHostnames: ALLOWED, timers: new FakeTimers(), ...overrides };
}

describe("lectura de una página de política de cookies", () => {
  it("lee por HTTP directo una página con tabla y no usa el navegador", async () => {
    const http = scriptedHttpPort([okResponse(USABLE_HTML_WITH_TABLE)]);
    const browser = scriptedBrowserPort({ kind: "failed" });
    const result = await readCookiePolicyPage(START, dependencies({ http, browser }));
    expect(result).toEqual({
      status: "read",
      page: {
        format: "html",
        body: USABLE_HTML_WITH_TABLE,
        source: "http",
        requestsCount: 1,
        redirectCount: 0,
      },
    });
    expect(browser.calls).toEqual([]);
  });

  it("lee texto plano utilizable con formato text", async () => {
    const body = "Cookies analíticas y de publicidad. ".repeat(10);
    const result = await readCookiePolicyPage(
      START,
      dependencies({ http: scriptedHttpPort([okResponse(body, "text/plain; charset=utf-8")]) }),
    );
    expect(result).toMatchObject({ status: "read", page: { format: "text", body } });
  });

  it("sigue una redirección dentro de los hosts permitidos y cuenta las peticiones", async () => {
    const http = scriptedHttpPort([
      redirectResponse("https://tienda.example.es/politica/cookies"),
      okResponse(USABLE_HTML_TEXT),
    ]);
    const result = await readCookiePolicyPage(START, dependencies({ http }));
    expect(result).toMatchObject({ status: "read", page: { requestsCount: 2, redirectCount: 1 } });
    expect(http.calls.map((call) => call.url)).toEqual([START, "https://tienda.example.es/politica/cookies"]);
  });

  it("acepta una redirección hacia el CMP oficial recibido por parámetro", async () => {
    const http = scriptedHttpPort([
      redirectResponse("https://cmp.example/declaracion", 302),
      okResponse(USABLE_HTML_TEXT),
    ]);
    const result = await readCookiePolicyPage(START, dependencies({ http }));
    expect(result).toMatchObject({ status: "read", page: { redirectCount: 1 } });
  });

  it("una redirección fuera de los hosts permitidos termina como inaccesible sin seguirla", async () => {
    const http = scriptedHttpPort([redirectResponse("https://otro.example/cookies")]);
    const result = await readCookiePolicyPage(START, dependencies({ http }));
    expect(result).toEqual({ status: "not_read", reason: "inaccessible" });
    expect(http.calls).toHaveLength(1);
  });

  it.each([
    ["http", "http://tienda.example.es/cookies"],
    ["credenciales", "https://u:p@tienda.example.es/cookies"],
    ["IP privada", "https://10.0.0.1/cookies"],
    ["metadata", "https://169.254.169.254/latest/meta-data/"],
    ["puerto", "https://tienda.example.es:8443/cookies"],
  ])("una redirección con destino no admitido (%s) es inaccesible", async (_label, location) => {
    const http = scriptedHttpPort([redirectResponse(location)]);
    const result = await readCookiePolicyPage(START, dependencies({ http }));
    expect(result).toEqual({ status: "not_read", reason: "inaccessible" });
    expect(http.calls).toHaveLength(1);
  });

  it("una redirección sin cabecera Location es inaccesible", async () => {
    const http = scriptedHttpPort([statusResponse(302)]);
    expect(await readCookiePolicyPage(START, dependencies({ http }))).toEqual({
      status: "not_read",
      reason: "inaccessible",
    });
  });

  it("como mucho tres peticiones, contando redirecciones: una cuarta petición supera el límite de lectura", async () => {
    const http = scriptedHttpPort([
      redirectResponse("https://tienda.example.es/a"),
      redirectResponse("https://tienda.example.es/b"),
      redirectResponse("https://tienda.example.es/c"),
      okResponse(USABLE_HTML_TEXT),
    ]);
    const result = await readCookiePolicyPage(START, dependencies({ http }));
    expect(result).toEqual({ status: "not_read", reason: "read_limit_exceeded" });
    expect(http.calls).toHaveLength(COOKIE_POLICY_PAGE_LIMITS.maxRequests);
  });

  it("tres peticiones con la última respuesta utilizable se leen dentro del límite", async () => {
    const http = scriptedHttpPort([
      redirectResponse("https://tienda.example.es/a"),
      redirectResponse("https://tienda.example.es/b"),
      okResponse(USABLE_HTML_TEXT),
    ]);
    expect(await readCookiePolicyPage(START, dependencies({ http }))).toMatchObject({
      status: "read",
      page: { requestsCount: 3, redirectCount: 2 },
    });
  });

  it.each([
    [404, "not_found"],
    [410, "not_found"],
    [500, "inaccessible"],
    [403, "inaccessible"],
    [304, "inaccessible"],
  ])("el estado HTTP %i produce el motivo %s", async (status, reason) => {
    const http = scriptedHttpPort([statusResponse(status)]);
    expect(await readCookiePolicyPage(START, dependencies({ http }))).toEqual({
      status: "not_read",
      reason,
    });
  });

  it("un fallo de transporte es inaccesible", async () => {
    const http = scriptedHttpPort([failedResponse]);
    expect(await readCookiePolicyPage(START, dependencies({ http }))).toEqual({
      status: "not_read",
      reason: "inaccessible",
    });
  });

  it("un cuerpo que supera 1 MiB es demasiado grande", async () => {
    const http = scriptedHttpPort([
      { kind: "response", status: 200, contentType: "text/html", location: undefined, body: "x", exceededLimit: true },
    ]);
    expect(await readCookiePolicyPage(START, dependencies({ http }))).toEqual({
      status: "not_read",
      reason: "too_large",
    });
  });

  it("un cuerpo de más de 1 MiB en bytes aunque el puerto no lo marque también es demasiado grande", async () => {
    const huge = "é".repeat(COOKIE_POLICY_PAGE_LIMITS.maxBytes / 2 + 10);
    const http = scriptedHttpPort([okResponse(huge)]);
    expect(await readCookiePolicyPage(START, dependencies({ http }))).toEqual({
      status: "not_read",
      reason: "too_large",
    });
  });

  it("un cuerpo exactamente de 1 MiB no es demasiado grande", async () => {
    const exact = "a".repeat(COOKIE_POLICY_PAGE_LIMITS.maxBytes);
    const http = scriptedHttpPort([okResponse(exact, "text/plain")]);
    expect(await readCookiePolicyPage(START, dependencies({ http }))).toMatchObject({
      status: "read",
      page: { format: "text" },
    });
  });

  it("un tipo de contenido que no es HTML ni texto no es interpretable", async () => {
    const http = scriptedHttpPort([okResponse("%PDF-1.7", "application/pdf")]);
    expect(await readCookiePolicyPage(START, dependencies({ http }))).toEqual({
      status: "not_read",
      reason: "not_interpretable",
    });
  });

  it("sin navegador, un HTML sin tablas ni texto utilizable no es interpretable", async () => {
    const http = scriptedHttpPort([okResponse(SHELL_HTML)]);
    expect(await readCookiePolicyPage(START, dependencies({ http }))).toEqual({
      status: "not_read",
      reason: "not_interpretable",
    });
  });

  it("recurre al navegador solo si la lectura HTTP no es utilizable y cuenta su petición", async () => {
    const http = scriptedHttpPort([okResponse(SHELL_HTML)]);
    const browser = scriptedBrowserPort({ kind: "rendered", html: USABLE_HTML_WITH_TABLE, exceededLimit: false });
    const result = await readCookiePolicyPage(START, dependencies({ http, browser }));
    expect(result).toEqual({
      status: "read",
      page: {
        format: "html",
        body: USABLE_HTML_WITH_TABLE,
        source: "browser",
        requestsCount: 2,
        redirectCount: 0,
      },
    });
    expect(browser.calls).toEqual([START]);
  });

  it("si el navegador no puede renderizar la página es inaccesible", async () => {
    const http = scriptedHttpPort([okResponse(SHELL_HTML)]);
    const browser = scriptedBrowserPort({ kind: "failed" });
    expect(await readCookiePolicyPage(START, dependencies({ http, browser }))).toEqual({
      status: "not_read",
      reason: "inaccessible",
    });
  });

  it("si el navegador supera el tamaño la página es demasiado grande", async () => {
    const http = scriptedHttpPort([okResponse(SHELL_HTML)]);
    const browser = scriptedBrowserPort({ kind: "rendered", html: "x", exceededLimit: true });
    expect(await readCookiePolicyPage(START, dependencies({ http, browser }))).toEqual({
      status: "not_read",
      reason: "too_large",
    });
  });

  it("si el navegador tampoco obtiene texto utilizable no es interpretable", async () => {
    const http = scriptedHttpPort([okResponse(SHELL_HTML)]);
    const browser = scriptedBrowserPort({ kind: "rendered", html: SHELL_HTML, exceededLimit: false });
    expect(await readCookiePolicyPage(START, dependencies({ http, browser }))).toEqual({
      status: "not_read",
      reason: "not_interpretable",
    });
  });

  it("si las redirecciones agotan el presupuesto no se abre el navegador", async () => {
    const http = scriptedHttpPort([
      redirectResponse("https://tienda.example.es/a"),
      redirectResponse("https://tienda.example.es/b"),
      okResponse(SHELL_HTML),
    ]);
    const browser = scriptedBrowserPort({ kind: "rendered", html: USABLE_HTML_WITH_TABLE, exceededLimit: false });
    expect(await readCookiePolicyPage(START, dependencies({ http, browser }))).toEqual({
      status: "not_read",
      reason: "read_limit_exceeded",
    });
    expect(browser.calls).toEqual([]);
  });

  it("una URL de inicio fuera de la lista permitida no se pide", async () => {
    const http = scriptedHttpPort([]);
    expect(await readCookiePolicyPage("https://otro.example/cookies", dependencies({ http }))).toEqual({
      status: "not_read",
      reason: "inaccessible",
    });
    expect(http.calls).toEqual([]);
  });

  it("tras 10 s sin respuesta la lectura supera el límite de lectura y cancela la petición", async () => {
    const timers = new FakeTimers();
    const http = hangingHttpPort();
    const pending = readCookiePolicyPage(START, dependencies({ http, timers }));

    timers.advance(COOKIE_POLICY_PAGE_LIMITS.timeMs - 1);
    expect(timers.pendingCount).toBe(1);
    timers.advance(1);

    expect(await pending).toEqual({ status: "not_read", reason: "read_limit_exceeded" });
    expect(http.calls[0].signal.aborted).toBe(true);
    expect(timers.pendingCount).toBe(0);
  });

  it("una respuesta que llega después de 10 s no se acepta y no se lanza otra petición", async () => {
    const timers = new FakeTimers();
    const http = scriptedHttpPort([
      () => {
        timers.advance(COOKIE_POLICY_PAGE_LIMITS.timeMs);
        return redirectResponse("https://tienda.example.es/otra");
      },
      okResponse(USABLE_HTML_TEXT),
    ]);
    expect(await readCookiePolicyPage(START, dependencies({ http, timers }))).toEqual({
      status: "not_read",
      reason: "read_limit_exceeded",
    });
    expect(http.calls).toHaveLength(1);
  });

  it("el plazo de 10 s incluye la lectura con navegador", async () => {
    const timers = new FakeTimers();
    const http = scriptedHttpPort([okResponse(SHELL_HTML)]);
    const hanging = {
      render: () => new Promise<never>(() => undefined),
    };
    const pending = readCookiePolicyPage(START, dependencies({ http, timers, browser: hanging }));
    timers.advance(COOKIE_POLICY_PAGE_LIMITS.timeMs);
    expect(await pending).toEqual({ status: "not_read", reason: "read_limit_exceeded" });
  });

  it("pasa al puerto HTTP el límite de tamaño y una señal de cancelación", async () => {
    let seen: { maxBytes: number; aborted: boolean } | undefined;
    const http = {
      get: async (_url: URL, options: { signal: AbortSignal; maxBytes: number }): Promise<PolicyHttpResponse> => {
        seen = { maxBytes: options.maxBytes, aborted: options.signal.aborted };
        return okResponse(USABLE_HTML_TEXT);
      },
    };
    await readCookiePolicyPage(START, dependencies({ http }));
    expect(seen).toEqual({ maxBytes: COOKIE_POLICY_PAGE_LIMITS.maxBytes, aborted: false });
  });
});
