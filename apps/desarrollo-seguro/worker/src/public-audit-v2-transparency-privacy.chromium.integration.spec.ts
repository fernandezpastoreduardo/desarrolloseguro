import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import { observePublicAuditV2BeforeChoice } from "./public-audit-v2-browser-observation.js";

/* Regla única de TR-A1 en Chromium real, contra un servidor y un proxy loopback, sin DNS ni red externa. */
const HOST = "scan-fixture.example.net";
const html = (body: string) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada</h1></main>${body}</body></html>`;
const filler = "Texto de relleno para que el documento se considere completo. ".repeat(8);
const POLICY = html(`<h2>Protección de datos</h2><p>${filler} El responsable del tratamiento es Fixture SL. Puede ejercer sus derechos de acceso y supresión.</p>`);
const NO_POLICY = html(`<h2>Aviso legal</h2><p>${filler} Titular: Fixture SL. Todos los derechos reservados.</p>`);
const WORD_ONLY = html(`<h2>Aviso legal</h2><p>${filler} Respetamos su privacidad. El responsable de la web ofrece estos derechos.</p>`);
const link = (href: string, text: string) => `<footer><a href="${href}">${text}</a></footer>`;

const chromiumLaunches = await chromium.launch().then(async (browser) => (await browser.close(), true), () => false);

describe.skipIf(!chromiumLaunches)("TR-A1 en Chromium real", () => {
  const servers: Server[] = [];
  afterEach(async () => {
    for (const server of servers.splice(0)) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
  const listen = async (server: Server) => {
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return (server.address() as AddressInfo).port;
  };

  /** `home` recibe el número de carga de la portada, desde 1. */
  const observe = async (home: (load: number) => string, documents: Record<string, string> = {}) => {
    let loads = 0;
    const fixturePort = await listen(createServer((request, response) => {
      if (request.url === "/colgada") return undefined;
      const body = request.url === "/" ? html(home(++loads)) : documents[request.url ?? ""];
      if (body === undefined) return response.writeHead(404).end();
      return response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(body);
    }));
    const proxy = createServer((request, response) => {
      const url = new URL(request.url ?? "");
      const upstream = httpRequest(
        { host: "127.0.0.1", port: fixturePort, path: url.pathname, method: request.method, headers: request.headers },
        (answer) => { response.writeHead(answer.statusCode ?? 502, answer.headers); answer.pipe(response); },
      );
      upstream.on("error", () => response.destroy());
      request.pipe(upstream);
    });
    proxy.on("connect", (_request, socket) => socket.destroy());
    const proxyPort = await listen(proxy);
    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${HOST}/`, proxyUrl: `http://127.0.0.1:${proxyPort}`, signal: new AbortController().signal,
      timeoutMs: 30_000, transparency: true,
    });
    expect(result.status).toBe("observed");
    const signals = result.transparency!.signals;
    return {
      a1: signals.find(({ code }) => code === "TR-A1")!,
      a2: signals.find(({ code }) => code === "TR-A2")!.state,
      cause: (result as { transparencyUnmeasured?: string[] }).transparencyUnmeasured?.find((entry) => entry.startsWith("TR-A1:")),
    };
  };
  const detected = { code: "TR-A1", state: "detected" };
  const inLegalTexts = { ...detected, legalTextsRead: true };

  it.each([
    ["sin ningún enlace ni mención", "<footer>Contacto</footer>"],
    ["con una mención sin enlace", "<footer>Su privacidad nos importa.</footer>"],
  ])("%s: detectada", { timeout: 120_000 }, async (_name, body) => {
    const result = await observe(() => body);

    expect(result.a1).toEqual(detected);
    expect(result.a2).toBe("not_applicable");
  });

  it.each([
    ["un texto legal con la política", link("/legal", "Aviso legal"), { "/legal": POLICY }, { state: "not_detected" }],
    ["uno de dos textos legales con la política", link("/legal", "Aviso legal") + link("/cookies", "Cookies"),
      { "/legal": NO_POLICY, "/cookies": POLICY }, { state: "not_detected" }],
    ["textos legales sin ella", link("/legal", "Aviso legal") + link("/cookies", "Cookies"),
      { "/legal": NO_POLICY, "/cookies": NO_POLICY }, inLegalTexts],
    ["un texto legal que solo nombra la privacidad", link("/legal", "Aviso legal"), { "/legal": WORD_ONLY }, inLegalTexts],
  ])("con %s", { timeout: 120_000 }, async (_name, body, documents, expected) => {
    expect((await observe(() => body, documents as Record<string, string>)).a1).toMatchObject(expected);
  });

  it.each([
    ["un texto legal en otro origen", link("http://otro.example.org/legal", "Aviso legal"), "legal_link_external"],
    ["un texto legal que no abre", link("/roto", "Aviso legal"), "legal_link_unread"],
    ["más textos legales que el máximo", link("/a", "Aviso legal") + link("/b", "Cookies") + link("/c", "Términos"), "legal_link_over_limit"],
    ["un control que podría abrirla", "<footer><button>Política de privacidad</button></footer>", "clickable_control"],
    // Enlace ofuscado (visto en una web real): texto pulsable sin `a` ni rol, que abre la página por script.
    ["un texto pulsable sin enlace", '<footer><span style="cursor:pointer" data-loc="eA==">Política de privacidad</span></footer>', "clickable_control"],
  ])("con %s: sin medir con causa", { timeout: 120_000 }, async (_name, body, cause) => {
    const result = await observe(() => body, { "/a": NO_POLICY, "/b": NO_POLICY, "/c": NO_POLICY });

    expect(result.a1.state).toBe("not_measured");
    expect(result.cause).toBe(`TR-A1:${cause}`);
  });

  it("un enlace externo a la política cuenta como enlace y no se comprueba que abra", { timeout: 120_000 }, async () => {
    const result = await observe(() => link("http://otro.example.org/privacidad", "Privacidad"));

    expect(result.a1.state).toBe("not_detected");
    expect(result.a2).toBe("not_measured");
  });

  it("un enlace que aparece al llegar al final cuenta", { timeout: 120_000 }, async () => {
    const lazy = `<div style="height:4000px"></div><footer id="pie"></footer><script>
      addEventListener("scroll", () => { if (scrollY + innerHeight > 3500) document.querySelector("#pie").innerHTML = '<a href="/p">Privacidad</a>'; });
    </script>`;

    expect((await observe(() => lazy)).a1.state).toBe("not_detected");
  });

  it("la ausencia vista en una sola carga completa no basta", { timeout: 120_000 }, async () => {
    // La segunda carga no termina: su imagen no responde nunca.
    const result = await observe((load) => load === 1 ? "<footer>Contacto</footer>" : '<img src="/colgada" alt="">');

    expect(result.a1.state).toBe("not_measured");
    expect(result.cause).toBe("TR-A1:second_load_failed");
  });

  it("dos cargas que no concuerdan: sin medir", { timeout: 120_000 }, async () => {
    const result = await observe((load) => load === 1 ? "<footer>Contacto</footer>" : link("/legal", "Aviso legal"), { "/legal": NO_POLICY });

    expect(result.a1.state).toBe("not_measured");
    expect(result.cause).toBe("TR-A1:loads_disagree");
  });
});
