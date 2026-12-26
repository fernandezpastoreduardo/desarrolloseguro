import assert from "node:assert/strict";
import { access, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { runInNewContext } from "node:vm";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyReportBadge } from "../desarrollo-seguro/badge-api.mjs";

const pages = [
  "desarrollo-seguro/index.html",
  "desarrollo-seguro/metodologia.html",
  "desarrollo-seguro/privacidad.html",
  "desarrollo-seguro/politica-de-privacidad.html",
  "desarrollo-seguro/sello.html",
  "desarrollo-seguro/verificar.html",
  "desarrollo-seguro/condiciones-de-uso.html",
];
const allPublicPages = [
  "desarrollo-seguro/index.html",
  "desarrollo-seguro/para-personas.html",
  "desarrollo-seguro/para-empresas.html",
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
const pageContents = await Promise.all(pages.map((path) => readFile(path, "utf8")));
const allPublicPageContents = await Promise.all(allPublicPages.map((path) => readFile(path, "utf8")));
const allPublicMarkup = allPublicPageContents.join("\n");
const actuality = await readFile("desarrollo-seguro/actualidad.html", "utf8");
const articlePageEntries = allPublicPages
  .map((path, index) => ({ path, html: allPublicPageContents[index] }))
  .filter(({ path }) => path.startsWith("desarrollo-seguro/actualidad/"));
const [home, methodology, privacy, privacyPolicy, seal, verifier, terms] = pageContents;
const termsText = terms.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ");
for (const statement of [/recursos públicos|a la vista de cualquier visitante/u, /zonas privadas/u, /eludimos/u, /mailto:/u]) {
  assert.match(statement.source === "mailto:" ? terms : termsText, statement, `terms of use state ${statement}`);
}
assert.doesNotMatch(termsText, /provisional|borrador|pendiente de revisión|10 minutos|\bartículo\b/iu, "terms of use show no draft marks, unimplemented limits or precepts");
// Dictamen 43 §9 y §11: responsable sin dirección postal, literales exactos, límites de uso y rectificación.
const controllerName = privacyPolicy.match(/El responsable del tratamiento es ([^,<]+),/u)?.[1];
assert.ok(controllerName, "the privacy policy names the controller");
for (const literal of [
  "DesarrolloSeguro.org puede generar un informe técnico con explicaciones jurídicas orientativas accesible mediante un enlace no indexado durante el plazo indicado en la política de privacidad. El informe describe observaciones realizadas en una fecha concreta y no constituye una certificación general, una garantía de seguridad ni una resolución administrativa.",
  "Para observar la web de forma comparable a una visita ordinaria, el análisis utiliza un navegador corriente. No resuelve captchas, no elude bloqueos ni cambia de identidad o dirección. Si el sitio impide la observación, se indica en el informe.",
  `El responsable de DesarrolloSeguro.org es ${controllerName}.`,
  "Versión de estas condiciones: 26 de diciembre de 2026.",
  "orientativo", "abusar", "sobrecargar", "eludir", "Rectificación",
]) assert.ok(termsText.includes(literal), `terms of use state: ${literal}`);
assert.match(terms, /href="mailto:contacto@desarrolloseguro\.org"/u, "terms of use give the contact address");
assert.match(terms, /href="\/desarrollo-seguro\/politica-de-privacidad\.html"/u, "terms of use link the privacy policy");
assert.doesNotMatch(termsText, /domicilio|Avenida|Zaragoza|\b\d{5}\b|jurisdicci|tribunales|legislación|\bley\b/iu, "terms of use give no postal address, law or jurisdiction");
// Dictamen 53 §11 y decisión del usuario (26/12): el enlace del informe es público; nada lo presenta como privado.
for (const literal of [
  "accesible mediante un enlace no indexado durante el plazo indicado en la política de privacidad.",
  "El informe es público: cualquier persona que tenga el enlace puede consultarlo y aparece en el historial de informes de su dominio.",
]) assert.ok(termsText.includes(literal), `terms of use state: ${literal}`);
assert.doesNotMatch(termsText, /enlace[^.]{0,20}privad|informe[^.]{0,60}(?:privad|confidencial|secreto)/iu, "terms of use never present a report as private");
const styleSources = [
  "desarrollo-seguro/styles.scss",
  "apps/desarrollo-seguro/web/src/public-scan-portal/public-scan-portal.scss",
  "apps/desarrollo-seguro/web/src/first-entry-notice/first-entry-notice.scss",
];
const styles = await Promise.all(styleSources.map((path) => readFile(path, "utf8")));
const designTokens = await readFile("desarrollo-seguro/styles/_tokens.scss", "utf8");
const navigationStyles = await readFile("desarrollo-seguro/styles/_navigation.scss", "utf8");
const newsListStyles = await readFile("desarrollo-seguro/styles/_news-list.scss", "utf8");
const articleStyles = await readFile("desarrollo-seguro/styles/_article.scss", "utf8");
const verificationStyles = await readFile("desarrollo-seguro/styles/_verification.scss", "utf8");
const themeStyles = await readFile("desarrollo-seguro/styles/_themes.scss", "utf8");
const staticStyleSources = (await readdir("desarrollo-seguro/styles"))
  .filter((file) => file.endsWith(".scss") && file !== "_themes.scss")
  .map((file) => `desarrollo-seguro/styles/${file}`);
const badgeWidgetStyles = await readFile("desarrollo-seguro/badge-widget.scss", "utf8");
// Los scripts públicos se cargan como scripts clásicos que comparten el ámbito global:
// un mismo nombre top-level en dos de ellos lanza SyntaxError y rompe el segundo.
const classicScriptNames = await Promise.all(["theme.js", "first-entry-notice.js", "home-placeholder-rotator.js", "meadow.js", "navigation-capability.js", "navigation.js", "pointer-glow.js", "scroll-reveal.js"].map(async (file) => {
  const source = await readFile(`desarrollo-seguro/${file}`, "utf8");
  return [...source.matchAll(/^(?:const|let|function) ([A-Za-z_$][\w$]*)/gmu)].map(([, name]) => name);
}));
const topLevelNames = classicScriptNames.flat();
assert.equal(new Set(topLevelNames).size, topLevelNames.length, "classic public scripts do not redeclare top-level names");

for (const [index, html] of pageContents.entries()) {
  assert.match(html, /<html lang="es-ES">/u, `${pages[index]} declares Spanish`);
  assert.match(html, /<main\b/u, `${pages[index]} has a main landmark`);
  assert.match(html, /href="\/app\/"/u, `${pages[index]} links to the app`);
  assert.match(html, /href="\/app\/site\.css"/u, `${pages[index]} loads compiled Sass`);
  assert.match(html, /src="\/desarrollo-seguro\/assets\/desarrollo-seguro-isotype-v1\.svg"/u, `${pages[index]} uses the approved local icon`);
  assert.match(html, /class="brand-wordmark__development">Desarrollo<\/span><span class="brand-wordmark__security">Seguro<\/span>/u, `${pages[index]} uses the horizontal wordmark`);
  assert.match(html, /aria-label="Abrir menú"[\s\S]*?aria-controls="mobile-navigation"/u, `${pages[index]} has an accessible mobile menu button`);
  assert.match(html, /<dialog class="mobile-nav" id="mobile-navigation"[\s\S]*?aria-label="Cerrar menú"/u, `${pages[index]} has a closable full-screen mobile menu`);
  assert.match(html, /src="\/desarrollo-seguro\/navigation\.js" defer/u, `${pages[index]} loads the local mobile navigation behavior`);
  assert.equal((html.match(/class="brand-isotype"/gu) ?? []).length, 2, `${pages[index]} uses the icon in its header and footer`);
  assert.doesNotMatch(html, /brand-mark/u, `${pages[index]} does not use the retired placeholder mark`);
  assert.doesNotMatch(html, /href="\/desarrollo-seguro\/styles\.css"/u);
  // Excepción autorizada (T9c): el índice lateral de la política enlaza a sus secciones dentro de la misma vista.
  if (pages[index] !== "desarrollo-seguro/index.html" && pages[index] !== "desarrollo-seguro/politica-de-privacidad.html") {
    assert.doesNotMatch(html, /href="#(?!contenido\b)[^"]+"/u, `${pages[index]} has no section-navigation anchors`);
  }
  assert.match(html, /href="\/desarrollo-seguro\/(?:metodologia|para-personas|para-empresas|actualidad)\.html"/u, `${pages[index]} has the shared section navigation`);
  assert.match(html, /href="\/desarrollo-seguro\/politica-de-privacidad\.html"/u, `${pages[index]} links to the legal privacy policy`);
  assert.match(html, /src="\/desarrollo-seguro\/first-entry-notice\.js" defer/u, `${pages[index]} loads the first-entry notice`);
  assert.doesNotMatch(html, /(?:href|src)="(?:index|metodologia|privacidad|sello|verificar|informe-grumphya-prototipo)\.html|(?:href|src)="assets\//u, `${pages[index]} uses deployable public routes`);
  assert.doesNotMatch(html, /no realiza análisis|no genera resultados|aún no consulta sitios|no ofrece\s+informes operativos|no está activo/u, `${pages[index]} does not claim the scanner is non-operational`);
}

// Hierba y erizo (meadow-hedgehog.md): todas las páginas públicas cargan el script con defer y sin scripts en línea.
for (const [index, html] of allPublicPageContents.entries()) {
  assert.equal((html.match(/<script src="\/desarrollo-seguro\/meadow\.js" defer><\/script>/gu) ?? []).length, 1, `${allPublicPages[index]} loads the meadow once with defer`);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/u, `${allPublicPages[index]} has no inline script`);
}
const meadowScript = await readFile("desarrollo-seguro/meadow.js", "utf8");
assert.match(meadowScript, /^\(function meadow\(\) \{/mu, "meadow.js is an IIFE that declares no globals");
assert.doesNotMatch(meadowScript, /innerHTML|insertAdjacentHTML|data:/u, "meadow.js builds its SVG with DOM APIs and no data: URLs");
assert.match(meadowScript, /\(prefers-reduced-motion: reduce\)/u, "meadow.js follows the reduced-motion preference");
assert.match(meadowScript, /aria-hidden", "true"/u, "the meadow is decorative for assistive technology");
const meadowStyles = await readFile("desarrollo-seguro/styles/_meadow.scss", "utf8");
const meadowBlock = meadowStyles.match(/\.meadow \{[^}]*\}/u)?.[0] ?? "";
assert.match(meadowBlock, /pointer-events: none;/u, "the meadow never blocks pointer events");
assert.match(meadowBlock, /z-index: 10;/u, "the meadow stays below the header and dialogs");
assert.match(meadowStyles, /body \{\s*padding-bottom: 96px;/u, "the body reserves room so the meadow never covers the last content");
assert.match(meadowStyles, /\.meadow\.is-animated \.sway \{/u, "the sway runs only after the deferred start");
assert.match(meadowScript, /ANIMATION_START_DELAY_MS = 1000/u, "the static meadow defers its animation after load");
assert.match(themeStyles, /--ds-meadow: #ffffff;[\s\S]*--ds-meadow-back-opacity: 0\.32;/u, "the dark theme sets the white meadow tokens");
assert.match(themeStyles, /\[data-theme="light"\] \{[\s\S]*--ds-meadow: #000000;[\s\S]*--ds-meadow-back-opacity: 0\.22;/u, "the light theme sets the black meadow tokens");
assert.match(home, /href="\/desarrollo-seguro\/metodologia\.html"/u);
assert.match(home, /href="\/desarrollo-seguro\/para-personas\.html"/u);
assert.match(home, /href="\/desarrollo-seguro\/para-empresas\.html"/u);
assert.match(home.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " "), /Mira lo que una web hace contigo\./u, "home uses the reviewed headline of the approved visual concept");
// Secciones de la lámina tras las lentes (T7): cómo funciona, públicos, servicios y llamada final.
const homeSection = (name) => home.match(new RegExp(`<section class="${name}"[\\s\\S]*?</section>`, "u"))?.[0] ?? "";
const plainText = (markup) => markup.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ").trim();
const homeSectionOrder = [...home.matchAll(/<section class="(home-[a-z-]+)"/gu)].map(([, name]) => name);
assert.deepEqual(homeSectionOrder, ["home-scan-hero", "home-lenses", "home-steps", "home-audiences", "home-services", "home-cta"], "home sections follow the approved order after the lenses");
const ids = [...home.matchAll(/\sid="([^"]+)"/gu)].map(([, id]) => id);
assert.equal(new Set(ids).size, ids.length, "home ids are unique");
assert.doesNotMatch(home, /home-project|home-areas|home-area-card|home-community-band|home-participation|home-text-link|EL PROYECTO|EXPLORA EL PROYECTO|SÚMATE|PARA LAS PERSONAS/u, "the sections replaced by the approved visual concept are gone from the home");
const stepsSection = homeSection("home-steps");
assert.match(stepsSection, /<h2 id="home-steps-title" class="home-steps__title">De una URL a un informe <em>en minutos\.<\/em><\/h2>/u, "steps section uses the reviewed title");
assert.equal((stepsSection.match(/<li class="home-step">/gu) ?? []).length, 3, "steps section has three steps");
for (const [title, text] of [
  ["Pega la dirección", "Con o sin https. Solo observamos lo que ve cualquier visitante."],
  ["Míralo en directo", "Legalidad, Privacidad, Seguridad y Rendimiento avanzan en paralelo ante tus ojos."],
  ["Comparte la evidencia", "Un informe público, con fuentes y un sello verificable para quien lo haga bien."],
]) {
  assert.match(stepsSection, new RegExp(`<h3>${title}</h3>\\s*<p>${text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}</p>`, "u"), `step "${title}" uses the reviewed copy`);
}
assert.match(stepsSection, /<div class="home-steps__flow" data-reveal>\s*<span class="home-steps__track" aria-hidden="true"><span class="home-steps__light"><\/span><\/span>/u, "the light line is decorative and sits in its own revealed flow container");
const audiencesSection = homeSection("home-audiences");
assert.match(audiencesSection, /<h2 id="home-audiences-title" class="home-audiences__title">La web nos afecta a todos\. <em>Desde lados distintos\.<\/em><\/h2>/u, "audiences section uses the reviewed title");
const audiences = [...audiencesSection.matchAll(/<a class="home-audience" href="([^"]+)">([\s\S]*?)<\/a>/gu)];
assert.deepEqual(audiences.map(([, href]) => href), ["/desarrollo-seguro/para-personas.html", "/desarrollo-seguro/para-empresas.html"], "the two audience cards link to the people and company pages");
for (const [, , body] of audiences) {
  assert.match(body, /<picture class="home-audience__media"><source srcset="\/desarrollo-seguro\/assets\/home\/[^"]+\.webp" type="image\/webp" \/><img class="home-audience__image" src="\/desarrollo-seguro\/assets\/home\/[^"]+\.jpg" alt="[^"]{20,}" width="960" height="640" loading="lazy" decoding="async" \/><\/picture>/u, "each audience card uses a WebP source with a JPEG fallback, declared size, lazy loading and a real alt text");
  assert.match(body, /<h3 class="home-audience__title">/u, "each audience card has a heading");
}
assert.deepEqual([...audiencesSection.matchAll(/<img\b[^>]*src="([^"]+)"/gu)].map(([, src]) => src), ["/desarrollo-seguro/assets/home/area-method.jpg", "/desarrollo-seguro/assets/home/area-analysis.jpg"], "the audience cards use the two retained photographs");
assert.match(audiencesSection, /Por qué te afecta/u, "the people card keeps its reviewed action label");
assert.match(audiencesSection, /Qué podemos hacer/u, "the company card keeps its reviewed action label");
const servicesSection = homeSection("home-services");
assert.match(servicesSection, /<h2 id="home-services-title" class="home-services__title">Analizar\. Adecuar\. <em>Crear\.<\/em><\/h2>/u, "services section uses the reviewed title");
assert.equal((servicesSection.match(/<li class="home-service">/gu) ?? []).length, 3, "services section has three service cards");
assert.deepEqual([...servicesSection.matchAll(/<a class="home-service__link" href="([^"]+)">/gu)].map(([, href]) => href), ["/app/", "/desarrollo-seguro/metodologia.html", "/desarrollo-seguro/metodologia.html"], "service cards link to the analyzer and to the methodology page");
assert.equal((servicesSection.match(/<img\b/gu) ?? []).length, 0, "service cards use glyphs, not photographs");
const ctaSection = homeSection("home-cta");
assert.match(ctaSection, /<h2 id="home-cta-title" class="home-cta__title">¿Qué hace tu web cuando nadie mira\?<\/h2>/u, "final call uses the reviewed question");
assert.match(plainText(ctaSection), /Descúbrelo en minutos\. Y si lo hace bien, demuéstralo con el sello\./u, "final call uses the reviewed lead");
assert.match(ctaSection, /<a href="mailto:contacto@desarrolloseguro\.org\?subject=Unirme%20a%20la%20comunidad">Unirte a la comunidad<\/a>/u, "the community contact stays as a text link in the final call");
assert.equal((home.match(/href="mailto:/gu) ?? []).length, 1, "the home has one mailto link");
assert.equal((home.match(/class="home-scan-form__frame"/gu) ?? []).length, 2, "both scan forms keep the same frame markup");
// Hero de la home (T5): titular de la lámina, formulario real sin JS y escena de ejemplo.
const heroSection = home.match(/<section class="home-scan-hero"[\s\S]*?<\/section>/u)?.[0] ?? "";
assert.ok(heroSection, "home opens with the scanner hero");
assert.match(heroSection.replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " "), /Mira lo que una web hace contigo\. Radiografiamos cualquier web en tiempo real/u, "scanner hero uses the reviewed copy");
assert.match(heroSection, /Analizador público · abierto y sin rastreadores/u, "scanner hero keeps the reviewed pill");
assert.match(heroSection, /Gratis[\s\S]*Sin registro[\s\S]*Evidencia verificable/u, "scanner hero keeps the reviewed meta line");
const scanForms = home.match(/<form class="home-scan-form"[\s\S]*?<\/form>/gu) ?? [];
assert.equal(scanForms.length, 2, "home has the scan form twice: in the hero and in the final call");
const scanFormPattern = /^<form class="home-scan-form" action="\/app\/" method="get" role="search" aria-label="[^"]+">\s*<div class="home-scan-form__frame">\s*<div class="home-scan-form__box">\s*<label class="home-scan-form__field">\s*<span class="home-scan-form__label">[^<]+<\/span>\s*<input class="home-scan-form__input" type="text" name="url" inputmode="url" autocomplete="url" required maxlength="2048" placeholder="[^"]+" \/>\s*<\/label>\s*<button class="home-scan-form__button" type="submit">Escanear<\/button>\s*<\/div>\s*<\/div>\s*<\/form>$/u;
for (const form of scanForms) {
  assert.match(form, scanFormPattern, "each scan form submits with GET to the app, needs no JavaScript and shares one markup structure");
  assert.doesNotMatch(form, /\sid="/u, "scan forms have no ids, so the component can be repeated on the page");
}
assert.equal(new Set(scanForms.map((form) => form.match(/<span class="home-scan-form__label">([^<]+)</u)?.[1])).size, 2, "each scan field has its own accessible label");
assert.equal(new Set(scanForms.map((form) => form.match(/aria-label="([^"]+)"/u)?.[1])).size, 2, "each search landmark has its own label");
assert.match(homeSection("home-scan-hero"), /<form class="home-scan-form"[^>]*role="search" aria-label="Analizar una web">/u, "the hero form keeps its landmark label");
const [scanForm] = scanForms;
assert.match(scanForm, /<input class="home-scan-form__input" type="text" name="url" inputmode="url" autocomplete="url" required maxlength="2048" placeholder="[^"]+" \/>/u, "scan field is a required text input named url");
assert.match(scanForm, /<button class="home-scan-form__button" type="submit">Escanear<\/button>/u, "scan form has a submit button labelled Escanear");
assert.match(scanForm, /<label class="home-scan-form__field">\s*<span class="home-scan-form__label">[^<]+<\/span>\s*<input/u, "scan field has an accessible label");
assert.match(homeSection("home-cta"), /<form class="home-scan-form"[\s\S]*?<\/form>/u, "the final call carries the scan form");
const homeCsp = home.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/u)?.[1] ?? "";
assert.match(homeCsp, /form-action 'self'/u, "home CSP lets its scan form submit to the app");
assert.doesNotMatch(homeCsp, /form-action 'none'/u, "home CSP no longer blocks the scan form");
for (const [index, path] of allPublicPages.entries()) {
  if (path === "desarrollo-seguro/index.html" || !allPublicPageContents[index].includes("Content-Security-Policy")) continue;
  assert.match(allPublicPageContents[index], /form-action 'none'/u, `${path} keeps form-action 'none'`);
}
const rotatorTag = home.match(/<script src="\/desarrollo-seguro\/home-placeholder-rotator\.js" defer><\/script>/gu) ?? [];
assert.equal(rotatorTag.length, 1, "home loads the placeholder rotator with defer");
const scene = heroSection.match(/<figure class="home-scanner"[\s\S]*?<\/figure>/u)?.[0] ?? "";
assert.match(scene, /<figure class="home-scanner" role="img" aria-label="Ejemplo ilustrativo del análisis de una web ficticia">/u, "scene exposes one accessible description");
assert.equal((scene.match(/>Ejemplo</gu) ?? []).length, 1, "scene shows exactly one visible Ejemplo label");
assert.doesNotMatch(scene, /<img\b|\sstyle="/u, "scene has no images and no inline styles");
for (const decorative of ["home-scanner__browser", "home-scanner__links", "home-scanner__score"]) {
  assert.match(scene, new RegExp(`class="${decorative}"[^>]*aria-hidden="true"`, "u"), `${decorative} is decorative`);
}
const sceneDomains = [...scene.matchAll(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b/gu)].map(([domain]) => domain);
assert.ok(sceneDomains.length >= 3, "scene names its example data sources");
for (const domain of sceneDomains) assert.match(domain, /\.example$/u, `${domain} in the scene is a reserved example domain`);
assert.match(scene, />56<\/span>/u, "scene states the final ethical score in the markup");
assert.match(scene, /3 hallazgos jurídicos acreditados/u, "scene states the three accredited legal findings (dictamen 39, 2)");
// Cinta de hallazgos y cinco lentes (T6, lámina v3).
const heroEnd = home.indexOf("</section>", home.indexOf('<section class="home-scan-hero"')) + "</section>".length;
const tickerStart = home.indexOf('<div class="home-ticker"');
const lensesStart = home.indexOf('<section class="home-lenses"');
assert.ok(tickerStart > 0, "home has the findings ticker");
assert.equal((home.match(/class="home-ticker"/gu) ?? []).length, 1, "home has exactly one ticker");
assert.equal(home.slice(heroEnd, tickerStart).trim(), "", "the ticker sits directly after the scanner hero");
assert.ok(lensesStart > tickerStart, "the five lenses section follows the ticker");
const ticker = home.slice(tickerStart, lensesStart);
assert.match(ticker, /<div class="home-ticker__track">\s*<ul class="home-ticker__set"/u, "ticker moves one track that holds both copies");
assert.match(ticker, /<div class="home-ticker" role="region" aria-label="[^"]+" tabindex="0">/u, "ticker is a labelled focusable region so keyboard users can pause it");
const tickerSets = [...ticker.matchAll(/<ul class="home-ticker__set[^"]*"([^>]*)>([\s\S]*?)<\/ul>/gu)];
assert.equal(tickerSets.length, 2, "ticker repeats its content exactly twice for a seamless loop");
assert.doesNotMatch(tickerSets[0][1], /aria-hidden/u, "the first ticker copy is read by assistive technology");
assert.match(tickerSets[1][1], /aria-hidden="true"/u, "the second ticker copy is aria-hidden");
assert.equal(tickerSets[0][2], tickerSets[1][2], "both ticker copies carry identical content");
const tickerItems = [...tickerSets[0][2].matchAll(/<li class="home-ticker__item home-ticker__item--(danger|ok)">[\s\S]*?<\/li>/gu)].map(([item, kind]) => ({ item, kind }));
assert.equal(tickerItems.length, 8, "ticker lists the eight reviewed findings");
assert.ok(tickerItems.some(({ kind }) => kind === "danger") && tickerItems.some(({ kind }) => kind === "ok"), "ticker mixes infractions and correct checks");
for (const { item, kind } of tickerItems) {
  const mark = item.match(/<span class="home-ticker__mark" aria-hidden="true">([^<]+)<\/span>/u)?.[1];
  assert.equal(mark, kind === "danger" ? "✕" : "✓", `ticker item marked ${kind} uses the matching symbol`);
}
assert.match(ticker, /Cookies antes de consentir<\/strong> · art\. 22\.2 LSSI/u, "ticker cites the cookie infraction with its precept");
const lenses = home.slice(lensesStart, home.indexOf("</section>", lensesStart) + "</section>".length);
assert.match(lenses, /<h2 id="home-lenses-title" class="home-lenses__title">Cinco lentes\. <span class="home-lenses__title-muted">Una sola verdad verificable\.<\/span><\/h2>/u, "lenses section uses the reviewed title");
assert.match(lenses, /Cada resultado enlaza con su evidencia\. Si algo no pudo comprobarse, lo decimos: nunca lo convertimos en un aprobado\./u, "lenses section uses the reviewed lead");
const lensNames = [...lenses.matchAll(/<article class="home-lens home-lens--(\w+)" data-pointer-glow>/gu)].map(([, name]) => name);
assert.deepEqual(lensNames, ["legal", "privacy", "security", "transparency", "performance"], "the five lenses appear in the reviewed order, each glowing under the pointer");
assert.match(lenses, /<dd>7 cookies no técnicas antes de decidir<\/dd>/u, "legal lens cites seven non-technical cookies before consent");
assert.match(lenses, /<dd>Art\. 22\.2 LSSI-CE<\/dd>/u, "legal lens cites Art. 22.2 LSSI-CE");
assert.match(lenses, /<dd>AEPD<\/dd>/u, "legal lens names the AEPD as competent body");
assert.match(lenses, /<p class="home-lens__stamp">OBSERVACIÓN TÉCNICA<\/p>/u, "legal lens carries a methodological stamp (dictamen 38, B3)");
assert.ok(lenses.includes(">Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro</h3>"), "legal lens title is the approved block literal (dictamen 39, 2)");
assert.ok(lenses.includes("<p class=\"home-lens__text\">La evidencia conservada permite describir un hecho concreto y relacionarlo con el requisito jurídico indicado. La calificación administrativa definitiva corresponde, en su caso, a la autoridad competente.</p>"), "legal lens text is the approved prudent literal (dictamen 39, 2)");
assert.match(home, />3 hallazgos jurídicos acreditados<\/small>/u, "home score note uses the approved count (dictamen 39, 2)");
for (const file of ["desarrollo-seguro/index.html", "desarrollo-seguro/para-empresas.html"]) {
  assert.doesNotMatch(await readFile(file, "utf8"), /infracci|incumplimientos? (?:legal|concreto)|nombre y apellidos/iu, `${file} keeps only approved legal wording (dictamen 39, 2)`);
}
assert.doesNotMatch(home, /INFRACCIÓN ACREDITADA|>Infracción:</u, "no sanction-suggesting chip on the home (dictamen 38, B3)");
for (const file of ["desarrollo-seguro/index.html", "desarrollo-seguro/para-empresas.html"]) {
  const page = await readFile(file, "utf8");
  assert.doesNotMatch(page, /multa|\b30\.000\b|150\.000|millones de euros|€/iu, `${file} states no sanction amounts (dictamen 38, B3)`);
  assert.doesNotMatch(page, /vueling/iu, `${file} does not mention the court fine (dictamen 38, B4)`);
}
const privacyChips = lenses.match(/<ul class="home-lens__visual home-lens__chips">([\s\S]*?)<\/ul>/u)?.[1] ?? "";
assert.equal((privacyChips.match(/home-lens__chip--danger/gu) ?? []).length, 5, "privacy lens shows the non-technical cookies as infraction chips");
assert.match(privacyChips, /\+3 más/u, "privacy lens states the remaining cookies so the count matches the seven in the legal lens");
for (const decorative of ["home-lens__net", "home-lens__bars"]) {
  assert.match(lenses, new RegExp(`<svg class="home-lens__visual ${decorative}"[^>]*aria-hidden="true"`, "u"), `${decorative} is an inline decorative SVG`);
}
assert.equal((lenses.match(/ style="/gu) ?? []).length, 0, "lenses and ticker markup has no inline styles");
assert.equal((ticker.match(/ style="/gu) ?? []).length, 0, "ticker markup has no inline styles");
assert.equal((lenses.match(/<img\b/gu) ?? []).length, 0, "lenses use inline SVG and text, not images");
const pointerGlowTag = home.match(/<script src="\/desarrollo-seguro\/pointer-glow\.js" defer><\/script>/gu) ?? [];
assert.equal(pointerGlowTag.length, 1, "home loads the pointer glow with defer");
const pointerGlowSource = await readFile("desarrollo-seguro/pointer-glow.js", "utf8");
assert.match(pointerGlowSource, /^\(function \w+\(\) \{/mu, "pointer glow lives in an IIFE with no global names");
assert.match(pointerGlowSource, /matchMedia\("\(pointer: fine\)"\)/u, "pointer glow only runs with a fine pointer, never on touch");
assert.match(pointerGlowSource, /prefers-reduced-motion: reduce/u, "pointer glow respects reduced motion");
assert.match(pointerGlowSource, /event\.pointerType !== "mouse"/u, "pointer glow ignores touch and pen input");
assert.doesNotMatch(pointerGlowSource, /innerHTML|insertAdjacentHTML|\beval\(|window\.\w+\s*=(?!=)|globalThis/u, "pointer glow never writes markup or globals");
const heroStyles = await readFile("desarrollo-seguro/styles/_home-hero.scss", "utf8");
assert.match(heroStyles, /\.home-scan-hero\s*\{[^}]*margin-top:\s*-68px/su, "the scan hero starts 68px under the sticky header");
const lensesStyles = await readFile("desarrollo-seguro/styles/_home-lenses.scss", "utf8");
const tickerStyles = await readFile("desarrollo-seguro/styles/_home-ticker.scss", "utf8");
for (const [file, source] of [["_home-lenses.scss", lensesStyles], ["_home-ticker.scss", tickerStyles]]) {
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/u, `${file} uses design tokens, not colour literals`);
}
assert.match(tickerStyles, /@keyframes home-ticker-move[\s\S]*?transform: translateX\(-50%\)/u, "ticker moves with transform only");
assert.match(tickerStyles, /\.home-ticker:hover \.home-ticker__track[\s\S]*?animation-play-state: paused/u, "ticker pauses on hover");
assert.match(tickerStyles, /\.home-ticker:focus \.home-ticker__track[\s\S]*?animation-play-state: paused/u, "ticker pauses on focus");
assert.match(tickerStyles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.home-ticker__track \{[^}]*animation: none/u, "ticker is static under reduced motion");
assert.match(tickerStyles, /\.home-ticker__item--danger \.home-ticker__mark,\s*\.home-ticker__item--danger \.home-ticker__title \{\s*color: var\(--ds-danger\)/u, "infraction findings use the danger token");
assert.match(lensesStyles, /\.home-lens__stamp \{[^}]*border: 2px solid var\(--ds-danger\)[^}]*color: var\(--ds-danger\)/su, "the infraction stamp uses the danger token in both themes");
assert.match(lensesStyles, /@media \(max-width: 760px\) \{[\s\S]*?\.home-lenses__grid \{\s*grid-template-columns: minmax\(0, 1fr\)/u, "lenses collapse to one column on narrow screens");
// El brillo de tarjeta vive en un mixin compartido con la vista de contenido; las lentes lo incluyen.
const surfaceMixins = await readFile("desarrollo-seguro/styles/_surface-mixins.scss", "utf8");
assert.match(lensesStyles, /@include m\.pointer-glow-card;/u, "lenses include the shared pointer-glow card mixin");
assert.match(surfaceMixins, /@mixin pointer-glow-card[\s\S]*?&:hover::before \{\s*opacity: 1/u, "the shared glow card reveals its glow on hover");
assert.doesNotMatch(surfaceMixins, /#[0-9a-fA-F]{3,8}\b|\brgba?\(/u, "shared surface mixins use design tokens, not colour literals");
const rotatorSource = await readFile("desarrollo-seguro/home-placeholder-rotator.js", "utf8");
assert.match(rotatorSource, /^\(function \w+\(\) \{/mu, "placeholder rotator lives in an IIFE with no global names");
assert.match(rotatorSource, /prefers-reduced-motion: reduce/u, "placeholder rotator respects reduced motion");
assert.match(rotatorSource, /addEventListener\("focus"/u, "placeholder rotator stops on focus");
assert.doesNotMatch(rotatorSource, /\.value\s*=|innerHTML|insertAdjacentHTML|\beval\(/u, "placeholder rotator never writes the field value or markup");

// Revelado al hacer scroll (T7): solo oculta contenido si el script añade js-reveal; la cabecera y el hero nunca se ocultan.
const revealCount = (home.match(/data-reveal/gu) ?? []).length;
assert.equal(revealCount, 9, "home marks its steps, audiences, services, final call and lenses for the scroll reveal");
assert.doesNotMatch(homeSection("home-scan-hero"), /data-reveal/u, "the scanner hero is never hidden by the reveal");
assert.match(home, /<script src="\/desarrollo-seguro\/scroll-reveal\.js" defer><\/script>/u, "home loads the scroll reveal with defer");
const revealSource = await readFile("desarrollo-seguro/scroll-reveal.js", "utf8");
assert.match(revealSource, /^\(function \w+\(\) \{/mu, "scroll reveal lives in an IIFE with no global names");
assert.match(revealSource, /new IntersectionObserver\(/u, "scroll reveal uses IntersectionObserver");
assert.match(revealSource, /prefers-reduced-motion: reduce/u, "scroll reveal respects reduced motion");
assert.match(revealSource, /document\.documentElement\.classList\.add\("js-reveal"\)/u, "the hidden state exists only after the script marks the document");
assert.doesNotMatch(revealSource, /innerHTML|insertAdjacentHTML|\beval\(|window\.\w+\s*=(?!=)|globalThis|\.style\./u, "scroll reveal never writes markup, styles or globals");
const motionStyles = await readFile("desarrollo-seguro/styles/_motion.scss", "utf8");
assert.match(motionStyles, /\.js-reveal \[data-reveal\]:not\(\.is-visible\)\s*\{\s*opacity: 0;/u, "reveal hides content only under the js-reveal class");
assert.doesNotMatch(motionStyles, /^\[data-reveal\]/mu, "no reveal rule applies without js-reveal");
const homeStyles = await readFile("desarrollo-seguro/styles/_home.scss", "utf8");
for (const partial of ["home-steps", "home-audiences", "home-services", "home-cta"]) {
  assert.match(homeStyles, new RegExp(`@use "${partial}";`, "u"), `_home.scss uses the ${partial} partial`);
}
for (const retiredPartial of ["_home-areas.scss", "_home-project.scss", "_home-community.scss"]) {
  await assert.rejects(access(`desarrollo-seguro/styles/${retiredPartial}`), { code: "ENOENT" });
}
assert.doesNotMatch(homeStyles, /home-areas|home-project|home-community/u, "_home.scss no longer imports the retired home partials");
for (const retiredImage of ["area-initiative", "area-community", "community-band"]) {
  assert.doesNotMatch(allPublicMarkup, new RegExp(retiredImage, "u"), `${retiredImage} is no longer referenced by any public page`);
  await assert.rejects(access(`desarrollo-seguro/assets/home/${retiredImage}.jpg`), { code: "ENOENT" });
  await assert.rejects(access(`desarrollo-seguro/assets/home/${retiredImage}.webp`), { code: "ENOENT" });
}
const imageDescriptions = [
  ["/desarrollo-seguro/assets/home/area-analysis.jpg", "Una analista revisa en una pantalla un informe visual de seguridad y privacidad."],
  ["/desarrollo-seguro/assets/home/area-method.jpg", "Una mujer mayor prueba un terminal de autoservicio mientras una especialista la acompaña."],
  ["/desarrollo-seguro/assets/audiences/para-personas.jpg", "Una mujer consulta la llegada del autobús en el móvil mientras espera en la parada."],
  ["/desarrollo-seguro/assets/audiences/para-empresas.jpg", "Una librera y una compañera preparan un pedido de comercio electrónico en su tienda."],
  ["/desarrollo-seguro/assets/actualidad/brechas-2026.jpg", "Una técnica revisa un rack de servidores mientras una compañera documenta el incidente."],
  ["/desarrollo-seguro/assets/actualidad/aviso-brecha.jpg", "Un hombre lee una notificación en el móvil en un andén de tren."],
  ["/desarrollo-seguro/assets/actualidad/servicios-externos.jpg", "Una tendera entrega un paquete a una mensajera que escanea la etiqueta."],
  ["/desarrollo-seguro/assets/actualidad/vias-legales-brecha.jpg", "Una asesora jurídica conversa con una clienta junto a un edificio público."],
  ["/desarrollo-seguro/assets/actualidad/cookies-rastreo.jpg", "El reflejo de una persona con su móvil se mezcla con las luces urbanas en una ventana de tranvía."],
  ["/desarrollo-seguro/assets/actualidad/consentimiento-cookies.jpg", "Una persona piensa antes de elegir una opción de privacidad en una tableta."],
];
for (const [imagePath, alt] of imageDescriptions) {
  assert.ok(allPublicMarkup.includes(`src="${imagePath}" alt="${alt}"`), `${imagePath} has topic-specific alternative text`);
}
// T9a · Públicos: plantilla de contenido (lámina vista-contenido-v1) con los textos actuales.
const audienceExpectations = {
  "desarrollo-seguro/para-personas.html": {
    h2: ["Tus datos y tu capacidad de decidir", "Una brecha puede tener consecuencias que duran", "Una barrera puede impedirte usar el servicio", "Los recursos que carga una página también los pagas tú", "Esperas, errores y bloqueos te hacen perder tiempo"],
    ordinals: ["01 / PRIVACIDAD", "02 / SEGURIDAD", "03 / ACCESIBILIDAD", "04 / DATOS Y BATERÍA", "05 / TIEMPO Y TAREAS"],
    steps: 0,
  },
  "desarrollo-seguro/para-empresas.html": {
    h2: ["La calidad se demuestra en cómo funciona el servicio", "Entender antes de cambiar", "Mejorar el software que ya tenéis", "Crear desde el inicio con criterios éticos", "Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro"],
    ordinals: ["01 / RESPONSABILIDAD", "02 / ANÁLISIS", "03 / ADECUACIÓN", "04 / DESARROLLO", "05 / EJEMPLOS LEGALES DOCUMENTADOS"],
    steps: 2, // Sin el precedente de la multa judicial (dictamen 38, B4).
  },
};
for (const [path, expected] of Object.entries(audienceExpectations)) {
  const html = await readFile(path, "utf8");
  const main = html.match(/<main id="contenido">[\s\S]*<\/main>/u)?.[0] ?? "";
  assert.equal((main.match(/<h1\b/gu) ?? []).length, 1, `${path} has one H1`);
  assert.match(main, /<section class="content-hero page-shell" aria-labelledby="audience-hero-title">/u, `${path} opens with the content hero`);
  assert.match(main, /<figure class="content-hero__media">\s*<picture>\s*<source srcset="\/desarrollo-seguro\/assets\/audiences\/[^"]+\.webp" type="image\/webp" \/>\s*<img src="\/desarrollo-seguro\/assets\/audiences\/[^"]+\.jpg" alt="[^"]{20,}" width="960" height="640" fetchpriority="high" \/>\s*<\/picture>\s*<\/figure>/u, `${path} shows the photograph in a rounded figure with size and priority`);
  const cards = [...main.matchAll(/<article class="content-card"[^>]*>([\s\S]*?)<\/article>/gu)].map(([, body]) => body);
  assert.equal(cards.length, 5, `${path} has five article cards`);
  cards.forEach((body, index) => {
    assert.match(body, /<svg class="content-pict" viewBox="0 0 112 72" aria-hidden="true" focusable="false">/u, `${path} card ${index + 1} has a decorative pictogram`);
    assert.match(body, new RegExp(`<p class="content-card__ordinal">${expected.ordinals[index]}</p>`, "u"), `${path} card ${index + 1} keeps its ordinal`);
    assert.match(body, new RegExp(`<h2>${expected.h2[index]}</h2>`, "u"), `${path} card ${index + 1} keeps its heading`);
  });
  assert.equal((main.match(/<ol class="content-steps">/gu) ?? []).length, expected.steps > 0 ? 1 : 0, `${path} uses the steps variant only where the page has steps`);
  assert.equal((main.match(/<li class="content-step"/gu) ?? []).length, expected.steps, `${path} keeps its ${expected.steps} steps`);
  assert.match(main, /<aside class="content-callout" data-reveal>/u, `${path} closes its content with the callout`);
  assert.match(main, /<div class="content-cta" data-reveal><p>(?:[^<]|<a [^>]*>[^<]*<\/a>)+<\/p><a class="button button-primary" href="[^"]+">[^<]+<\/a><\/div>/u, `${path} ends with the call to action row`);
  assert.doesNotMatch(main, /method-|home-hero__|eyebrow--light|section-ordinal|callout-icon/u, `${path} no longer uses the retired content classes`);
  assert.match(html, /<script src="\/desarrollo-seguro\/pointer-glow\.js" defer><\/script><script src="\/desarrollo-seguro\/scroll-reveal\.js" defer><\/script>/u, `${path} loads the card glow and reveal with defer`);
}
// Los pasos sin variante no dejan columnas vacías: la línea de luz no puede apuntar a un hueco.
{
  const stepsStyles = await readFile("desarrollo-seguro/styles/_content-steps.scss", "utf8");
  const columns = Number(stepsStyles.match(/\.content-steps \{[^}]*?grid-template-columns: repeat\((\d+),/u)?.[1]);
  assert.equal(columns, audienceExpectations["desarrollo-seguro/para-empresas.html"].steps, "para-empresas has as many step columns as steps");
}
// T9b · Qué hacemos: cabecera sin fotografía, dos tarjetas con pictograma, introducción en texto,
// pasos de la variante A, callout final y, tras el aviso de rectificación, lista de corrección.
{
  const main = methodology.match(/<main id="contenido">[\s\S]*<\/main>/u)?.[0] ?? "";
  assert.equal((main.match(/<h1\b/gu) ?? []).length, 1, "metodologia has one H1");
  assert.match(main, /<section class="content-hero content-hero--plain page-shell" aria-labelledby="methodology-title">\s*<div class="content-hero__text">\s*<p class="eyebrow">ANÁLISIS · ADECUACIÓN · DESARROLLO<\/p>\s*<h1 id="methodology-title">Software más ético, desde el análisis hasta su creación\.<\/h1>/u, "metodologia opens with the plain text header");
  assert.doesNotMatch(main, /<figure|<picture|<img\b/u, "metodologia header has no photograph");
  const methodologyCards = [...main.matchAll(/<article class="content-card"[^>]*>([\s\S]*?)<\/article>/gu)].map(([, body]) => body);
  assert.equal(methodologyCards.length, 2, "metodologia has two article cards");
  ["01 / QUÉ HACEMOS", "02 / ANALIZADOR PÚBLICO"].forEach((ordinal, index) => {
    assert.match(methodologyCards[index], /<svg class="content-pict" viewBox="0 0 112 72" aria-hidden="true" focusable="false">/u, `metodologia card ${index + 1} has a decorative pictogram`);
    assert.match(methodologyCards[index], new RegExp(`<p class="content-card__ordinal">${ordinal}</p>`, "u"), `metodologia card ${index + 1} keeps its ordinal`);
  });
  assert.match(main, /<div class="content-intro" data-reveal>\s*<p class="content-intro__ordinal">03 \/ EL RECORRIDO<\/p>\s*<h2>De una dirección web a una lectura documentada\.<\/h2>/u, "metodologia introduces the steps in text");
  assert.equal((main.match(/<ol class="content-steps content-steps--four">/gu) ?? []).length, 2, "metodologia has the recorrido list and the correction list");
  assert.deepEqual([...main.matchAll(/<span class="content-step__mark">([^<]+)<\/span>/gu)].map(([, mark]) => mark), ["OBJETIVO", "EVIDENCIA", "CRITERIO", "INFORME", "SOLICITUD", "VERIFICACIÓN", "DECISIÓN", "RESPUESTA"], "metodologia keeps its step marks in order");
  assert.equal((main.match(/<li class="content-step"/gu) ?? []).length, 8, "metodologia has its eight steps (recorrido and correction)");
  assert.match(main, /<div class="content-intro" id="si-un-informe-es-erroneo" data-reveal>\s*<svg class="content-pict"[^>]*>[\s\S]*?<\/svg>\s*<p class="content-intro__ordinal">04 \/ SI UN INFORME ES ERRÓNEO<\/p>\s*<h2>Puedes pedir la revisión de un hallazgo\.<\/h2>/u, "metodologia introduces the correction procedure with a pictogram");
  assert.match(main, /<a href="mailto:contacto@desarrolloseguro\.org">contacto@desarrolloseguro\.org<\/a>/u, "metodologia names the only public correction channel");
  assert.match(main, /plazo objetivo de 10 días hábiles/u, "metodologia states the objective response period");
  assert.match(main, /No retiramos un incumplimiento legal acreditado solo porque no estés de acuerdo con su calificación/u, "metodologia states that accredited findings are not withdrawn for disagreement");
  assert.match(main, /Revisamos la evidencia y te enviamos una decisión motivada: mantener el hallazgo o reconocer el error\./u, "metodologia step 03 describes the review and motivated decision");
  assert.match(main, /publicamos un informe nuevo corregido y te lo comunicamos; el informe anterior caduca según la retención\./u, "metodologia step 03 states that a corrected report is published as a new report");
  assert.doesNotMatch(main, /retiramos el hallazgo|lo indicamos en el informe|anotar|retirar el hallazgo/u, "metodologia does not promise withdrawal or annotation of published reports");
  assert.doesNotMatch(main, /<form\b|<input\b|<textarea\b/u, "metodologia offers no correction form");
  assert.match(main, /<aside class="content-callout" data-reveal>\s*<span class="content-callout__icon" aria-hidden="true">i<\/span>\s*<div><h2>Cómo leer la puntuación de Legalidad<\/h2>/u, "metodologia closes its score explanation as a callout");
  assert.match(main, /<div class="content-cta" data-reveal><p>[^<]*<a href="\/desarrollo-seguro\/privacidad\.html">Privacidad y alcance<\/a>[^<]*<a href="\/desarrollo-seguro\/sello\.html">Sello e informes<\/a>[^<]*<\/p><a class="button button-primary" href="\/app\/">Analizar una web<\/a><\/div>/u, "metodologia ends with the call to action row");
  assert.match(methodology, /<script src="\/desarrollo-seguro\/pointer-glow\.js" defer><\/script><script src="\/desarrollo-seguro\/scroll-reveal\.js" defer><\/script>/u, "metodologia loads the card glow and reveal with defer");
  assert.doesNotMatch(main, /method-|section-ordinal|callout-icon|step-no|class="step-mark"/u, "metodologia no longer uses the retired classes");
  const retiredClasses = /method-intro|method-steps|method-callout|method-content|section-ordinal|callout-icon|step-no|step-mark/u;
  for (const path of [...allPublicPages, "desarrollo-seguro/styles/_content-legal.scss"]) {
    const content = await readFile(path, "utf8").catch(() => "");
    assert.doesNotMatch(content, retiredClasses, `${path} does not use or define the retired methodology classes`);
  }
}
await assert.rejects(access("desarrollo-seguro/styles/_audience-hero.scss"), { code: "ENOENT" });
assert.doesNotMatch(await readFile("desarrollo-seguro/styles.scss", "utf8") + homeStyles, /audience-hero/u, "no stylesheet imports the retired audience hero");
const contentViewStyles = await readFile("desarrollo-seguro/styles/_content-view.scss", "utf8");
assert.doesNotMatch(contentViewStyles + await readFile("desarrollo-seguro/styles/_content-steps.scss", "utf8") + await readFile("desarrollo-seguro/styles/_content-pictograms.scss", "utf8"), /#[0-9a-fA-F]{3,8}\b|rgba?\(/u, "content view partials use theme tokens only");
assert.match(methodology, /Qué hacemos|ANÁLISIS · ADECUACIÓN · DESARROLLO/u);
assert.match(privacy, /Privacidad|privacidad/u);
const policyAnchors = [...privacyPolicy.matchAll(/<nav class="legal-index"[\s\S]*?<\/nav>/gu)][0]?.[0].matchAll(/href="#([^"]+)"/gu) ?? [];
const policyAnchorIds = [...policyAnchors].map(([, id]) => id);
assert.equal(policyAnchorIds.length, 8, "the policy index links to its eight sections");
// Dictamen 53, puntos 2 y 21 (custodia y métricas técnicas), literales exactos.
for (const literal of [
  'Los informes y evidencias incluidos en un registro de custodia se conservan hasta el cierre de la reclamación, investigación o procedimiento y, como regla general, durante un máximo de cinco años desde ese cierre. La conservación se revisa periódicamente y se limita a lo necesario para la finalidad que la justificó.',
  'Las métricas técnicas internas de análisis que no forman parte de la evidencia publicada se eliminan, con carácter general, a los 30 días desde la última actividad del análisis. La evidencia de auditoría y los informes se conservan conforme a los plazos específicos indicados en esta política.',
]) assert.ok(privacyPolicy.includes(literal), `policy states: ${literal.slice(0, 60)}`);
for (const id of policyAnchorIds) assert.match(privacyPolicy, new RegExp(`<h2 id="${id}">`, "u"), `policy index target #${id} exists as a section heading`);
assert.match(privacyPolicy, /Eduardo Fernández Pastor/u);
assert.match(privacyPolicy, /Avenida de América 46, 4\.º A, 50007 Zaragoza/u);
assert.match(privacyPolicy, /contacto@desarrolloseguro\.org/u);
assert.match(privacyPolicy, /ds-first-entry-notice-dismissed/u);
assert.match(privacyPolicy, /60 minutos/u);
assert.match(privacyPolicy, /90 días/u);
assert.match(privacyPolicy, /máximo de 12 meses desde su publicación\./u);
// Dictamen 53, puntos 1, 3 y 11: literales exactos.
for (const literal of [
  "El informe deja de ser el vigente cuando se publica una versión posterior, pero puede conservarse como histórico durante el plazo indicado en esta política. La evidencia técnica detallada se elimina a los 90 días. Después solo se conserva el resumen, la fecha, el resultado y la huella digital, salvo reclamación, investigación o deber legal.",
  "Tras dejar de estar expuesto, conservamos durante un máximo de cinco años un resumen interno del informe, con su identificador, fecha, resultado, versión metodológica y huella digital. No incluye la evidencia técnica detallada.",
  "El informe puede consultarse mediante un enlace no indexado durante el plazo indicado. Las personas que dispongan del enlace podrán acceder a él.",
]) assert.ok(privacyPolicy.includes(literal), `privacy policy keeps the dictamen 53 literal: ${literal.slice(0, 40)}`);
assert.doesNotMatch(privacyPolicy, /hasta que sean sustituidos/u, "a superseded report is not promised to be deleted");
assert.match(privacyPolicy, /no permite reconstruir la evidencia eliminada/u);
assert.match(privacyPolicy, /no hay rotación ni plazo de borrado automático/u);
assert.match(privacyPolicy, /artículo 6\.1\.f del RGPD/u);
assert.match(privacyPolicy, /Según la configuración actual del servicio, confirmada por el responsable, los datos de usuarios alojados no se transfieren fuera del Espacio Económico Europeo/u);
assert.match(privacyPolicy, /contrato de tratamiento, disponible para VPS/u);
assert.doesNotMatch(privacyPolicy, /tratamiento en Hosting/u, "VPS disclosures do not cite IONOS's hosting-only statement");
assert.match(seal, /sello|distintivo/iu);
assert.match(seal, /href="\/desarrollo-seguro\/verificar\.html"/u, "seal page links to the public verifier");
assert.match(verifier, /noindex, nofollow/u, "verification tokens are excluded from indexing");
assert.match(verifier, /verificar\.js/u, "verification page loads its local verifier script");
assert.match(verifier, /id="verification-result"/u, "verification page has an accessible result region");
assert.match(verifier, /id="verification-report-summary"/u, "verification page has a report summary region");
assert.match(verifier, /id="verification-categories"/u, "verification page exposes evaluated certification categories");
assert.match(verifier, /id="verification-report-link"/u, "verification page links to the full public report");
assert.match(verifier, /Logotipo de Desarrollo Seguro/u, "verification page shows the approved logo beside authenticity status");
assert.match(seal, /badge-widget\.js/u, "seal page documents the live embeddable widget");
assert.doesNotMatch(seal, /data-report-id/u, "the public embed does not pin the seal to a report that will age out");
for (const html of pageContents.slice(0, 4)) {
  assert.equal((html.match(/<a data-ds-verified-badge/gu) ?? []).length, 1, "each informational page has one dynamic footer badge");
  assert.match(html, /data-hostname="desarrolloseguro\.org"/u, "the footer badge is bound to Desarrollo Seguro");
  assert.match(html, /src="\/desarrollo-seguro\/badge-widget\.js"/u, "the footer loads the same-origin badge widget");
  assert.match(html, /script-src 'self';[\s\S]*?img-src 'self'; connect-src 'self'/u, "footer badge capabilities are narrowly declared in CSP");
}
assert.doesNotMatch(verifier, /data-ds-verified-badge/u, "the verifier page does not show a self-referential badge");
await assert.rejects(access("desarrollo-seguro/informe-grumphya-prototipo.html"), { code: "ENOENT" });
await assert.rejects(access("desarrollo-seguro/informe-grumphya-prototipo.scss"), { code: "ENOENT" });
assert.match(verifier, /no-referrer/u, "verification links do not leak tokens through referrers");
assert.equal((designTokens.match(/^\$(?:paper|ink|turquoise|coral):/gmu) ?? []).length, 0, "color lives in themes, not in layout tokens");
assert.equal((designTokens.match(/^#[0-9a-fA-F]|^rgba?\(/gmu) ?? []).length, 0, "the layout tokens hold no color literals");
assert.match(themeStyles, /^:root \{\n  color-scheme: dark;/mu, "the site defaults to the dark theme");
assert.match(themeStyles, /\[data-theme="light"\] \{\n  color-scheme: light;/u, "the light theme is selected explicitly with data-theme");
assert.match(themeStyles, /--ds-logo-tile: #f4efe6;/u, "the logo tile is the same in both themes");
assert.equal((themeStyles.match(/--ds-danger:/gu) ?? []).length, 1, "the infraction red is declared once, so it is identical in both themes");
assert.match(lensesStyles, /\.home-lens__chip--danger \{[^}]*border-color: var\(--ds-danger-chip-border\);\s*color: var\(--ds-danger-ink\);\s*background: var\(--ds-danger-bg\)/su, "infraction chip text uses the readable ink while border and fill keep the D7 red");
assert.match(await readFile("apps/desarrollo-seguro/web/src/public-scan-portal/legal-chip.scss", "utf8"), /color: var\(--ds-danger-ink\);/u, "the V1 /app/ legal chip text uses the readable ink (dictamen 38)");
for (const sassFile of staticStyleSources) {
  const source = await readFile(sassFile, "utf8");
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|rgba?\(/u, `${sassFile} uses theme tokens instead of color literals`);
  assert.doesNotMatch(source, /var\(--(?:paper|ink|turquoise|coral)\)|data-theme="dark"/u, `${sassFile} uses the --ds-* token names`);
}
assert.match(designTokens, /\$type-h1:\s*clamp\(48px,\s*6\.2vw,\s*92px\)/u, "the display size follows the agreed type scale");
assert.match(designTokens, /\$font-text:\s*-apple-system,\s*BlinkMacSystemFont/u, "text uses the system font stack");
for (const sassFile of staticStyleSources) {
  assert.doesNotMatch(await readFile(sassFile, "utf8"), /@font-face/u, `${sassFile} declares no font files`);
}
assert.equal((designTokens.match(/^\$space-(?:small|medium|large|section):/gmu) ?? []).length, 4, "the public layout has four spacing tokens");
assert.equal((designTokens.match(/^\$type-(?:body|small|lead|h1|h2|h3|mono):/gmu) ?? []).length, 7, "the public typography has the agreed seven size tokens");
assert.match(styles[0], /@use "\.\/styles\/foundation"/u, "the public site uses its new Sass design system");
assert.match(navigationStyles, /\.site-header\s*\{[^}]*position:\s*sticky/su, "the public navigation remains sticky");
assert.match(navigationStyles, /\.main-nav a:hover,\s*\.main-nav a\[aria-current="page"\]\s*\{[^}]*background:\s*var\(--ds-fill\)/su, "the current navigation item gets a subtle fill, not an underline");
assert.match(navigationStyles, /\.site-header\s*\{[^}]*border-radius:\s*t\.\$chrome-radius[^}]*backdrop-filter:/su, "the header is a floating translucent card with the shared radius");
assert.match(navigationStyles, /\.brand-isotype\s*\{[^}]*background:\s*var\(--ds-logo-tile\)/su, "the isotype sits on the logo tile in both themes");
assert.doesNotMatch(navigationStyles, /invert\(1\)/u, "the isotype is not inverted for the dark theme");
assert.match(navigationStyles, /\.site-header \.brand-isotype\s*\{[^}]*height:\s*t\.\$chrome-control-height \+ 2 \* list\.nth\(t\.\$chrome-padding, 1\)/su, "the header isotype fills the header's inner height");
assert.match(navigationStyles, /\.site-header \.brand\s*\{[^}]*align-self:\s*stretch/su, "the header brand stretches to bleed against the header edge");
assert.match(navigationStyles, /@media \(prefers-reduced-motion: reduce\)/u, "navigation motion is disabled under reduced motion");
assert.match(navigationStyles, /\.brand-wordmark__development\s*\{[^}]*color:\s*var\(--ds-text\)/su, "the wordmark uses the active theme's text color for Desarrollo");
assert.match(navigationStyles, /\.brand-wordmark__security\s*\{[^}]*color:\s*var\(--ds-accent\)/su, "the wordmark uses the active theme's accent color for Seguro");
assert.match(navigationStyles, /\.mobile-nav__links a\[aria-current="page"\]/u, "the mobile menu identifies the current page");
assert.match(navigationStyles, /\.button-primary,\s*\.button-coral,\s*\.header-cta\s*\{[^}]*background:\s*linear-gradient\(135deg,\s*var\(--ds-btn-from\),\s*var\(--ds-btn-to\)\)/su, "all primary actions use the turquoise gradient");
assert.match(navigationStyles, /\.header-cta:hover\s*\{[^}]*transform:\s*translateY\(-1px\)[^}]*box-shadow:/su, "the header CTA lifts and gains glow on hover");
assert.match(navigationStyles, /\.button:hover\s*\{[^}]*border-color:\s*var\(--ds-accent\)[^}]*color:\s*var\(--ds-accent\)[^}]*background:\s*var\(--ds-bg\)[^}]*box-shadow:/su, "content buttons keep the palette inversion on hover");
assert.match(navigationStyles, /\.header-cta,\s*\.button\s*\{[^}]*border:\s*1px solid transparent/su, "buttons reserve a 1px border so hover does not shift their size");
assert.match(newsListStyles, /\.news-grid \.news-card \{\s*@include m\.pointer-glow-card;/u, "Actualidad grid cards use the shared pointer-glow card mixin");
assert.match(newsListStyles, /\.news-card--lead\s*\{[^}]*background:[^;]*var\(--ds-surface\)/su, "the Actualidad lead card uses the surface token of the active theme");
assert.match(newsListStyles, /\.news-card h2\s*\{[^}]*color:\s*var\(--ds-text\)/su, "Actualidad headings use the active theme text token");
assert.doesNotMatch(newsListStyles + articleStyles, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/u, "Actualidad partials use no literal colors");
assert.match(actuality, /<section class="news-view page-shell"[^>]*>\s*<h1 class="news-view__title">Actualidad, guías e información<\/h1>/u, "Actualidad opens its section with the requested H1");
assert.match(actuality, /<article class="news-card news-card--lead" data-reveal>/u, "Actualidad shows the lead article in horizontal form");
assert.equal((actuality.match(/<article class="news-card" data-pointer-glow data-reveal>/gu) ?? []).length, 6, "Actualidad grid cards glow with the pointer and reveal on scroll");
assert.match(actuality, /<div class="news-grid">/u, "Actualidad wraps the six grid cards in the news grid");
assert.equal((actuality.match(/fetchpriority="high"/gu) ?? []).length, 1, "Actualidad prioritizes only the lead photo");
assert.match(actuality, /<script src="\/desarrollo-seguro\/pointer-glow\.js" defer><\/script>\s*<script src="\/desarrollo-seguro\/scroll-reveal\.js" defer><\/script>/u, "Actualidad loads the card glow and reveal with defer");
assert.equal((actuality.match(/<h1\b/gu) ?? []).length, 1, "Actualidad has one H1");
assert.doesNotMatch(actuality, /news-masthead|news-deck|news-edition|Lo que pasa|CUADERNO DE ACTUALIDAD|EDICIÓN DIGITAL|INFORMACIÓN Y CONTEXTO/u, "the former Actualidad masthead is removed");
assert.match(newsListStyles, /\.news-view__title\s*\{[^}]*color:\s*var\(--ds-text\);[^}]*font-size:\s*t\.\$type-h1;/su, "the Actualidad H1 uses the page-title size in the text token");
const newsCards = [...actuality.matchAll(/<article class="news-card[^"]*"[^>]*>([\s\S]*?)<\/article>/gu)];
assert.equal(newsCards.length, 7, "Actualidad contains seven article cards");
for (const [, card] of newsCards) {
  assert.doesNotMatch(card, /<h2><a\b/u, "news card headlines are not plain links");
  assert.match(card, /<picture class="news-card__picture"><source srcset="[^"]+\.webp" type="image\/webp" \/><img class="news-card__image"[^>]+(?:loading="lazy"|fetchpriority="high")/u, "each news card prefers its local WebP photo and retains a JPEG fallback");
  assert.match(card, /<a class="button(?: button-coral)? news-card__read"/u, "news cards use the shared action button style");
  assert.ok(card.indexOf("class=\"news-card__section\"") < card.indexOf("<h2>"), "each news card places its editorial label before its title (lámina v1)");
  assert.doesNotMatch(card, /class="news-card__date"/u, "news cards omit the secondary date or metadata line");
}
assert.equal((actuality.match(/class="news-card__image"/gu) ?? []).length, 7, "Actualidad has one editorial image for each article card");
assert.doesNotMatch(actuality, /class="news-card__read"[^>]*>[^<]*<span[^>]*>→/u, "news buttons have no decorative arrows");
assert.doesNotMatch(actuality, /class="news-card__read"[^>]*>[^<]*(?:→|↗)/u, "news button text contains no arrow glyphs");

const articleOrder = newsCards.map(([, card]) => {
  const href = card.match(/<a class="button(?: button-coral)? news-card__read" href="([^"]+)"/u)?.[1];
  const source = card.match(/<source srcset="([^"]+\.webp)" type="image\/webp" \/>/u)?.[1];
  assert.ok(href, "each card exposes its local article destination");
  assert.ok(source, "each card exposes a WebP thumbnail source");
  return { href, source };
});
assert.equal(articlePageEntries.length, 7, "Actualidad has seven article detail pages");
assert.equal(new Set(articleOrder.map(({ source }) => source)).size, 7, "each Actualidad topic has its own editorial image");
assert.ok(articleOrder.every(({ source }) => source.startsWith("/desarrollo-seguro/assets/actualidad/")), "each Actualidad topic uses its own editorial asset collection");
for (const { path, html } of articlePageEntries) {
  const articleHref = `/${path.replace(/\.html$/u, ".html")}`;
  const cover = html.match(/<figure class="article-cover">([\s\S]*?)<\/figure>/u)?.[1] ?? "";
  const coverSource = cover.match(/<source srcset="([^"]+\.webp)" type="image\/webp" \/>/u)?.[1];
  const coverImage = cover.match(/<img src="([^"]+\.jpg)" alt="([^"]+)" width="960" height="640" fetchpriority="high" \/>/u);
  const sidebar = html.match(/<aside class="article-latest"[\s\S]*?<\/aside>/u)?.[0] ?? "";
  const relatedEntries = [...sidebar.matchAll(/<li class="latest-article"><a href="([^"]+)"[^>]*><picture><source srcset="([^"]+\.webp)" type="image\/webp" \/><img src="([^"]+\.jpg)" alt="" width="96" height="72" loading="lazy" decoding="async" \/><\/picture><span>([^<]+)<\/span><\/a><\/li>/gu)];
  const relatedHrefs = relatedEntries.map(([, href]) => href);
  const expectedHrefs = articleOrder.map(({ href }) => href).filter((href) => href !== articleHref).slice(0, 5);
  const titleCount = (html.match(/<h1\b/gu) ?? []).length;

  assert.equal(titleCount, 1, `${path} has one primary headline`);
  assert.match(cover, /<div class="article-cover__shade" aria-hidden="true"><\/div>/u, `${path} protects the overlaid title with a decorative contrast layer`);
  assert.ok(coverSource, `${path} prefers a WebP cover image`);
  assert.ok(coverImage, `${path} keeps its correctly sized local JPEG fallback and descriptive alternative text`);
  assert.equal(coverSource?.replace(/\.webp$/u, ".jpg"), coverImage?.[1], `${path} WebP cover has a matching JPEG fallback`);
  const cardSource = articleOrder.find(({ href }) => href === articleHref)?.source;
  // El artículo de patrones usa como portada la fotografía del dossier de brechas: su tarjeta es el diagrama, que no sirve como fondo con velo.
  const expectedCoverSource = path.endsWith("patrones-brechas-diciembre-2026.html") ? "/desarrollo-seguro/assets/actualidad/brechas-2026.webp" : cardSource;
  assert.equal(coverSource, expectedCoverSource, `${path} uses its Actualidad card photo, or the dossier photo when the card is a diagram`);
  assert.equal(relatedEntries.length, 5, `${path} has five linked thumbnail articles`);
  assert.deepEqual(relatedHrefs, expectedHrefs, `${path} follows Actualidad's editorial order and omits itself`);
  for (const [, href, webp, jpeg, title] of relatedEntries) {
    const linkedArticle = articlePageEntries.find(({ path: articlePath }) => href === `/${articlePath}`);
    const linkedTitle = linkedArticle?.html.match(/<h1>([^<]+)<\/h1>/u)?.[1];
    assert.equal(webp.replace(/\.webp$/u, ".jpg"), jpeg, `${path} sidebar thumbnails retain a JPEG fallback`);
    assert.equal(title, linkedTitle, `${path} sidebar links show each destination's article title`);
  }
  assert.ok(html.indexOf('<aside class="article-latest"') > html.lastIndexOf("</article>"), `${path} places related articles after the article in document order for mobile`);
  assert.doesNotMatch(html, /class="article-header"|class="article-byline"|<p class="eyebrow"/u, `${path} omits the removed category and author/date metadata`);
  for (const [, imageAlt] of sidebar.matchAll(/<img src="[^"]+" alt="([^"]*)" width="96" height="72" loading="lazy" decoding="async" \/>/gu)) {
    assert.equal(imageAlt, "", `${path} treats each sidebar thumbnail as decorative beside its linked title`);
  }
}
assert.match(articleStyles, /\.article-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(260px,\s*320px\)/su, "article details use a right sidebar on desktop");
assert.match(articleStyles, /\.article-latest\s*\{[^}]*background:\s*var\(--ds-surface\)/su, "the latest articles widget uses the active theme's surface token");
assert.match(articleStyles, /\.article-cover__shade\s*\{[^}]*linear-gradient/su, "the cover uses a gradient to preserve headline contrast");
assert.match(articleStyles, /\.article-body\s*\{[^}]*max-width:\s*68ch;/su, "article bodies use a reading width of about 68 characters");
assert.equal((await readFile("desarrollo-seguro/actualidad/cookies-y-rastreo.html", "utf8")).match(/<figure class="article-figure">/gu)?.length, 1, "the cookies article keeps its one intermediate photograph");
assert.match(articleStyles, /@media\s*\(max-width:\s*760px\)[\s\S]*?\.article-layout\s*\{\s*grid-template-columns:\s*1fr/su, "the related articles sidebar stacks below the article on mobile");
for (let index = 0; index < allPublicPageContents.length; index += 1) {
  assert.match(allPublicPageContents[index], /<link rel="icon" type="image\/svg\+xml" href="\/desarrollo-seguro\/assets\/favicon\.svg" \/>/u, `${allPublicPages[index]} declares the local SVG favicon`);
  const nav = allPublicPageContents[index].match(/<nav class="main-nav"[^>]*>([\s\S]*?)<\/nav>/u)?.[1] ?? "";
  const currentItems = [...nav.matchAll(/<a\b([^>]*)>/gu)].filter(([, attributes]) => attributes.includes('aria-current="page"'));
  const isLegalPage = ["desarrollo-seguro/politica-de-privacidad.html", "desarrollo-seguro/condiciones-de-uso.html"].includes(allPublicPages[index]);
  assert.equal(currentItems.length, isLegalPage ? 0 : 1, `${allPublicPages[index]} marks the current section when applicable`);
  if (allPublicPages[index].includes("/actualidad/")) {
    assert.match(currentItems[0][1], /href="\/desarrollo-seguro\/actualidad\.html"/u, "articles mark Actualidad as current");
  }
}
const appThemeStyles = await readFile("apps/desarrollo-seguro/web/src/app-theme.scss", "utf8");
assert.match(appThemeStyles, /@use "\.\.\/\.\.\/\.\.\/\.\.\/desarrollo-seguro\/styles\/themes";/u, "the app loads the shared theme partial instead of a copy");
assert.match(styles[1], /var\(--ds-accent\)/u, "the app reads the shared theme tokens");
for (const appSassFile of [
  "apps/desarrollo-seguro/web/src/public-scan-portal/public-scan-portal.scss",
  "apps/desarrollo-seguro/web/src/public-audit-v2/report/public-audit-report.scss",
  "apps/desarrollo-seguro/web/src/public-audit-v2/public-audit-v2-page.scss",
  "apps/desarrollo-seguro/web/src/public-audit-v2/public-audit-v2-admission.scss",
  "apps/desarrollo-seguro/web/src/first-entry-notice/first-entry-notice.scss",
  "apps/desarrollo-seguro/web/src/public-navigation/public-navigation.scss",
]) {
  const source = await readFile(appSassFile, "utf8");
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b|rgba?\(|\brgb\(/u, `${appSassFile} has no color literals`);
  assert.doesNotMatch(source, /\[data-theme="dark"\]|prefers-color-scheme/u, `${appSassFile} has no dark-only rules`);
}
const v2PageStyles = await readFile("apps/desarrollo-seguro/web/src/public-audit-v2/public-audit-v2-page.scss", "utf8");
const appNavigationStyles = await readFile("apps/desarrollo-seguro/web/src/public-navigation/public-navigation.scss", "utf8");
assert.match(v2PageStyles, /\.ds-audit-v2-shell\s*\{[\s\S]*?\*,\s*\*::before,\s*\*::after\s*\{\s*box-sizing:\s*border-box;/u, "the v2 shell resets box-sizing so the shared header CTA keeps its 44px control");
assert.match(appNavigationStyles, /\.ds-public-shell-header\s*\{[^}]*line-height:\s*normal;/su, "the shared header fixes its line-height so host views with 1.6 leading keep the 44px CTA");
assert.match(verificationStyles, /\.verification-panel\[data-state="valid"\]/u, "verification result has a distinct visual approval state");
assert.match(styles[2], /\.ds-first-entry-notice__dismiss/u, "the public notice uses shared Sass styles");
assert.match(badgeWidgetStyles, /\.ds-verified-badge__logo/u, "the embedded approval seal styles its logo");
for (const obsoleteCss of [
  "desarrollo-seguro/styles.css",
  "apps/desarrollo-seguro/web/src/public-scan-portal/public-scan-portal.css",
]) {
  await assert.rejects(access(obsoleteCss), { code: "ENOENT" });
}

const reportId = "8d140e17-68d6-489a-b451-7e87408187ae";
const verifierScript = await readFile("desarrollo-seguro/verificar.js", "utf8");
assert.match(verifierScript, /history\.replaceState\(null, "", `\$\{window\.location\.pathname\}\$\{window\.location\.search\}`\)/u, "verification removes the bearer token fragment from browser history");
assert.match(verifierScript, /Sello auténtico y vigente/u, "verification reports a successful authenticity check");
assert.match(verifierScript, /fetchPublicReport\(result\.reportId\)/u, "verification loads the report summary after authenticity succeeds");
assert.match(verifierScript, /reportLink\.hidden = true/u, "verification hides the report link after an authenticity failure");
assert.match(verifierScript, /REPORT_API_PATH = "\/api\/desarrollo-seguro\/v1\/reports"/u, "report details use the same-origin public API");
const portalScript = await readFile(
  "apps/desarrollo-seguro/web/src/public-scan-portal/public-scan-portal.tsx",
  "utf8",
);
assert.match(portalScript, /new URLSearchParams\(window\.location\.search\)\.get\("report"\)/u);
assert.match(portalScript, /new URLSearchParams\(window\.location\.search\)\.get\("url"\)/u, "the public portal accepts a complete URL deep link");
assert.match(portalScript, /else if \(targetUrl\) void loadTargetStatus\(targetUrl\)/u, "deep links use the existing public status read");
assert.match(
  verifierScript,
  /reportLink\.href = `\/app\/\?report=\$\{encodeURIComponent\(result\.reportId\)\}`/u,
  "verified badges open the report using the public portal's query parameter",
);
assert.doesNotMatch(verifierScript, /\/app\/#report=/u);

// Dictamen #15, 6.b a 6.d: lo que dice la ficha cuando no puede confirmar el distintivo.
const unverifiableParagraphs = "En este momento no ha sido posible confirmar la validez del distintivo de DesarrolloSeguro asociado a este sitio web. Esta circunstancia no acredita por sí misma la existencia de incumplimientos ni permite determinar si el distintivo ha sido suspendido o retirado.";
const renderVerifier = async (name, verifyResponse) => {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, { textContent: "", hidden: false, dataset: {}, replaceChildren() {}, append() {} });
    return elements.get(id);
  };
  const originalFetch = globalThis.fetch;
  globalThis.window = {
    location: { hash: `#token=${"A".repeat(43)}&hostname=grumphya.com&reportId=${reportId}`, pathname: "/desarrollo-seguro/verificar.html", search: "" },
    history: { replaceState() {} },
  };
  globalThis.document = { getElementById: element };
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => url.endsWith("/status")
      ? { state: "fresh", lastReport: { certification: { state: "active", certifiedReportId: reportId } } }
      : verifyResponse(),
  });
  try {
    await import(`../desarrollo-seguro/verificar.js?case=${name}`);
    for (let turn = 0; turn < 50 && !element("verification-result").textContent; turn += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    return { title: element("verification-result").textContent, message: element("verification-message").textContent };
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.window;
    delete globalThis.document;
  }
};
for (const [code, title] of [
  ["badge_expired", "Estado del sello no verificable"],
  ["badge_revoked", "Estado del sello no verificable"],
  ["redirect_not_valid", "Estado del sello no verificable"],
  ["hostname_not_authorized", "Estado del sello no verificable"],
  ["report_not_current", "Verificación pendiente"],
  ["network_failure", "Verificación no disponible"],
]) {
  assert.deepEqual(
    await renderVerifier(code, () => ({ verified: false, code })),
    { title, message: unverifiableParagraphs },
    `the verification page applies dictamen 15 to ${code}`,
  );
}
assert.doesNotMatch(verifierScript, /caducad/iu, "a failed token validation is never called an expired seal");

let observedRequests = [];
const currentReportId = "9193860a-3e3b-4ce1-a871-1624ea98301b";
const statusResponse = (hostname, state = "fresh", certificationState = "active", reportId = currentReportId) => ({
  state,
  hostname,
  lastReport: { certification: { state: certificationState, certifiedReportId: reportId } },
});
// La página de verificación admite los mismos dominios que el widget y la API, y ninguno más.
const ownResult = await verifyReportBadge(
  { token: "A".repeat(43), hostname: "desarrolloseguro.org", reportId },
  async (url) => ({
    ok: true,
    json: async () => url.endsWith("/status")
      ? statusResponse("desarrolloseguro.org")
      : { verified: true, hostname: "desarrolloseguro.org", canonicalHostname: "desarrolloseguro.org", reportId: currentReportId },
  }),
);
assert.deepEqual(ownResult, { verified: true, hostname: "desarrolloseguro.org", reportId: currentReportId });
for (const hostname of ["example.com", "www.desarrolloseguro.org", "desarrolloseguro.org.attacker.example"]) {
  const refused = await verifyReportBadge(
    { token: "A".repeat(43), hostname, reportId },
    async () => { throw new Error("fetch_must_not_run"); },
  );
  assert.equal(refused.code, "hostname_not_authorized", `the verification page refuses ${hostname}`);
}

const validResult = await verifyReportBadge(
  { token: "A".repeat(43), hostname: "grumphya.com", reportId: "6bff5c3e-ff99-4f68-bfe9-fb5f5dfb2823" },
  async (url, options) => {
    observedRequests.push({ url, options });
    return {
      ok: true,
      json: async () => url.endsWith("/status")
        ? statusResponse("grumphya.com")
        : { verified: true, hostname: "grumphya.com", canonicalHostname: "grumphya.com", reportId: currentReportId },
    };
  },
);
assert.deepEqual(validResult, { verified: true, hostname: "grumphya.com", reportId: currentReportId });
assert.equal(observedRequests.length, 2);
assert.equal(observedRequests[0].options.method, "GET");
assert.equal(observedRequests[0].options.cache, "no-store");
assert.equal(observedRequests[0].url, "https://desarrolloseguro.org/api/desarrollo-seguro/v1/domains/grumphya.com/status");
assert.equal(observedRequests[1].options.cache, "no-store");
assert.equal(observedRequests[1].options.method, "POST");
assert.equal(observedRequests[1].url, "https://desarrolloseguro.org/api/desarrollo-seguro/v1/badges/verify");
assert.equal(observedRequests[1].options.body, JSON.stringify({ token: "A".repeat(43), hostname: "grumphya.com", reportId: currentReportId }));
assert.doesNotMatch(observedRequests[1].url, /A{43}/u, "verification tokens stay out of URL and access logs");
const failClosed = await verifyReportBadge(
  { token: "A".repeat(43), hostname: "grumphya.com", reportId },
  async () => { throw new Error("offline"); },
);
assert.equal(failClosed.verified, false);
assert.equal(failClosed.code, "network_failure");
const stalledJson = await verifyReportBadge(
  { token: "A".repeat(43), hostname: "grumphya.com" },
  async (_url, { signal }) => ({
    ok: true,
    json: () => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("response_body_timeout")), { once: true });
    }),
  }),
  5,
);
assert.equal(stalledJson.verified, false, "stalled JSON bodies fail closed");
assert.equal(stalledJson.code, "network_failure", "the request timeout remains active while parsing JSON");
let verificationPosted = false;
const inactiveResult = await verifyReportBadge(
  { token: "A".repeat(43), hostname: "grumphya.com" },
  async (url) => {
    if (!url.endsWith("/status")) verificationPosted = true;
    return { ok: true, json: async () => statusResponse("grumphya.com", "fresh", "suspended") };
  },
);
assert.deepEqual(inactiveResult, { verified: false, code: "report_not_current", hostname: "grumphya.com", reportId: "No indicado" });
assert.equal(verificationPosted, false, "inactive certification never reaches the verification POST");
const staleResult = await verifyReportBadge(
  { token: "A".repeat(43), hostname: "grumphya.com" },
  async (url) => ({
    ok: true,
    json: async () => url.endsWith("/status") ? statusResponse("grumphya.com", "stale") : {},
  }),
);
assert.equal(staleResult.code, "report_not_current");
const aliasResult = await verifyReportBadge(
  { token: "A".repeat(43), hostname: "www.grumphya.com", reportId },
  async (_url, options) => {
    return {
      ok: true,
      json: async () => options.method === "GET"
        ? statusResponse("www.grumphya.com", "updating")
        : { verified: true, hostname: "grumphya.com", canonicalHostname: "grumphya.com", reportId: currentReportId },
    };
  },
);
assert.deepEqual(aliasResult, { verified: true, hostname: "grumphya.com", reportId: currentReportId });
const mismatchedReport = await verifyReportBadge(
  { token: "A".repeat(43), hostname: "grumphya.com", reportId },
  async (url) => ({
    ok: true,
    json: async () => url.endsWith("/status")
      ? statusResponse("grumphya.com")
      : { verified: true, hostname: "grumphya.com", reportId: "different" },
  }),
);
assert.equal(mismatchedReport.verified, false);
assert.equal(mismatchedReport.code, "report_not_current");
const widgetScript = await readFile("desarrollo-seguro/badge-widget.js", "utf8");
assert.doesNotMatch(widgetScript, /innerHTML/u);
assert.match(widgetScript, /mode: "cors"/u);
assert.match(widgetScript, /method: "POST"/u);
assert.match(widgetScript, /certifiedReportId/u, "the widget resolves the current certified report instead of trusting a baked-in ID");
assert.doesNotMatch(widgetScript, /dataset\.reportId/u, "a stale report ID from the embedding page is ignored");
assert.match(widgetScript, /method: "GET"/u);
assert.match(widgetScript, /cache: "no-store"/u);
assert.match(widgetScript, /async function fetchJsonWithTimeout[\s\S]*?await response\.json\(\)[\s\S]*?clearTimeout\(timeout\)/u, "widget request timeout covers response-body parsing");
assert.match(widgetScript, /widget\.hidden = false/u, "badge link is exposed only after server verification");
assert.match(widgetScript, /widget\.dataset\.diagnostic = result\.code[\s\S]*?widget\.hidden = true/u, "failed verification keeps the dynamic seal hidden while retaining a safe diagnostic");
assert.match(widgetScript, /createBrandLogo\(/u, "the verified badge displays the approved brand logo");
assert.match(widgetScript, /new CSSStyleSheet\(\)[\s\S]*?replaceSync\(BADGE_WIDGET_STYLES\)/u, "the widget applies its build-time Sass styles as a constructable stylesheet under the host CSP");
assert.doesNotMatch(widgetScript, /createElement\("style"\)/u, "the widget never inserts a style element that needs 'unsafe-inline'");
assert.match(badgeWidgetStyles, /width:\s*min\(270px,\s*100%\)/u, "the compact badge stays within a narrow footer column");
assert.match(widgetScript, /Beta activa/u, "the badge summarizes current beta approval");
assert.match(widgetScript, /"desarrolloseguro\.org"/u, "the widget authorizes the Desarrollo Seguro identity");

async function executeBadgeWidget(state, certificationState, verificationResult, settings = {}) {
  class TestElement {
    constructor(tagName = "a") {
      this.tagName = tagName;
      this.children = [];
      this.attributes = new Map();
      this.className = "";
      this.dataset = {};
      this.classList = { add: (className) => { this.className = `${this.className} ${className}`.trim(); } };
    }

    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this.attributes.set(name, value); }
    addEventListener() {}
  }
  class TestAnchor extends TestElement {
    constructor() {
      super("a");
      this.dataset = {
        token: "A".repeat(43),
        hostname: settings.hostname ?? "grumphya.com",
        reportId: "6bff5c3e-ff99-4f68-bfe9-fb5f5dfb2823",
      };
      this.hidden = false;
      this.href = "";
      this.textContent = "";
    }
  }
  const anchor = new TestAnchor();
  const requests = [];
  const executableScript = widgetScript.replace(
    "const BADGE_REQUEST_TIMEOUT_MS = 10_000;",
    `const BADGE_REQUEST_TIMEOUT_MS = ${settings.timeoutMs ?? 10_000};`,
  );
  const context = {
    document: { querySelectorAll: () => [anchor], createElement: (tagName) => new TestElement(tagName) },
    window: { location: { hostname: settings.browserHostname ?? settings.hostname ?? "grumphya.com" } },
    HTMLAnchorElement: TestAnchor,
    URLSearchParams,
    URL: { createObjectURL: () => "blob:development-seguro-logo", revokeObjectURL() {} },
    Blob,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async (url, options) => {
      requests.push({ url, options });
      if (settings.stallJson === true) {
        return {
          ok: true,
          json: async () => new Promise((_resolve, reject) => {
            options.signal.addEventListener("abort", () => reject(new Error("response_body_timeout")), { once: true });
          }),
        };
      }
      return {
        ok: true,
        json: async () => options.method === "GET"
          ? statusResponse(settings.hostname ?? "grumphya.com", state, certificationState)
          : verificationResult,
      };
    },
  };
  runInNewContext(executableScript, context);
  await new Promise((resolve) => setTimeout(resolve, settings.stallJson ? settings.timeoutMs + 5 : 0));
  return { anchor, requests };
}

const renderedBadge = await executeBadgeWidget("fresh", "active", {
  verified: true,
  hostname: "grumphya.com",
  canonicalHostname: "grumphya.com",
  reportId: currentReportId,
});
const renderedSelfBadge = await executeBadgeWidget("fresh", "active", {
  verified: true,
  hostname: "desarrolloseguro.org",
  canonicalHostname: "desarrolloseguro.org",
  reportId: currentReportId,
}, { hostname: "desarrolloseguro.org" });
assert.equal(renderedSelfBadge.anchor.hidden, false, "the widget can reveal the self-domain badge after server verification");
assert.equal(renderedSelfBadge.anchor.children[0].src, "/desarrollo-seguro/assets/desarrollo-seguro-logo-v1.svg", "the same-origin badge logo stays within img-src self");
assert.equal(renderedBadge.anchor.hidden, false, "the live widget appears for the current active report");
assert.equal(renderedBadge.anchor.dataset.state, "valid");
const stalledBadge = await executeBadgeWidget("fresh", "active", {}, { timeoutMs: 5, stallJson: true });
assert.equal(stalledBadge.anchor.hidden, true, "a stalled status response eventually leaves the widget safely hidden");
assert.equal(stalledBadge.anchor.dataset.diagnostic, "network_failure");
assert.match(renderedBadge.anchor.href, new RegExp(`reportId=${currentReportId}`, "u"));
assert.match(renderedBadge.anchor.className, /ds-verified-badge/u);
assert.equal(renderedBadge.anchor.children[0].tagName, "img");
assert.equal(renderedBadge.anchor.children[0].src, "blob:development-seguro-logo");
assert.match(renderedBadge.anchor.children[1].children[0].textContent, /Sello aprobado/u);
assert.equal(JSON.parse(renderedBadge.requests[1].options.body).reportId, currentReportId, "the old embedded ID is replaced with the current one");
const hiddenBadge = await executeBadgeWidget("stale", "active", { verified: false, code: "report_not_current" });
assert.equal(hiddenBadge.requests.length, 1, "a stale report is rejected before verification");
assert.equal(hiddenBadge.anchor.hidden, true, "an invalid or stale seal remains visually absent");
assert.equal(hiddenBadge.anchor.textContent, "", "failed verification does not replace the badge with an error notice");

const buildDirectory = await mkdtemp(join(tmpdir(), "development-security-site-build-"));
try {
  const build = spawnSync(
    process.execPath,
    [
      "apps/desarrollo-seguro/web/scripts/build-public-site-assets.mjs",
      "--output-dir",
      buildDirectory,
    ],
    { encoding: "utf8" },
  );
  assert.equal(build.status, 0, build.stderr || build.stdout);
  const generatedHome = await readFile(join(buildDirectory, "desarrollo-seguro/index.html"), "utf8");
  const stylesheetPath = generatedHome.match(/href="(\/app\/assets\/site-[a-f0-9]{16}\.css)"/u)?.[1];
  assert.ok(stylesheetPath, "generated pages reference a fingerprinted stylesheet");
  const stylesheet = await readFile(join(buildDirectory, stylesheetPath.replace(/^\/app\//u, "")), "utf8");
  assert.match(stylesheet, /\.ds-first-entry-notice__dismiss/u, "the generated stylesheet contains the first-entry dialog styles");
  const stylesheetHash = createHash("sha256").update(stylesheet).digest("hex").slice(0, 16);
  assert.equal(stylesheetPath, `/app/assets/site-${stylesheetHash}.css`);
  assert.equal(await readFile(join(buildDirectory, "site.css"), "utf8"), stylesheet);
  for (const page of pages.slice(1)) {
    const generatedPage = await readFile(join(buildDirectory, page), "utf8");
    assert.match(generatedPage, new RegExp(`href="/app/assets/site-${stylesheetHash}\\.css"`, "u"));
  }
  for (const page of allPublicPages) {
    const generatedPage = await readFile(join(buildDirectory, page), "utf8");
    assert.match(generatedPage, /<link rel="icon" type="image\/svg\+xml" href="\/desarrollo-seguro\/assets\/favicon\.svg" \/>/u);
  }
  await assert.rejects(access(join(buildDirectory, "desarrollo-seguro/informe-grumphya-prototipo.html")), { code: "ENOENT" });
  const builtAssets = await readFile(join(buildDirectory, "desarrollo-seguro/assets/grumphya-mascot-isotype.svg"), "utf8");
  assert.match(builtAssets, /<svg\b/u, "the Grumphya brand mark is bundled locally");
  await assert.rejects(access(join(buildDirectory, "desarrollo-seguro/assets/fonts/Fredoka-Variable-latin.woff2")), { code: "ENOENT" });
  const assetFiles = await readdir(join(buildDirectory, "assets"));
  for (const asset of ["area-analysis.jpg", "area-analysis.webp", "area-method.jpg", "area-method.webp"]) {
    await access(join(buildDirectory, "desarrollo-seguro/assets/home", asset));
  }
  for (const retired of ["area-initiative", "area-community", "community-band"]) {
    await assert.rejects(access(join(buildDirectory, "desarrollo-seguro/assets/home", `${retired}.jpg`)), { code: "ENOENT" });
    await assert.rejects(access(join(buildDirectory, "desarrollo-seguro/assets/home", `${retired}.webp`)), { code: "ENOENT" });
  }
  for (const asset of [
    "patrones-brechas-2026.jpg",
    "patrones-brechas-2026.webp",
    "patrones-brechas-2026.svg",
    "brechas-2026.jpg",
    "brechas-2026.webp",
    "aviso-brecha.jpg",
    "aviso-brecha.webp",
    "servicios-externos.jpg",
    "servicios-externos.webp",
    "vias-legales-brecha.jpg",
    "vias-legales-brecha.webp",
    "cookies-rastreo.jpg",
    "cookies-rastreo.webp",
    "consentimiento-cookies.jpg",
    "consentimiento-cookies.webp",
  ]) {
    await access(join(buildDirectory, "desarrollo-seguro/assets/actualidad", asset));
  }
  assert.match(stylesheet, /\.content-hero__media img/u, "generated Sass keeps the content-view hero photograph used by the audience pages");
  assert.match(stylesheet, /\.content-card::before\{[^}]*radial-gradient/u, "generated Sass gives the content cards the pointer glow");
  assert.doesNotMatch(stylesheet, /home-hero__media|\.home-hero__line/u, "generated Sass no longer carries the retired audience hero");
  assert.match(stylesheet, /\.home-scan-form__input/u, "generated Sass includes the reusable scan form");
  assert.match(stylesheet, /\.home-scanner__ring-value\s*\{[^}]*stroke-dashoffset/su, "generated Sass animates the score ring with stroke-dashoffset");
  assert.match(stylesheet, /\.news-card__image/u, "generated Sass includes newspaper-style article images");
  assert.match(stylesheet, /@keyframes home-ticker-move/u, "generated Sass includes the findings ticker motion");
  assert.match(stylesheet, /\.home-lens--legal\{[^}]*grid-column:span 4/u, "generated Sass places the legal lens as the wide cell");
  assert.doesNotMatch(assetFiles.join("\n"), /prototype-report/u, "the retired prototype stylesheet is absent from the public build");
  const generatedVerifier = await readFile(join(buildDirectory, "desarrollo-seguro/verificar.html"), "utf8");
  const verifierTag = generatedVerifier.match(/<script\b[^>]*src="\/desarrollo-seguro\/verificar\.js"[^>]*>/u)?.[0];
  assert.ok(verifierTag?.includes('integrity="sha256-'), "the verification page pins its script with SRI");
  const verifierSource = await readFile(join(buildDirectory, "desarrollo-seguro/verificar.js"));
  const verifierHash = createHash("sha256").update(verifierSource).digest("base64");
  assert.ok(verifierTag.includes(`integrity="sha256-${verifierHash}"`), "the SRI digest matches the published script bytes");
  assert.match(verifierSource.toString("utf8"), /async function verifyReportBadge/u, "the verifier bundles its reviewed helper module");
  assert.doesNotMatch(verifierSource.toString("utf8"), /^import\s/mu, "the CSP-protected verification entry has no unpinned module imports");
  const generatedCsp = await readFile(join(buildDirectory, "nginx-security-headers.conf"), "utf8");
  assert.ok(generatedCsp.includes(`'sha256-${verifierHash}'`) && generatedCsp.includes("'strict-dynamic'"));
  assert.doesNotMatch(generatedCsp, /script-src[^;]*'self'/u, "the generated script policy does not authorize by host");
  await access(join(buildDirectory, "desarrollo-seguro/badge-widget.js"));
  await access(join(buildDirectory, "desarrollo-seguro/first-entry-notice.js"));
  await access(join(buildDirectory, "desarrollo-seguro/home-placeholder-rotator.js"));
  await access(join(buildDirectory, "desarrollo-seguro/pointer-glow.js"));
  await access(join(buildDirectory, "desarrollo-seguro/scroll-reveal.js"));
  await access(join(buildDirectory, "desarrollo-seguro/politica-de-privacidad.html"));
  await access(join(buildDirectory, "desarrollo-seguro/condiciones-de-uso.html"));
  await access(join(buildDirectory, "desarrollo-seguro/verificar.js"));
  await access(join(buildDirectory, "desarrollo-seguro/assets/desarrollo-seguro-logo-v1.svg"));
  await access(join(buildDirectory, "desarrollo-seguro/assets/desarrollo-seguro-isotype-v1.svg"));
  const builtFavicon = await readFile(join(buildDirectory, "desarrollo-seguro/assets/favicon.svg"), "utf8");
  assert.match(builtFavicon, /<svg\b[^>]*width="64" height="64"/u, "the favicon is bundled as a compact square SVG");
  const builtIcon = await readFile(join(buildDirectory, "desarrollo-seguro/assets/favicon.ico"));
  assert.deepEqual([...builtIcon.subarray(0, 4)], [0, 0, 1, 0], "/favicon.ico is served from a real ICO file");
  await access(join(buildDirectory, "desarrollo-seguro/navigation.js"));
  await access(join(buildDirectory, "desarrollo-seguro/meadow.js"));
  const builtWidget = await readFile(join(buildDirectory, "desarrollo-seguro/badge-widget.js"), "utf8");
  assert.doesNotMatch(builtWidget, /const BADGE_WIDGET_(?:STYLES|LOGO_SVG) = "__DS_BADGE_WIDGET_/u, "the build injects Sass and the approved logo into the standalone widget");
  assert.match(builtWidget, /\.ds-verified-badge__logo/u, "the public widget ships with its compiled SCSS");
  assert.match(builtWidget, /<svg xmlns=/u, "the public widget contains the approved SVG needed by restrictive img-src policies");
} finally {
  await rm(buildDirectory, { recursive: true, force: true });
}

process.stdout.write("Public site page and asset-version policy passed.\n");
