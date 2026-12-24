import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createHttpsFixture } from "./https-fixture.mjs";

// Perfil «sitio normal» del laboratorio LAB-04: http redirige a https, portada con aviso de cookies
// («Rechazar todo» visible dentro de un contenedor de consentimiento), cookie de análisis solo tras aceptar
// y política de cookies enlazada y legible.

function getFixture(fixture, { secure, path }) {
  const options = {
    hostname: "127.0.0.1",
    port: secure ? fixture.httpsPort : fixture.httpPort,
    path,
    method: "GET",
    headers: { Host: fixture.hostname },
  };
  const request = secure
    ? httpsRequest({ ...options, ca: fixture.certificatePem, servername: fixture.hostname, rejectUnauthorized: true })
    : httpRequest(options);
  return new Promise((resolve, reject) => {
    request.setTimeout(5_000, () => request.destroy(new Error("fixture_request_timeout")));
    request.once("error", reject);
    request.once("response", (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.once("end", () => resolve({ status: response.statusCode, headers: response.headers, body }));
    });
    request.end();
  });
}

test("normal-site: http redirige con 301 a https en el mismo host y ruta", async (t) => {
  const runId = randomUUID();
  const fixture = await createHttpsFixture({ runId, httpsPort: 0, httpPort: 0, profile: "normal-site" });
  t.after(() => fixture.close());

  const home = await getFixture(fixture, { secure: false, path: "/" });
  assert.equal(home.status, 301);
  assert.equal(home.headers.location, `https://${fixture.hostname}/`);

  const policy = await getFixture(fixture, { secure: false, path: "/politica-de-cookies" });
  assert.equal(policy.status, 301);
  assert.equal(policy.headers.location, `https://${fixture.hostname}/politica-de-cookies`);
});

test("normal-site: portada https con aviso, «Rechazar todo» en el contenedor y sin cookie antes de elegir", async (t) => {
  const runId = randomUUID();
  const fixture = await createHttpsFixture({ runId, httpsPort: 0, httpPort: 0, profile: "normal-site" });
  t.after(() => fixture.close());

  const response = await getFixture(fixture, { secure: true, path: "/" });
  assert.equal(response.status, 200);
  assert.equal(response.headers["set-cookie"], undefined, "no se fija ninguna cookie antes de elegir");

  const bannerStart = response.body.indexOf('id="cookie-banner"');
  assert.notEqual(bannerStart, -1, "el aviso de cookies existe en la portada");
  assert.match(response.body.slice(bannerStart - 60, bannerStart), /role="dialog"/u);
  assert.match(response.body, /id="cookie-banner"/u);
  const banner = response.body.slice(bannerStart, response.body.indexOf("</div>", bannerStart));
  assert.match(banner, /cookies/u, "el aviso menciona cookies dentro de sus primeros caracteres");
  assert.match(banner, />Rechazar todo</u, "el rechazo es visible dentro del contenedor");
  assert.match(banner, />Aceptar todas</u);
  assert.match(banner, new RegExp(`href="https://${fixture.hostname.replaceAll(".", "\\.")}/politica-de-cookies">Política de cookies<`, "u"));

  const acceptHandler = response.body.indexOf('querySelector("#accept")');
  const analyticsCookie = response.body.indexOf("_ga=");
  assert.notEqual(analyticsCookie, -1, "la cookie de análisis se fija desde la página");
  assert.ok(analyticsCookie > acceptHandler, "la cookie de análisis solo se fija en el manejador de aceptar");
});

test("normal-site: la política de cookies es legible y está enlazada", async (t) => {
  const runId = randomUUID();
  const fixture = await createHttpsFixture({ runId, httpsPort: 0, httpPort: 0, profile: "normal-site" });
  t.after(() => fixture.close());

  const policy = await getFixture(fixture, { secure: true, path: "/politica-de-cookies" });
  assert.equal(policy.status, 200);
  assert.match(policy.body, /<h1>[^<]*cookies/iu);
  const visibleText = policy.body
    .replace(/<script[\s\S]*?<\/script>/giu, " ")
    .replace(/<[^>]+>/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  assert.ok(visibleText.length >= 200, `texto visible de la política: ${visibleText.length} caracteres`);
});

test("legacy-consent conserva el fixture anterior por defecto", async (t) => {
  const runId = randomUUID();
  const fixture = await createHttpsFixture({ runId, httpsPort: 0 });
  t.after(() => fixture.close());

  const response = await getFixture(fixture, { secure: true, path: "/" });
  assert.equal(response.status, 200);
  assert.match(response.headers["set-cookie"]?.[0] ?? "", /^_ga=/u);
});
