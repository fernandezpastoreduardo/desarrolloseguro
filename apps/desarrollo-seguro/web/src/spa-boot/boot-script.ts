// Guion clásico de arranque de la aplicación. Sustituye en el index.html compilado a la etiqueta
// <script type="module"> del paquete de entrada, por dos razones:
//
// 1. La CSP generada usa hashes y 'strict-dynamic'. Los módulos que cuelgan de un <script type="module">
//    escrito en el HTML se consideran insertados por el analizador y la CSP bloquea sus import()
//    (Chromium 158 lo comprueba), de modo que ningún paquete diferido cargaría en producción. Los que
//    cuelgan de un módulo creado por un guion de confianza (este, con hash e integridad) sí se admiten.
// 2. Conoce la ruta antes de que el paquete de entrada se descargue y se ejecute, así que puede pedir
//    el paquete diferido que esa ruta necesita (el portal de /app/ o el informe de /app/v2/?audit-report=)
//    en paralelo con el de entrada, en vez de descubrirlo después y descargarlo en serie. En la vista de un
//    informe también adelanta la petición de sus datos (early-report-request.ts).

import { EARLY_REPORT_PROPERTY, REPORT_API_PATH } from "./early-report-request.js";

export type BootModule = {
  /** Ruta del módulo, ya con la base de la aplicación. */
  script: string;
  /** Resumen SRI (sha256-…) del módulo. */
  integrity: string;
};

export type BootChunk = BootModule & {
  /** Hojas de estilo que el paquete trae consigo. */
  styles: readonly string[];
};

export type BootConfig = {
  entry: BootModule;
  portal: BootChunk;
  report: BootChunk;
};

const V2_ROUTE = "/app/v2";
const REPORT_PARAMETER = "audit-report";
const REPORT_ID = "^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$";

export function buildBootScript(config: BootConfig): string {
  return [
    "(function () {",
    `  var config = ${JSON.stringify(config)};`,
    "  function addModule(module) {",
    "    var script = document.createElement(\"script\");",
    "    script.type = \"module\";",
    "    script.crossOrigin = \"anonymous\";",
    "    script.integrity = module.integrity;",
    "    script.src = module.script;",
    "    document.head.appendChild(script);",
    "  }",
    "  function addChunk(chunk) {",
    "    chunk.styles.forEach(function (href) {",
    "      var link = document.createElement(\"link\");",
    "      link.rel = \"stylesheet\";",
    "      link.href = href;",
    "      document.head.appendChild(link);",
    "    });",
    "    addModule(chunk);",
    "  }",
    "  function requestReport(reportId) {",
    `    if (!new RegExp(${JSON.stringify(REPORT_ID)}, "i").test(reportId)) return;`,
    `    var path = ${JSON.stringify(REPORT_API_PATH)} + reportId.toLowerCase();`,
    "    var response = window.fetch(path, {",
    "      method: \"GET\", headers: { Accept: \"application/json\" }, credentials: \"omit\", cache: \"no-store\"",
    "    });",
    "    response.catch(function () {});",
    `    window[${JSON.stringify(EARLY_REPORT_PROPERTY)}] = { path: path, response: response };`,
    "  }",
    "  var path = window.location.pathname.toLowerCase();",
    `  var isV2 = path === ${JSON.stringify(V2_ROUTE)} || path.indexOf(${JSON.stringify(`${V2_ROUTE}/`)}) === 0;`,
    "  addModule(config.entry);",
    "  if (!isV2) addChunk(config.portal);",
    "  else {",
    `    var reportId = new URLSearchParams(window.location.search).get(${JSON.stringify(REPORT_PARAMETER)});`,
    "    if (reportId !== null) {",
    "      requestReport(reportId);",
    "      addChunk(config.report);",
    "    }",
    "  }",
    "})();",
    "",
  ].join("\n");
}
