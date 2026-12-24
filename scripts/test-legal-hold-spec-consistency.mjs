import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const SPEC_PATH = "agentic-guidelines/desarrollo-seguro/legal-hold-evidence-v1.md";
const DICTAMEN_PATH = "agentic-guidelines/desarrollo-seguro/legal-dictamen-lh1.md";

const [spec, dictamen] = await Promise.all([
  readFile(SPEC_PATH, "utf8"),
  readFile(DICTAMEN_PATH, "utf8").catch(() => ""),
]);

// Dictamen LH1 recogido íntegro: puntos aplicados y textos literales que la spec debe conservar.
for (const punto of ["6.b", "6.c", "8.a", "8.b", "8.c"]) {
  assert.ok(dictamen.includes(`  ${punto} `), `el dictamen LH1 debe contener el punto ${punto}`);
}
assert.ok(
  dictamen.includes("Informe retirado de publicación por finalización del plazo de exposición pública."),
  "falta el texto de archivo interno del punto 6.b",
);
assert.ok(
  dictamen.includes("Solo existe un deber legal documentado cuando se identifica una norma aplicable"),
  "falta la definición estricta de deber legal del punto 8.c",
);

// La spec referencia el dictamen y lo aplica.
assert.ok(spec.includes("legal-dictamen-lh1.md"), "la spec debe enlazar el dictamen LH1");
assert.ok(
  spec.includes("conservación preventiva interna"),
  "la spec debe usar el término «conservación preventiva interna» del punto 8.c",
);
assert.ok(spec.includes("art. 6.1.f RGPD"), "la spec debe recoger la base de interés legítimo del punto 8.a");
assert.ok(
  spec.includes("Informe retirado de publicación por finalización del plazo de exposición pública."),
  "la spec debe recoger el texto de archivo del punto 6.b",
);

// Las preguntas 6, 8 quedan cerradas por el dictamen LH1; no pueden seguir marcadas como abiertas en sus subpuntos.
const cerradas = spec.split("Cerrada por el dictamen LH1").length - 1;
assert.ok(cerradas >= 2, `las preguntas 6 y 8 deben marcarse como cerradas por el dictamen LH1 (encontradas: ${cerradas})`);
assert.ok(spec.includes("Pendiente 6.a"), "la pregunta 6.a debe seguir pendiente: el dictamen LH1 no la resuelve");
for (const abierta of [
  "(b) qué ocurre con el informe o su resumen",
  "(c) si las clases candidato/acreditado",
  "(a) base jurídica del access log",
  "(b) si un hold de logs puede cubrir",
  "(c) qué constituye «deber legal documentado»",
]) {
  assert.ok(!spec.includes(abierta), `no debe quedar abierta la subpregunta: ${abierta}`);
}
