import { existsSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chromium } from "playwright";
import { observePublicAuditV2BeforeChoice } from "./public-audit-v2-browser-observation.js";
import { createPublicAuditV2RejectAfterObserve, type PublicAuditV2RejectDiagnosticWriter } from "./public-audit-v2-consent-reject-step.js";
import { observationIssues } from "./public-audit-v2-browser-observation-validator.js";
import { buildPublicAuditV2EquivalentOptionFact } from "./public-audit-v2-consent-equivalent-fact.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

/*
 * Chromium real contra un servidor loopback, a través de un proxy HTTP loopback que este test levanta. Sin red externa.
 * El banner de la página siembra una cookie antes del clic; «Rechazar» la borra, crea otra, escribe almacenamiento y
 * dispara una petición de tercero posterior al clic.
 */
const FIXTURE_HOST = "scan-fixture.example.net";
const TRACKER_HOST = "tracker.example.org";
const SEED_COOKIE_VALUE = "ds-seed-cookie-value-4c1e";
const AFTER_COOKIE_VALUE = "ds-after-cookie-value-8b2d";
const SECRET_STORAGE = "ds-reject-storage-value-17fa";
const SECRET_QUERY = "ds-secret-query-value-63e0";
const PAGE_TITLE = "Titulo de prueba del banner";
const chromiumAvailable = existsSync(chromium.executablePath());

const BANNER_SCRIPT = `
<script>
document.querySelector("button").addEventListener("click", () => {
  document.cookie = "ds_consent_seed=; Path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  document.cookie = "ds_after_reject=${AFTER_COOKIE_VALUE}; Path=/";
  localStorage.setItem("ds_reject_key", "${SECRET_STORAGE}");
  const beacon = new Image();
  beacon.src = "http://${TRACKER_HOST}/beacon.gif?uid=${SECRET_QUERY}";
});
</script>`;

function page(body: string, extraHead = ""): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${PAGE_TITLE}</title>${extraHead}</head><body><main><h1>Portada de prueba</h1>${body}</main></body></html>`;
}

// El texto pulsado solo sale como `clicked.label` (evidencia `consentClicks`), en ningún otro campo del resultado.
function expectLabelOnlyAsClicked(result: Awaited<ReturnType<typeof observePublicAuditV2BeforeChoice>>, label: string): void {
  if (result.afterReject?.status !== "applied") throw new Error("afterReject_not_applied");
  const { clicked, ...afterReject } = result.afterReject;
  expect(clicked?.label).toBe(label);
  expect(JSON.stringify({ ...result, afterReject })).not.toContain(label);
}

describe.skipIf(!chromiumAvailable)("public audit V2 consent reject step Chromium integration", () => {
  const servers: Server[] = [];
  /** Conexiones que los proxies de prueba dejan abiertas: se destruyen antes de cerrar los servidores. */
  const openSockets: Socket[] = [];

  afterEach(async () => {
    for (const socket of openSockets.splice(0)) socket.destroy();
    for (const server of servers.splice(0)) await closeServer(server);
  });

  it("applies the reject click once, reads state after it and reports only post-click third-party requests", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url?.startsWith("/pixel.gif") || request.url?.startsWith("/beacon.gif")) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url === "/banner") {
        response.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "set-cookie": `ds_consent_seed=${SEED_COOKIE_VALUE}; Path=/; SameSite=Lax`,
        });
        response.end(page(`<button type="button">Rechazar</button>
<img alt="" src="http://${TRACKER_HOST}/pixel.gif?uid=${SECRET_QUERY}">${BANNER_SCRIPT}`));
        return;
      }
      response.writeHead(404);
      response.end();
    });
    const { proxyUrl, proxiedHostnames } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/banner`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      afterObserve: createPublicAuditV2RejectAfterObserve(),
    });

    expect(result.status).toBe("observed");
    expect(result.cookies).toEqual([expect.objectContaining({ name: "ds_consent_seed", domain: FIXTURE_HOST })]);
    expect(result.thirdPartyRequests).toEqual([
      expect.objectContaining({ hostname: TRACKER_HOST, outcome: "completed", hasIdentifierParam: true }),
    ]);
    expect(result.afterReject).toBeDefined();
    expect(result.afterReject).toMatchObject({ status: "applied", pageLoad: "complete", pendingRequestCount: 0 });
    if (result.afterReject?.status !== "applied") throw new Error("afterReject_not_applied");
    // Lecturas tras el clic: la cookie sembrada desaparece y aparecen la nueva y el almacenamiento escrito por el clic.
    expect(result.afterReject.cookies.map((cookie) => cookie.name).sort()).toEqual(["ds_after_reject"]);
    expect(result.afterReject.webStorage).toEqual([
      { storageKind: "local_storage", keyName: "ds_reject_key", hostname: FIXTURE_HOST },
    ]);
    // Delta: solo la petición del clic; la imagen de la carga previa no aparece en el bloque posterior.
    expect(result.afterReject.thirdPartyRequests).toEqual([
      expect.objectContaining({ hostname: TRACKER_HOST, hasIdentifierParam: true }),
    ]);
    expect(result.afterReject.thirdPartyRequests).toHaveLength(1);
    expect(proxiedHostnames.filter((hostname) => hostname === TRACKER_HOST)).toHaveLength(2);
    // Salida serializada: sin valores de cookies, almacenamiento, consultas ni textos de la página.
    const serialized = JSON.stringify(result);
    for (const secret of [SEED_COOKIE_VALUE, AFTER_COOKIE_VALUE, SECRET_STORAGE, SECRET_QUERY, PAGE_TITLE, "Portada de prueba"]) {
      expect(serialized).not.toContain(secret);
    }
    expectLabelOnlyAsClicked(result, "Rechazar");
  });

  it("conserva como intento los POST bloqueados antes de elegir (sendBeacon y fetch keepalive)", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url !== "/beacons") {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(page(`<script>
navigator.sendBeacon("http://${TRACKER_HOST}/beacon?uid=${SECRET_QUERY}", "en=page_view");
fetch("http://keepalive.example.org/collect", { method: "POST", mode: "no-cors", keepalive: true, body: "en=page_view" })
  .catch(() => undefined);
</script>`));
    });
    const { proxyUrl, proxiedHostnames } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/beacons`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      consentStage: true,
    });

    expect(result.status).toBe("observed");
    expect([...result.thirdPartyRequests].sort((a, b) => a.hostname.localeCompare(b.hostname))).toEqual([
      expect.objectContaining({ hostname: "keepalive.example.org", outcome: "blocked", statusCode: null }),
      expect.objectContaining({ hostname: TRACKER_HOST, resourceType: "other", outcome: "blocked", statusCode: null, hasIdentifierParam: true }),
    ]);
    expect(proxiedHostnames).not.toContain(TRACKER_HOST);
    expect(proxiedHostnames).not.toContain("keepalive.example.org");
    expect(observationIssues(result, { afterRejectRequested: false, consentStageRequested: true })).toEqual([]);
    expect(JSON.stringify(result)).not.toContain(SECRET_QUERY);
  });

  it("lists the blocked GA4 POST after rejecting and marks it when it carries a stored identifier", { timeout: 60_000 }, async () => {
    const stored = "1234567890.1700000000";
    const fixture = createServer((request, response) => {
      if (request.url !== "/blocked") {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(page(`<button type="button">Rechazar</button><script>
const cid = () => (/_ga=GA1\\.1\\.([0-9.]+)/.exec(document.cookie) || [])[1];
const send = () => fetch("https://www.google-analytics.com/g/collect?cid=" + cid(),
  { method: "POST", mode: "no-cors", body: "en=page_view" }).catch(() => undefined);
if (cid()) send();
document.querySelector("button").addEventListener("click", () => { document.cookie = "_ga=GA1.1.${stored}; Path=/"; send(); });
</script>`));
    });
    const { proxyUrl, proxiedHostnames } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/blocked`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      cookieless: { catalog: createDefaultPublicAuditTrackerCatalogV2() },
      afterObserve: createPublicAuditV2RejectAfterObserve(),
    });

    if (result.afterReject?.status !== "applied") throw new Error("afterReject_not_applied");
    expect(result.afterReject.thirdPartyRequests).toEqual([
      expect.objectContaining({ hostname: "www.google-analytics.com", outcome: "blocked", statusCode: null }),
    ]);
    expect(result.afterReject.cookielessIdentifier).toEqual({ status: "measured", completedProofs: ["stored"], providers: [] });
    expect(result.afterReject.cookielessAttemptedProviders).toEqual(["google-analytics"]);
    expect(proxiedHostnames).not.toContain("www.google-analytics.com");
    expect(observationIssues(result, { afterRejectRequested: true, cookielessRequested: true })).toEqual([]);
    expect(JSON.stringify(result)).not.toContain(stored);
  });

  it("reports control_not_found and no reads when the page has no reject control", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url !== "/plain") {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(page(`<button type="button">Configurar</button>`));
    });
    const { proxyUrl } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/plain`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      afterObserve: createPublicAuditV2RejectAfterObserve(),
    });

    expect(result.status).toBe("observed");
    expect(result.afterReject).toEqual({ status: "control_not_found" });
  });

  // Segundo nivel (CAP3). «Configurar» (nombre aprobado) dentro de un diálogo de cookies abre un panel con «Rechazar todo».
  const SECOND_LEVEL_DIALOG = `<style>button{min-width:120px;min-height:32px}</style>
<section role="dialog" aria-label="Cookies" id="cookie-dialog">
<p>Usamos cookies para medir la audiencia.</p>
<button type="button" id="open-in">Configurar</button>
<div id="cookie-panel" hidden><button type="button" id="reject-in">Rechazar todo</button></div>
</section>
<script>
document.getElementById("open-in").addEventListener("click", () => { document.getElementById("cookie-panel").hidden = false; });
document.getElementById("reject-in").addEventListener("click", () => {
  document.cookie = "ds_consent_seed=; Path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  document.cookie = "ds_after_reject=${AFTER_COOKIE_VALUE}; Path=/";
});
</script>`;
  // «Settings» (nombre aprobado) de un reproductor, fuera de cualquier contenedor de consentimiento: nunca se clica.
  const PLAYER_SETTINGS_PAGE = `<style>button{min-width:120px;min-height:32px}</style>
<section class="video-player"><p>Reproductor</p>
<button type="button" id="open-out">Settings</button>
<div id="player-panel" hidden><button type="button" id="reject-out">Rechazar todo</button></div>
</section>
<script>
document.getElementById("open-out").addEventListener("click", () => { document.getElementById("player-panel").hidden = false; });
</script>`;

  it("with the locator flag on, opens the second level inside a cookie dialog and applies the reject click", { timeout: 60_000 }, async () => {
    const result = await observeFixturePage("/second-level", SECOND_LEVEL_DIALOG, true);

    expect(result.status).toBe("observed");
    expect(result.afterReject).toMatchObject({ status: "applied", pageLoad: "complete" });
    if (result.afterReject?.status !== "applied") throw new Error("afterReject_not_applied");
    expect(result.afterReject.cookies.map((cookie) => cookie.name)).toEqual(["ds_after_reject"]);
    expectLabelOnlyAsClicked(result, "Rechazar todo");
  });

  it("with the locator flag off, the same cookie dialog stays control_not_found with no opening click", { timeout: 60_000 }, async () => {
    const result = await observeFixturePage("/second-level-off", SECOND_LEVEL_DIALOG, false);

    expect(result.afterReject).toEqual({ status: "control_not_found" });
  });

  it("with the locator on and the second layer flag off, there is no opening click", { timeout: 60_000 }, async () => {
    const result = await observeFixturePage("/second-layer-flag-off", SECOND_LEVEL_DIALOG, true, undefined, false);

    expect(result.afterReject).toEqual({ status: "control_not_found" });
  });

  it("with the locator flag on, does not click an opener outside a consent container", { timeout: 60_000 }, async () => {
    const result = await observeFixturePage("/player-settings", PLAYER_SETTINGS_PAGE, true);

    expect(result.afterReject).toEqual({ status: "control_not_found" });
  });

  // Un panel que solo permite rechazar finalidad por finalidad: nunca se pulsa ninguna.
  const PER_PURPOSE_DIALOG = `<style>button{min-width:120px;min-height:32px}</style>
<section role="dialog" aria-label="Cookies" id="cookie-dialog">
<p>Usamos cookies.</p><button type="button" id="open-in">Configurar</button>
<div id="cookie-panel" hidden><fieldset><legend>Analítica</legend><button type="button">Rechazar</button></fieldset>
<fieldset><legend>Publicidad</legend><button type="button">Rechazar</button></fieldset></div></section>
<script>
document.getElementById("open-in").addEventListener("click", () => { document.getElementById("cookie-panel").hidden = false; });
for (const button of document.querySelectorAll("fieldset button")) button.addEventListener("click", () => { document.cookie = "ds_per_purpose=1; Path=/"; });
</script>`;

  it("with the locator flag on, never rejects purpose by purpose in the second level", { timeout: 60_000 }, async () => {
    const result = await observeFixturePage("/per-purpose", PER_PURPOSE_DIALOG, true);

    expect(result.afterReject).toMatchObject({ status: "control_ambiguous" });
  });

  // Panel de segunda capa con el contenido dado; cualquier rechazo pulsado deja una cookie.
  const secondLayer = (opener: string, panel: string): string => `<style>button{min-width:120px;min-height:32px}</style>
<section role="dialog" aria-label="Cookies" id="cookie-dialog"><p>Usamos cookies.</p><button type="button" id="open-in">${opener}</button>
<div id="cookie-panel" hidden>${panel}</div></section>
<script>
document.getElementById("open-in").addEventListener("click", () => { document.getElementById("cookie-panel").hidden = false; });
for (const button of document.querySelectorAll("#cookie-panel button")) button.addEventListener("click", () => {
  document.cookie = "ds_clicked_" + button.id + "=1; Path=/";
});
</script>`;
  const TOGGLES = `<label><input type="checkbox"> Analítica</label><label><input type="checkbox"> Publicidad</label>`;

  it.each([
    ["casillas", TOGGLES],
    ["interruptores", `<div role="switch" aria-checked="false" tabindex="0">Analítica</div>`],
  ])("second level: a bare «Rechazar» next to per-purpose controls (%s) is never clicked", { timeout: 60_000 }, async (_, toggles) => {
    const result = await observeFixturePage("/bare-toggles", secondLayer("Configurar", `${toggles}<button type="button" id="bare">Rechazar</button>`), true);

    expect(result.afterReject).toMatchObject({ status: "control_ambiguous" });
  });

  it.each([
    ["bare «Rechazar» without any per-purpose control", "Configurar", `<button type="button" id="bare">Rechazar</button>`, "bare"],
    ["explicit global reject next to per-purpose controls and rows", "Configurar",
      `${TOGGLES}<button type="button" id="row">Rechazar</button><button type="button" id="global">Rechazar todo</button>`, "global"],
    ["Catalan opener and global reject", "Personalitza", `${TOGGLES}<button type="button" id="global">Rebutja-ho tot</button>`, "global"],
  ])("second level: clicks the %s", { timeout: 60_000 }, async (_, opener, panel, clicked) => {
    const result = await observeFixturePage("/global", secondLayer(opener, panel), true);

    expect(result.afterReject).toMatchObject({ status: "applied" });
    if (result.afterReject?.status !== "applied") throw new Error("afterReject_not_applied");
    expect(result.afterReject.cookies.map((cookie) => cookie.name).sort()).toEqual([`ds_clicked_${clicked}`, "ds_consent_seed"]);
  });

  it.each([
    ["Solo necesarias", "solo necesarias"],
    ["Continuar sin aceptar", "continuar sin aceptar"],
    ["Només necessàries", "nomes necessaries"],
    ["Onartu gabe jarraitu", "onartu gabe jarraitu"],
    ["Solo las necesarias", "solo las necesarias"],
    ["Solo cookies necesarias", "solo cookies necesarias"],
    ["Només les necessàries", "nomes les necessaries"],
    ["Beharrezko cookieak soilik", "beharrezko cookieak soilik"],
    ["Únicamente las imprescindibles", "unicamente las imprescindibles"],
  ])("second level: «%s» counts as a global reject next to per-purpose controls and is recorded", { timeout: 60_000 }, async (label, expression) => {
    const diagnostics: unknown[] = [];
    const result = await observeFixturePage("/only-necessary",
      secondLayer("Configurar", `${TOGGLES}<button type="button" id="global">${label}</button>`), true, (entry) => diagnostics.push(entry));

    expect(result.afterReject).toMatchObject({ status: "applied" });
    expect(diagnostics).toContainEqual({ type: "public_audit_v2_reject_step", outcome: "second_layer_reject_clicked", expression });
  });

  it.each(["Guardar", "Guardar preferencias", "Confirmar mi selección", "Solo las seleccionadas", "Solo técnicas", "Solo cookies funcionales"])(
    "second level: «%s» is never clicked", { timeout: 60_000 }, async (label) => {
      const result = await observeFixturePage("/save", secondLayer("Configurar", `${TOGGLES}<button type="button" id="save">${label}</button>`), true);

      expect(result.afterReject).toMatchObject({ status: "control_not_found" });
    });

  // Sin rechazo en ninguna capa: la opción equivalente se pulsa y se anota aparte; el estado sigue sin ser «applied».
  const equivalent = (buttons: string, onClick = "", notice = "Usamos cookies."): string =>
    `<style>button{min-width:120px;min-height:32px}</style>
<section role="dialog" aria-label="Cookies" id="cookie-dialog"><p>${notice}</p>${buttons}</section>
<script>for (const button of document.querySelectorAll("#cookie-dialog button")) button.addEventListener("click", () => {
  document.cookie = "ds_clicked_" + button.id + "=1; Path=/"; ${onClick}
});</script>`;
  const factOf = (result: Awaited<ReturnType<typeof observeFixturePage>>) => buildPublicAuditV2EquivalentOptionFact(
    result.afterReject!, FIXTURE_HOST, createDefaultPublicAuditTrackerCatalogV2());

  it.each([
    ["technical only that complies", "Solo técnicas", "", "technical_only", []],
    ["technical only that leaves _ga", "Solo cookies técnicas", `document.cookie = "_ga=GA1.1.1; Path=/";`, "technical_only", ["analytics"]],
    ["functional only that leaves advertising", "Solo funcionales", `document.cookie = "_ttp=abc123; Path=/";`, "functional_only", ["advertising"]],
  ])("equivalent option: %s", { timeout: 60_000 }, async (_, label, onClick, kind, categories) => {
    const result = await observeFixturePage("/equivalent",
      equivalent(`<button type="button" id="only">${label}</button><button type="button" id="all">Aceptar</button>`, onClick), true);

    expect(result.afterReject?.status).toBe("control_not_found");
    expect(observationIssues(result, { afterRejectRequested: true })).toEqual([]);
    const fact = factOf(result);
    expect(fact).toMatchObject({ kind, buttonLabel: label, layer: "first", legalObservation: "equivalent_option_selected" });
    expect(fact?.stillPresent?.map((entry) => entry.category)).toEqual(categories);
  });

  it("equivalent option: records the sentence that explains the exclusions", { timeout: 60_000 }, async () => {
    const sentence = "Con «Solo técnicas» no se instalan cookies de publicidad ni de seguimiento.";
    const result = await observeFixturePage("/explained",
      equivalent(`<button type="button" id="only">Solo técnicas</button>`, "", `Usamos cookies. ${sentence}`), true);

    expect(factOf(result)).toMatchObject({ exclusionsExplained: "yes", explanationText: sentence });
  });

  it.each([
    ["a clear reject exists", equivalent(`<button type="button" id="only">Solo técnicas</button><button type="button" id="no">Rechazar todo</button>`), true],
    ["it is outside a consent notice", `<style>button{min-width:120px;min-height:32px}</style><button type="button" id="only">Solo técnicas</button>`, true],
    ["the flag is off", equivalent(`<button type="button" id="only">Solo técnicas</button>`), false],
  ])("equivalent option: is not clicked when %s", { timeout: 60_000 }, async (_, body, flag) => {
    const result = await observeFixturePage("/no-equivalent", body, flag);

    expect(factOf(result)).toBeNull();
    expect(JSON.stringify(result)).not.toContain("ds_clicked_only");
  });

  it("reports control_ambiguous and no reads when two distinct reject controls exist", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url !== "/two") {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(page(`<button type="button">Rechazar todo</button><button type="button">Solo necesarias</button>`));
    });
    const { proxyUrl } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/two`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      afterObserve: createPublicAuditV2RejectAfterObserve(),
    });

    expect(result.status).toBe("observed");
    // CUB2: el resultado lleva el detalle cerrado de la ambigüedad (dos candidatos en un mismo mecanismo).
    expect(result.afterReject).toEqual({ status: "control_ambiguous", ambiguity: expect.objectContaining({
      candidateCount: 2, mechanismCount: 1, tieReason: "multiple_candidates_same_mechanism",
    }) });
    expect(JSON.stringify(result)).not.toContain("Solo necesarias");
  });

  it("applies the reject click on a button without a recognized name, located by its OneTrust id", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url?.startsWith("/beacon.gif")) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url !== "/by-id") {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(page(`<button type="button" id="onetrust-reject-all-handler">Opciones</button>${BANNER_SCRIPT}`));
    });
    const { proxyUrl } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/by-id`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      afterObserve: createPublicAuditV2RejectAfterObserve(),
    });

    expect(result.status).toBe("observed");
    expect(result.afterReject).toMatchObject({ status: "applied", pageLoad: "complete" });
    if (result.afterReject?.status !== "applied") throw new Error("afterReject_not_applied");
    expect(result.afterReject.cookies.map((cookie) => cookie.name)).toEqual(["ds_after_reject"]);
    // Delta: la baliza que dispara el clic es la única petición de tercero posterior.
    expect(result.afterReject.thirdPartyRequests).toHaveLength(1);
    // El identificador DOM y el nombre del botón no salen en la observación.
    const serialized = JSON.stringify(result);
    for (const secret of ["onetrust-reject-all-handler", AFTER_COOKIE_VALUE, SECRET_STORAGE]) {
      expect(serialized).not.toContain(secret);
    }
    expectLabelOnlyAsClicked(result, "Opciones");
  });

  it("applies the reject click when the banner comes after more than 300 accessibility nodes", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url?.startsWith("/beacon.gif")) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url !== "/late-banner") {
        response.writeHead(404);
        response.end();
        return;
      }
      // Árbol grande antes del banner: con la proyección estándar (256 nodos) el banner quedaba fuera de la captura.
      const filler = Array.from({ length: 320 }, (_, index) => `<h2>Seccion ${index}</h2>`).join("");
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(page(`${filler}<button type="button">Rechazar</button>${BANNER_SCRIPT}`));
    });
    const { proxyUrl } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/late-banner`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      afterObserve: createPublicAuditV2RejectAfterObserve(undefined, vi.fn()),
    });

    expect(result.status).toBe("observed");
    expect(result.afterReject).toMatchObject({ status: "applied", pageLoad: "complete" });
    if (result.afterReject?.status !== "applied") throw new Error("afterReject_not_applied");
    expect(result.afterReject.cookies.map((cookie) => cookie.name)).toEqual(["ds_after_reject"]);
  });

  it("reports capture_failed with its budget cause when the reject controls exceed their own limit", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url !== "/too-many-controls") {
        response.writeHead(404);
        response.end();
        return;
      }
      const controls = Array.from({ length: 520 }, (_, index) => `<button type="button">Control ${index}</button>`).join("");
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(page(`${controls}<button type="button">Rechazar</button>`));
    });
    const { proxyUrl } = await startFixtureAndProxy(fixture);
    const writeDiagnostic = vi.fn();

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/too-many-controls`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      afterObserve: createPublicAuditV2RejectAfterObserve(undefined, writeDiagnostic),
    });

    expect(result.afterReject).toEqual({ status: "capture_failed" });
    expect(writeDiagnostic).toHaveBeenCalledWith(expect.objectContaining({
      type: "public_audit_v2_reject_capture",
      stage: "before_click",
      status: "incomplete",
      causeCode: "capture_budget_exceeded",
    }));
    expect(JSON.stringify(writeDiagnostic.mock.calls)).not.toContain("Control 1");
  });

  /** Levanta el servidor de fixtures y un proxy HTTP que reenvía las peticiones absolutas a él. */
  async function startFixtureAndProxy(fixture: Server): Promise<{ proxyUrl: string; proxiedHostnames: string[] }> {
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxiedHostnames: string[] = [];
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, proxiedHostnames));
    proxy.on("connect", (_request, socket) => socket.destroy());
    servers.push(proxy);
    trackConnections(proxy, openSockets);
    const proxyPort = await listen(proxy);
    return { proxyUrl: `http://127.0.0.1:${proxyPort}`, proxiedHostnames };
  }
  it("measures the stored-identifier proof after a verified reject in real Chromium, without publishing any value", { timeout: 60_000 }, async () => {
    // El clic escribe un valor en localStorage y la portada lo envía al cargarse si existe. Un proveedor sin catálogo
    // no cuenta: la prueba real confirma el mecanismo (instantánea, recarga y lectura), no la acreditación (límite HSTS).
    const fixture = createServer((request, response) => {
      if (request.url?.startsWith("/beacon.gif")) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url === "/after-reject-cookieless") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(page(`<button type="button">Rechazar</button>
<script>
const stored = localStorage.getItem("ds_uid");
if (stored) { const beacon = new Image(); beacon.src = "http://${TRACKER_HOST}/beacon.gif?uid=" + stored; }
document.querySelector("button").addEventListener("click", () => { localStorage.setItem("ds_uid", "${SECRET_STORAGE}"); });
</script>`));
        return;
      }
      response.writeHead(404);
      response.end();
    });
    const { proxyUrl } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/after-reject-cookieless`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 40_000,
      cookieless: { catalog: createDefaultPublicAuditTrackerCatalogV2() },
      afterObserve: createPublicAuditV2RejectAfterObserve(),
    });

    expect(result.status).toBe("observed");
    expect(result.afterReject).toMatchObject({ status: "applied", pageLoad: "complete" });
    if (result.afterReject?.status !== "applied") throw new Error("afterReject_not_applied");
    expect(result.afterReject.cookielessIdentifier).toEqual({ status: "measured", completedProofs: ["stored"], providers: [] });
    expect(JSON.stringify(result)).not.toContain(SECRET_STORAGE);
  });

  // Controles sin rol (decisión del desarrollador, 2026-12-23): DIV con texto del vocabulario dentro de un contenedor de cookies.
  const DIV_BANNER_SCRIPT = `
<script>
document.querySelector(".modal-cookies__button-container.reject").addEventListener("click", () => {
  document.cookie = "ds_consent_seed=; Path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  document.cookie = "ds_after_reject=${AFTER_COOKIE_VALUE}; Path=/";
});
</script>`;
  // Geometría de los botones de bigmat.es (156 x 46 px): el mínimo de objetivo de la visibilidad exige 24 px.
  const DIV_BANNER = `<style>.modal-cookies__button-container{display:flex;align-items:center;justify-content:center;min-width:156px;min-height:46px}</style>
<section id="modal-cookies" class="modal-cookies">
<h2 class="modal-cookies__title">Esta web utiliza cookies</h2>
<div class="modal-cookies__buttons-container">
<div class="modal-cookies__button-container config">Configurar</div>
<div class="modal-cookies__button-container reject">Rechazar</div>
<div class="modal-cookies__button-container accept">Aceptar</div>
</div></section>`;

  async function observeFixturePage(path: string, body: string, consentLocatorV2 = false,
    writeDiagnostic?: PublicAuditV2RejectDiagnosticWriter,
    consentSecondLayer = consentLocatorV2): Promise<Awaited<ReturnType<typeof observePublicAuditV2BeforeChoice>>> {
    const fixture = createServer((request, response) => {
      if (request.url !== path) {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "set-cookie": `ds_consent_seed=${SEED_COOKIE_VALUE}; Path=/; SameSite=Lax`,
      });
      response.end(page(body));
    });
    const { proxyUrl } = await startFixtureAndProxy(fixture);
    return observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}${path}`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      afterObserve: createPublicAuditV2RejectAfterObserve(undefined, writeDiagnostic, { consentLocatorV2, consentSecondLayer }),
    });
  }

  it("applies the reject click on a DIV label inside a visible cookie container and reads state after it", { timeout: 60_000 }, async () => {
    const result = await observeFixturePage("/div-banner", DIV_BANNER + DIV_BANNER_SCRIPT);

    expect(result.status).toBe("observed");
    expect(result.afterReject).toMatchObject({ status: "applied", pageLoad: "complete" });
    if (result.afterReject?.status !== "applied") throw new Error("afterReject_not_applied");
    expect(result.afterReject.cookies.map((cookie) => cookie.name).sort()).toEqual(["ds_after_reject"]);
    expectLabelOnlyAsClicked(result, "Rechazar");
  });

  it("reports control_not_found for a DIV label outside any cookie container", { timeout: 60_000 }, async () => {
    const result = await observeFixturePage("/loose-label", `<div class="actions"><div>Rechazar</div></div>`);

    expect(result.afterReject).toEqual({ status: "control_not_found" });
  });

  it("reports control_not_found for a DIV label inside a hidden cookie container", { timeout: 60_000 }, async () => {
    const result = await observeFixturePage(
      "/hidden-banner",
      `<section id="modal-cookies" class="modal-cookies" style="display:none"><div class="modal-cookies__button-container reject">Rechazar</div></section>`,
    );

    expect(result.afterReject).toEqual({ status: "control_not_found" });
  });

  it("reports control_ambiguous when a DIV reject label and a real button reject label coexist", { timeout: 60_000 }, async () => {
    const result = await observeFixturePage("/div-and-button", `${DIV_BANNER}<button type="button">Rechazar</button>${DIV_BANNER_SCRIPT}`);

    expect(result.afterReject).toMatchObject({ status: "control_ambiguous" });
  });
});

function trackConnections(server: Server, sockets: Socket[]): void {
  server.on("connection", (socket) => sockets.push(socket));
}

/** Proxy HTTP mínimo: reenvía la petición absoluta al servidor de fixtures y anota el hostname solicitado. */
function forwardThroughProxy(
  request: IncomingMessage,
  response: ServerResponse,
  fixturePort: number,
  proxiedHostnames: string[],
): void {
  const target = new URL(request.url ?? "");
  proxiedHostnames.push(target.hostname);
  const upstream = httpRequest(
    {
      host: "127.0.0.1",
      port: fixturePort,
      method: request.method,
      path: `${target.pathname}${target.search}`,
      headers: { ...request.headers, host: target.host },
    },
    (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    },
  );
  upstream.on("error", () => {
    response.writeHead(502);
    response.end();
  });
  request.pipe(upstream);
}

function portOf(server: Server): number {
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
  return (address as AddressInfo).port;
}

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(portOf(server)));
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
