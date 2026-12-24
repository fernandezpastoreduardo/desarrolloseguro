// Política de logs sobre la configuración de E2 (sustituye la comprobación heredada de nodo/U1, que exigía su anclaje
// 10m×3 y su error_log a stderr en crit). Garantías: access_log off; error_log solo a la tubería filtrada (nunca a
// stdout/stderr); rotación json-file en todos los servicios; texto aprobado (A2) y frase literal de A3 sobre IP.
// Ejecutar desde la raíz del repositorio.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const COMPOSE_PATH = "compose.production.yaml";
const NGINX_PATH = "docker/nginx-development-security.conf";
const POLICY_HTML = "desarrollo-seguro/politica-de-privacidad.html";
const POLICY_DOC = "doc/development-security-privacy-policy.md";

// Frase literal aprobada (dictamen 35, punto 2): la IP se menciona de forma condicionada. Se mantiene porque Caddy registra IP.
const A3_IP_SENTENCE =
  "Determinados registros técnicos o de error pueden incluir temporalmente la dirección IP asociada a la petición, cuando resulte necesaria para diagnosticar fallos, proteger la infraestructura o investigar abusos. Estos datos se conservan con acceso restringido y durante el plazo indicado en esta política.";
// Frase anterior (dictamen 34, A3): sustituida por el dictamen 35. No debe aparecer.
const A3_OLD_SENTENCE =
  "Los registros de error pueden incluir temporalmente la dirección IP asociada a la petición, con acceso restringido y finalidad de diagnóstico y seguridad.";
// Texto aprobado (dictamen 34, A2): plazo de 30 días para registros rotados, ficheros activos y del sistema.
const A2_RETENTION_SENTENCE =
  "Los registros rotados, los ficheros activos y los registros del sistema se eliminan o anonimizan dentro de los 30 días";

const [compose, nginx, html, doc] = await Promise.all([
  readFile(COMPOSE_PATH, "utf8"),
  readFile(NGINX_PATH, "utf8"),
  readFile(POLICY_HTML, "utf8"),
  readFile(POLICY_DOC, "utf8"),
]);

// Anclaje de rotación de E2 (única fuente de logging json-file del compose).
const anchorMatch = compose.match(/^x-ds-json-logging: &ds-json-logging\n((?:  .*\n)+)/mu);
assert.ok(anchorMatch, "compose must define the x-ds-json-logging anchor");
const anchorBody = anchorMatch[1];
assert.match(anchorBody, /^  driver: json-file$/mu, "logging driver must be json-file");
assert.match(anchorBody, /^    max-size: "50m"$/mu, "every json-file log must set max-size");
assert.match(anchorBody, /^    max-file: "5"$/mu, "every json-file log must set max-file");
assert.doesNotMatch(compose, /x-json-file-logging/u, "the nodo/U1 anchor must not be merged alongside E2's");

const servicesStart = compose.indexOf("\nservices:\n");
const servicesEnd = compose.indexOf("\nnetworks:\n");
assert.ok(servicesStart >= 0 && servicesEnd > servicesStart, "compose must have services and networks sections");
const servicesSection = compose.slice(servicesStart, servicesEnd);

// Cada servicio empieza por una línea «  nombre:» dentro de la sección services.
const serviceBlocks = servicesSection
  .split(/^(?=  [a-z][a-z0-9-]*:\n)/mu)
  .filter((block) => /^  [a-z][a-z0-9-]*:\n/u.test(block));
assert.ok(serviceBlocks.length >= 10, `expected at least 10 services, found ${serviceBlocks.length}`);

for (const block of serviceBlocks) {
  const name = block.match(/^  ([a-z][a-z0-9-]*):\n/u)[1];
  assert.match(block, /^    logging: \*ds-json-logging$/mu, `service ${name} must use the json-file logging anchor`);
  assert.doesNotMatch(block, /^    logging:(?! \*ds-json-logging$)/mu, `service ${name} must not override logging`);
}

// nginx: sin access log; errores solo a la tubería filtrada (el filtro anonimiza las IP antes de disco).
assert.match(nginx, /^    access_log off;$/mu, "nginx must not write access logs");
assert.doesNotMatch(nginx, /access_log\s+\/dev\/std(out|err)/u, "nginx access log must not reach stdout/stderr");
assert.match(
  nginx,
  /^    error_log \/var\/log\/nginx-ds\/error\.pipe warn;$/mu,
  "nginx error log must go to the filtered pipe (E2), not to stdout/stderr",
);
assert.doesNotMatch(nginx, /error_log\s+\/dev\/std(out|err)/u, "nginx error log must not reach stdout/stderr");

// Política: frase literal del dictamen 35 (punto 2) sobre IP, en la publicada y en la doc.
for (const [label, text] of [["html", html], ["doc", doc]]) {
  assert.ok(text.includes(A3_IP_SENTENCE), `${label}: falta la frase literal del dictamen 35 sobre IP`);
  assert.ok(!text.includes(A3_OLD_SENTENCE), `${label}: aún está la frase anterior de A3 (sustituida por el dictamen 35)`);
}
// Dictamen 35, punto 5: el texto con «30 días» NO se publica mientras el host no esté corregido (orden: host primero).
// Se conserva en la doc como pendiente, con su puerta (scripts/log-dump/policy-host-gate.sh).
assert.ok(!html.includes(A2_RETENTION_SENTENCE), "html: el texto con «30 días» no se publica antes de corregir el host");
assert.ok(doc.includes(A2_RETENTION_SENTENCE), "doc: el texto con «30 días» debe constar como pendiente de publicación");
assert.match(doc, /pendiente de publicación/u, "doc: el texto con «30 días» debe estar marcado como pendiente");

process.stdout.write(
  `Development Seguro log policy passed for ${serviceBlocks.length} Compose services, nginx and policy text.\n`,
);
