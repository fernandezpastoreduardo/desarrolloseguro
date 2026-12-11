import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;
const THEME_COOKIE = "ds-theme";
const NOTICE_COOKIE = "ds-first-entry-notice-dismissed";
const NOTICE_COPY = "Solo usamos cookies propias técnicas: una recuerda el tema que eliges (claro u oscuro) y otra que ya viste este aviso. No usamos cookies de terceros, publicidad ni analítica. No guardan datos sensibles y no vendemos datos personales.";
const staticPages = [
  "desarrollo-seguro/index.html",
  "desarrollo-seguro/actualidad.html",
  "desarrollo-seguro/actualidad/brechas-2026.html",
  "desarrollo-seguro/actualidad/riesgos-tras-una-brecha.html",
  "desarrollo-seguro/actualidad/rastreo-en-internet.html",
  "desarrollo-seguro/actualidad/vias-legales-brecha.html",
  "desarrollo-seguro/actualidad/cookies-y-rastreo.html",
  "desarrollo-seguro/actualidad/aviso-cookies-proveedores.html",
  "desarrollo-seguro/metodologia.html",
  "desarrollo-seguro/privacidad.html",
  "desarrollo-seguro/politica-de-privacidad.html",
  "desarrollo-seguro/sello.html",
  "desarrollo-seguro/verificar.html",
];

function makeButton() {
  const attributes = new Map();
  const listeners = new Map();
  return {
    textContent: "",
    attributes,
    setAttribute(name, value) { attributes.set(name, value); },
    addEventListener(name, callback) { listeners.set(name, callback); },
    click() { listeners.get("click")?.(); },
  };
}

function runTheme({ cookie = "", protocol = "http:", readyState = "complete" } = {}) {
  const buttons = [makeButton(), makeButton()];
  const writes = [];
  const listeners = new Map();
  let cookieValue = cookie;
  const document = {
    readyState,
    documentElement: { dataset: {} },
    querySelectorAll(selector) {
      assert.equal(selector, "[data-theme-toggle]");
      return buttons;
    },
    addEventListener(name, callback) { listeners.set(name, callback); },
  };
  Object.defineProperty(document, "cookie", {
    get: () => cookieValue,
    set: (value) => {
      writes.push(value);
      cookieValue = `${cookieValue ? `${cookieValue}; ` : ""}${value.split(";", 1)[0]}`;
    },
  });
  runInNewContext(themeSource, { document, window: { location: { protocol } } });
  return {
    buttons,
    document,
    writes,
    connect: () => listeners.get("DOMContentLoaded")?.(),
  };
}

function makeElement(tagName) {
  const listeners = new Map();
  return {
    tagName,
    children: [],
    attributes: new Map(),
    textContent: "",
    setAttribute(name, value) { this.attributes.set(name, value); },
    addEventListener(name, callback) { listeners.set(name, callback); },
    append(...children) { this.children.push(...children); },
    showModal() { this.open = true; },
    close() { this.open = false; },
    remove() { this.removed = true; },
    focus() { this.focused = true; },
    click() { listeners.get("click")?.(); },
    listener(name) { return listeners.get(name); },
  };
}

function findByClass(root, className) {
  if (root.className === className) return root;
  for (const child of root.children ?? []) {
    const found = findByClass(child, className);
    if (found) return found;
  }
  return null;
}

function runNotice({ cookie = "", protocol = "http:", readyState = "complete" } = {}) {
  const writes = [];
  const legacyRemovals = [];
  const appended = [];
  let cookieValue = cookie;
  const document = {
    readyState,
    body: { append(element) { appended.push(element); } },
    createElement: makeElement,
    addEventListener() {},
  };
  Object.defineProperty(document, "cookie", {
    get: () => cookieValue,
    set: (value) => {
      writes.push(value);
      cookieValue = `${cookieValue ? `${cookieValue}; ` : ""}${value.split(";", 1)[0]}`;
    },
  });
  const window = {
    location: { protocol },
    localStorage: { removeItem: (key) => legacyRemovals.push(key) },
  };
  runInNewContext(noticeSource, { document, window });
  return { appended, writes, legacyRemovals, cookieValue };
}

const themeSource = await readFile("desarrollo-seguro/theme.js", "utf8");
const noticeSource = await readFile("desarrollo-seguro/first-entry-notice.js", "utf8");

const defaultTheme = runTheme();
assert.equal(defaultTheme.document.documentElement.dataset.theme, undefined, "theme defaults to light");
assert.deepEqual(defaultTheme.writes, [], "default light mode writes no cookie");
assert.deepEqual(defaultTheme.buttons.map(({ textContent }) => textContent), ["Modo oscuro", "Modo oscuro"]);

for (const invalidCookie of ["ds-theme=system", "ds-theme=blue", "ds-theme=dark-mode"]) {
  const invalidTheme = runTheme({ cookie: invalidCookie });
  assert.equal(invalidTheme.document.documentElement.dataset.theme, undefined, `${invalidCookie} is rejected`);
  assert.deepEqual(invalidTheme.writes, [], "invalid theme values do not create a replacement cookie");
}

for (const [value, expectedDataset, expectedLabel] of [
  ["dark", "dark", "Modo claro"],
  ["light", undefined, "Modo oscuro"],
]) {
  const restored = runTheme({ cookie: `${THEME_COOKIE}=${value}` });
  assert.equal(restored.document.documentElement.dataset.theme, expectedDataset, `restores ${value}`);
  assert.deepEqual(restored.buttons.map(({ textContent }) => textContent), [expectedLabel, expectedLabel]);
  assert.deepEqual(restored.writes, [], "restoring a preference does not rewrite it");
}

const lightToDark = runTheme();
lightToDark.buttons[1].click();
assert.equal(lightToDark.document.documentElement.dataset.theme, "dark");
assert.deepEqual(lightToDark.buttons.map(({ textContent }) => textContent), ["Modo claro", "Modo claro"]);
assert.deepEqual(lightToDark.writes, [
  `${THEME_COOKIE}=dark; Path=/desarrollo-seguro; Max-Age=${ONE_YEAR_IN_SECONDS}; SameSite=Lax`,
], "HTTP theme cookie uses the expected value, duration, path and SameSite policy");

const darkToLight = runTheme({ cookie: `${THEME_COOKIE}=dark`, protocol: "https:" });
darkToLight.buttons[0].click();
assert.equal(darkToLight.document.documentElement.dataset.theme, undefined);
assert.deepEqual(darkToLight.writes, [
  `${THEME_COOKIE}=light; Path=/desarrollo-seguro; Max-Age=${ONE_YEAR_IN_SECONDS}; SameSite=Lax; Secure`,
], "HTTPS theme cookie adds Secure");

const noticeOnHttp = runNotice();
assert.equal(noticeOnHttp.appended.length, 1, "static site displays the notice without its cookie");
const noticeDialog = noticeOnHttp.appended[0];
assert.equal(findByClass(noticeDialog, "ds-first-entry-notice__copy")?.textContent, NOTICE_COPY);
assert.equal(findByClass(noticeDialog, "ds-first-entry-notice__dismiss")?.textContent, "Entendido");
findByClass(noticeDialog, "ds-first-entry-notice__dismiss")?.click();
assert.equal(noticeDialog.open, false);
assert.equal(noticeDialog.removed, true);
assert.deepEqual(noticeOnHttp.writes, [
  `${NOTICE_COOKIE}=1; Path=/; Max-Age=${ONE_YEAR_IN_SECONDS}; SameSite=Lax`,
], "HTTP acknowledgement cookie uses root path, one-year duration and SameSite Lax");
assert.deepEqual(noticeOnHttp.legacyRemovals, [NOTICE_COOKIE], "the legacy localStorage dismissal is removed");

const noticeOnHttps = runNotice({ protocol: "https:" });
findByClass(noticeOnHttps.appended[0], "ds-first-entry-notice__dismiss")?.click();
assert.ok(noticeOnHttps.writes[0].endsWith("; Secure"), "HTTPS acknowledgement cookie adds Secure");

const alreadyDismissed = runNotice({ cookie: `${NOTICE_COOKIE}=1` });
assert.equal(alreadyDismissed.appended.length, 0, "saved acknowledgement suppresses the notice");
assert.deepEqual(alreadyDismissed.writes, [], "reading the acknowledgement does not write another cookie");

const policyCopy = NOTICE_COPY;
for (const page of staticPages) {
  const html = await readFile(page, "utf8");
  assert.equal((html.match(/data-theme-toggle/gu) ?? []).length, 2, `${page} has desktop and mobile theme controls`);
  assert.match(html, /src="\/desarrollo-seguro\/theme\.js"/u, `${page} loads the theme controller`);
  assert.match(html, /src="\/desarrollo-seguro\/first-entry-notice\.js" defer/u, `${page} loads the cookie notice`);
}

const themeBuildScript = await readFile("apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs", "utf8");
assert.match(themeBuildScript, /publicScripts = \[[^\]]*"theme\.js"/u, "the static build packages theme.js");
const portal = await readFile("apps/desarrollo-seguro/web/src/public-scan-portal/public-scan-portal.tsx", "utf8");
const noticeComponent = await readFile("apps/desarrollo-seguro/web/src/first-entry-notice/first-entry-notice.tsx", "utf8");
assert.match(portal, /<FirstEntryNotice\s*\/>/u, "the /app portal renders the cookie notice");
assert.ok(noticeComponent.includes(policyCopy), "/app uses the same transparent notice copy");
assert.match(noticeComponent, /Path=\/; Max-Age=\$\{ONE_YEAR_IN_SECONDS\}; SameSite=Lax\$\{secure\}/u, "/app persists acknowledgement with a root-path technical cookie");

process.stdout.write("Static theme and technical-cookie policy passed.\n");
