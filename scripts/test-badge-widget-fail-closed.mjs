// W-1: si el marcador de estilos no se sustituyó (artefacto sin compilar), el widget del sello debe fallar
// cerrado: no se muestra ni se verifica. Con estilos compilados, el widget sí instala su hoja y continúa.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const widgetSource = await readFile(join(repositoryRoot, "desarrollo-seguro/badge-widget.js"), "utf8");
const PLACEHOLDER = 'const BADGE_WIDGET_STYLES = "__DS_BADGE_WIDGET_STYLES__";';

function runWidget(source) {
  const widget = { dataset: {}, hidden: false, replaceChildren() {} };
  const document = {
    adoptedStyleSheets: [],
    querySelectorAll: () => [widget],
  };
  class CSSStyleSheet {
    replaceSync(css) {
      this.css = css;
    }
  }
  const context = {
    document,
    CSSStyleSheet,
    window: { location: { hostname: "example.invalid" } },
    URL,
    URLSearchParams,
    Blob,
    AbortController,
    setTimeout: () => 0,
    clearTimeout() {},
    console,
    // Sin red: el widget no debe llegar a verificar nada en estas pruebas.
    fetch: async () => ({ ok: false, json: async () => null }),
    HTMLAnchorElement: class HTMLAnchorElement {},
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return { widget, document };
}

assert.ok(widgetSource.includes(PLACEHOLDER), "el fuente debe conservar el marcador sin compilar");

// Caso 1: marcador sin sustituir -> fallo cerrado.
{
  const { widget, document } = runWidget(widgetSource);
  assert.equal(widget.dataset.state, "invalid", "sin estilos el sello debe marcarse como inválido");
  assert.equal(widget.dataset.diagnostic, "styles_unsupported");
  assert.equal(widget.hidden, true, "sin estilos el sello debe permanecer oculto");
  assert.equal(document.adoptedStyleSheets.length, 0, "no debe instalarse ninguna hoja");
}

// Caso 2: estilos compilados -> la hoja se instala y el widget no se marca como sin estilos.
{
  const compiled = widgetSource.replace(PLACEHOLDER, 'const BADGE_WIDGET_STYLES = ".ds-verified-badge{display:block}";');
  const { widget, document } = runWidget(compiled);
  assert.equal(document.adoptedStyleSheets.length, 1, "con estilos compilados se adopta una hoja construible");
  assert.notEqual(widget.dataset.diagnostic, "styles_unsupported");
}

process.stdout.write("Development Seguro badge widget fails closed without compiled styles.\n");
