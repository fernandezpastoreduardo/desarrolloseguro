import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;
const THEME_COOKIE = "ds-theme";
const NOTICE_COOKIE = "ds-first-entry-notice-dismissed";
const NOTICE_COPY = "Solo usamos cookies propias técnicas: una recuerda el tema que eliges (claro u oscuro) y otra que ya viste este aviso. No usamos cookies de terceros, publicidad ni analítica. No guardan datos sensibles y no vendemos datos personales. Responsable: Eduardo Fernández Pastor (contacto@desarrolloseguro.org).";
const staticPages = [
  "desarrollo-seguro/index.html",
  "desarrollo-seguro/actualidad.html",
  "desarrollo-seguro/actualidad/brechas-2026.html",
  "desarrollo-seguro/actualidad/patrones-brechas-diciembre-2026.html",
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
  "desarrollo-seguro/condiciones-de-uso.html",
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

// Jar que modela path, expiración y orden de document.cookie como en un navegador.
function makeCookieJar(initialCookies = []) {
  const entries = initialCookies.map(({ name, value, path = "/" }) => ({ name, value, path }));
  const writes = [];
  return {
    writes,
    entries,
    get cookie() {
      // Los navegadores listan primero los paths más largos; el orden no debe importar al leer.
      return [...entries]
        .sort((left, right) => right.path.length - left.path.length)
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    },
    set cookie(setCookie) {
      writes.push(setCookie);
      const [pair, ...attributes] = setCookie.split(";").map((part) => part.trim());
      const [name, ...valueParts] = pair.split("=");
      const value = valueParts.join("=");
      const path = attributes.find((attribute) => attribute.startsWith("Path="))?.slice("Path=".length) ?? "/";
      const expired = attributes.includes("Max-Age=0");
      const index = entries.findIndex((entry) => entry.name === name && entry.path === path);
      if (expired) {
        if (index !== -1) entries.splice(index, 1);
        return;
      }
      if (index !== -1) entries[index] = { name, value, path };
      else entries.push({ name, value, path });
    },
  };
}

function runTheme({
  cookies = [],
  protocol = "http:",
  readyState = "complete",
  prefersLight = false,
  hasMatchMedia = true,
} = {}) {
  const buttons = [makeButton(), makeButton()];
  const listeners = new Map();
  const jar = makeCookieJar(cookies);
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
    get: () => jar.cookie,
    set: (value) => { jar.cookie = value; },
  });
  const window = {
    location: { protocol },
    matchMedia: hasMatchMedia
      ? (query) => {
        assert.equal(query, "(prefers-color-scheme: light)");
        return { matches: prefersLight };
      }
      : undefined,
  };
  runInNewContext(themeSource, { document, window });
  return {
    buttons,
    document,
    writes: jar.writes,
    cookieValues: () => jar.entries.map(({ name, value, path }) => ({ name, value, path })),
    connect: () => listeners.get("DOMContentLoaded")?.(),
  };
}

const LEGACY_EXPIRY = `${THEME_COOKIE}=; Path=/desarrollo-seguro; Max-Age=0; SameSite=Lax`;
const labelsOf = (theme) => theme.buttons.map(({ textContent }) => textContent);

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
    // Secuencia nativa de Escape en un <dialog>: cancel y, si nadie lo impide, cierre y close.
    escape() {
      let prevented = false;
      listeners.get("cancel")?.({ preventDefault() { prevented = true; } });
      if (prevented) return;
      this.open = false;
      listeners.get("close")?.();
    },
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

// Sin cookie: el sistema decide la primera visita (D8). Sin clic no se escribe cookie.
const systemLight = runTheme({ prefersLight: true });
assert.equal(systemLight.document.documentElement.dataset.theme, "light", "no cookie and light system shows light");
assert.deepEqual(systemLight.writes, [], "reading the system preference writes no cookie");
assert.deepEqual(labelsOf(systemLight), ["Modo oscuro", "Modo oscuro"], "light page offers dark mode");

const systemDark = runTheme({ prefersLight: false });
assert.equal(systemDark.document.documentElement.dataset.theme, undefined, "no cookie and dark system shows dark");
assert.deepEqual(systemDark.writes, [], "dark system preference writes no cookie");
assert.deepEqual(labelsOf(systemDark), ["Modo claro", "Modo claro"], "dark page offers light mode");

const noPreference = runTheme({ hasMatchMedia: false });
assert.equal(noPreference.document.documentElement.dataset.theme, undefined, "without matchMedia the default is dark");
assert.deepEqual(noPreference.writes, [], "missing matchMedia writes no cookie");

// Valores no válidos se ignoran y no se reemplazan por una cookie nueva.
for (const invalidCookie of ["blue", "dark-mode", "system"]) {
  const invalidTheme = runTheme({ cookies: [{ name: THEME_COOKIE, value: invalidCookie }], prefersLight: true });
  assert.equal(invalidTheme.document.documentElement.dataset.theme, "light", `${invalidCookie} is rejected and the system applies`);
  assert.deepEqual(invalidTheme.writes, [], "invalid theme values do not create a replacement cookie");
}

// Una cookie válida manda sobre el sistema.
for (const [value, prefersLight, expectedDataset, expectedLabels] of [
  ["dark", true, undefined, ["Modo claro", "Modo claro"]],
  ["light", false, "light", ["Modo oscuro", "Modo oscuro"]],
]) {
  const restored = runTheme({ cookies: [{ name: THEME_COOKIE, value }], prefersLight });
  assert.equal(restored.document.documentElement.dataset.theme, expectedDataset, `cookie ${value} overrides the system`);
  assert.deepEqual(labelsOf(restored), expectedLabels);
  assert.deepEqual(restored.writes, [], "restoring a preference does not rewrite it");
}

// Cookies de path / y de la ruta antigua con el mismo valor: se aplica ese valor.
const duplicated = runTheme({
  cookies: [
    { name: THEME_COOKIE, value: "light", path: "/" },
    { name: THEME_COOKIE, value: "light", path: "/desarrollo-seguro" },
  ],
  prefersLight: false,
});
assert.equal(duplicated.document.documentElement.dataset.theme, "light", "agreeing duplicate cookies apply their value");

// Valores válidos contradictorios no permiten atribuir el path: se usa el sistema, sea cual sea el orden.
for (const cookies of [
  [{ name: THEME_COOKIE, value: "dark", path: "/" }, { name: THEME_COOKIE, value: "light", path: "/desarrollo-seguro" }],
  [{ name: THEME_COOKIE, value: "light", path: "/desarrollo-seguro" }, { name: THEME_COOKIE, value: "dark", path: "/" }],
]) {
  const conflicting = runTheme({ cookies, prefersLight: true });
  assert.equal(conflicting.document.documentElement.dataset.theme, "light", "conflicting theme cookies fall back to the system");
  assert.deepEqual(conflicting.writes, [], "conflicting cookies are not rewritten on load");
}

// Un clic en modo oscuro (sistema) pasa a claro, persiste en path / y expira la cookie antigua.
const darkToLight = runTheme({ prefersLight: false });
darkToLight.buttons[0].click();
assert.equal(darkToLight.document.documentElement.dataset.theme, "light");
assert.deepEqual(labelsOf(darkToLight), ["Modo oscuro", "Modo oscuro"]);
assert.deepEqual(darkToLight.writes, [
  `${THEME_COOKIE}=light; Path=/; Max-Age=${ONE_YEAR_IN_SECONDS}; SameSite=Lax`,
  LEGACY_EXPIRY,
], "HTTP theme cookie uses path /, the expected duration and SameSite, and expires the legacy path");
assert.deepEqual(darkToLight.cookieValues(), [{ name: THEME_COOKIE, value: "light", path: "/" }]);

// Un clic en claro pasa a oscuro; en HTTPS las dos escrituras llevan Secure.
const lightToDark = runTheme({ prefersLight: true, protocol: "https:" });
lightToDark.buttons[1].click();
assert.equal(lightToDark.document.documentElement.dataset.theme, undefined);
assert.deepEqual(labelsOf(lightToDark), ["Modo claro", "Modo claro"]);
assert.deepEqual(lightToDark.writes, [
  `${THEME_COOKIE}=dark; Path=/; Max-Age=${ONE_YEAR_IN_SECONDS}; SameSite=Lax; Secure`,
  `${THEME_COOKIE}=; Path=/desarrollo-seguro; Max-Age=0; SameSite=Lax; Secure`,
], "HTTPS theme cookie adds Secure to both writes");

// Tras elegir, la cookie de path / manda sobre el sistema en la siguiente visita.
const nextVisit = runTheme({ cookies: [{ name: THEME_COOKIE, value: "dark", path: "/" }], prefersLight: true });
assert.equal(nextVisit.document.documentElement.dataset.theme, undefined, "the saved choice beats the light system");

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

const escaped = runNotice();
escaped.appended[0].escape();
assert.equal(escaped.appended[0].open, false, "Escape closes the notice");
assert.equal(escaped.appended[0].removed, true, "Escape removes the notice");
assert.deepEqual(escaped.writes, [], "Escape accepts nothing and stores no cookie");

const alreadyDismissed = runNotice({ cookie: `${NOTICE_COOKIE}=1` });
assert.equal(alreadyDismissed.appended.length, 0, "saved acknowledgement suppresses the notice");
assert.deepEqual(alreadyDismissed.writes, [], "reading the acknowledgement does not write another cookie");

const policyCopy = NOTICE_COPY;
for (const page of staticPages) {
  const html = await readFile(page, "utf8");
  assert.equal((html.match(/data-theme-toggle/gu) ?? []).length, 2, `${page} has desktop and mobile theme controls`);
  assert.equal((html.match(/<button class="theme-toggle" type="button" data-theme-toggle aria-label="Cambiar a modo claro">Modo claro<\/button>/gu) ?? []).length, 2, `${page} labels the default dark theme's toggle as light mode`);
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
