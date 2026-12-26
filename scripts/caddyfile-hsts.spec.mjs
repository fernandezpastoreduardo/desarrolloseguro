import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const HSTS = 'Strict-Transport-Security "max-age=31536000; includeSubDomains"';

/** Bloques de sitio de primer nivel: `host {` … `}` sin sangrar. */
function siteBlocks(caddyfile) {
  return [...caddyfile.matchAll(/^([^\s#{}][^\n{]*?) \{\n([\s\S]*?)^\}/gmu)].map(([, host, body]) => ({ host, body }));
}

test("todos los sitios HTTPS del Caddyfile público envían HSTS, también la redirección de www", async () => {
  const sites = siteBlocks(await readFile(new URL("../docker/Caddyfile.development-security", import.meta.url), "utf8"));
  assert.deepEqual(sites.map(({ host }) => host), ["desarrolloseguro.org", "www.desarrolloseguro.org"]);
  for (const { host, body } of sites) assert.ok(body.includes(HSTS), `${host} no envía HSTS`);
});
