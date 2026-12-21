// Guion clásico de arranque de la aplicación. Sustituye en el index.html compilado a la etiqueta
// <script type="module"> del paquete de entrada, por dos razones:
//
// 1. La CSP generada usa hashes y 'strict-dynamic'. Los módulos que cuelgan de un <script type="module">
//    escrito en el HTML se consideran insertados por el analizador y la CSP bloquea sus import()
//    (Chromium 158 lo comprueba), de modo que ningún paquete diferido cargaría en producción. Los que
//    cuelgan de un módulo creado por un guion de confianza (este, con hash e integridad) sí se admiten.
// 2. Conoce la ruta antes de que el paquete de entrada se descargue y se ejecute, así que puede pedir
//    el paquete diferido que esa ruta necesita (el portal de /app/ o el informe de /app/v2/?audit-report=)
//    en paralelo con el de entrada, en vez de descubrirlo después y descargarlo en serie.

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
    "  var path = window.location.pathname.toLowerCase();",
    `  var isV2 = path === ${JSON.stringify(V2_ROUTE)} || path.indexOf(${JSON.stringify(`${V2_ROUTE}/`)}) === 0;`,
    "  addModule(config.entry);",
    "  if (!isV2) addChunk(config.portal);",
    `  else if (new URLSearchParams(window.location.search).has(${JSON.stringify(REPORT_PARAMETER)})) addChunk(config.report);`,
    "})();",
    "",
  ].join("\n");
}
