// Integración: nginx real (imagen nginx:1.30-alpine) con la configuración de producción (docker/nginx-development-security.conf)
// y el filtro real (docker/nginx-error-filter.sh + scripts/log-dump/anonymize-stream.mjs), en contenedores efímeros
// propios: nombres nodo-e2-*-<TAG>, etiqueta com.desarrolloseguro.ephemeral=E2, borrado solo por nombre.
// Ejecución (requiere Docker local; no forma parte de «pnpm test»):  node --test scripts/nginx-error-pipe.integration.mjs
// Único cambio respecto a producción: se quitan la línea include del CSP y el bloque de proxy al API (no hay upstream).
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TAG = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const NGINX_IMAGE = "nginx:1.30-alpine";
const NODE_IMAGE = "node:26.13.1-alpine3.24";
const NET = `nodo-e2-net-${TAG}`;
const FILTER = `nodo-e2-filter-${TAG}`;
const WEB = `nodo-e2-nginx-${TAG}`;
const CLIENT = `nodo-e2-client-${TAG}`;
const LABEL = "com.desarrolloseguro.ephemeral=E2";
// Línea de error de petición (con cliente). Para /app/<x> nginx escribe «rewrite or internal redirection cycle».
const ERROR_LINE = /\[error\] .*client: /u;

let dir;
let confDir;
let clientIp;

async function docker(...args) {
  const { stdout, stderr } = await execFileAsync("docker", args, { maxBuffer: 16 * 1024 * 1024 });
  return `${stdout}${stderr}`;
}

async function httpStatus(from, path) {
  // busybox wget: 404 → código de salida distinto de 0 con «HTTP/1.1 404» en stderr.
  try {
    await execFileAsync("docker", ["exec", from, "wget", "-S", "-O", "/dev/null", `http://${WEB}:8080${path}`]);
    return 200;
  } catch (err) {
    const m = /HTTP\/1\.1 (\d{3})/u.exec(err.stderr ?? "");
    if (!m) throw new Error(`sin respuesta HTTP de ${WEB}${path}: ${String(err.stderr).slice(0, 200)}`);
    return Number(m[1]);
  }
}

// Cada petición a /app/<x> cae en el último recurso de try_files (/app/index.html ausente) y nginx registra un error
// de petición a nivel error (el 404 de try_files no se registra: solo a nivel debug). Responde 500.
async function failedRequests(n, tag) {
  for (let i = 0; i < n; i++) {
    const status = await httpStatus(CLIENT, `/app/no-existe-${tag}-${i}`);
    assert.equal(status, 500);
  }
}

function errorLines() {
  return readFileSync(join(dir, "error.log"), "utf8").split("\n").filter((l) => ERROR_LINE.test(l));
}

async function waitFor(check, what, timeoutMs = 20000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    if (await check()) return;
    if (Date.now() > until) throw new Error(`tiempo agotado esperando: ${what}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

async function countErrorLines(expected) {
  await waitFor(() => errorLines().length >= expected, `${expected} líneas de error`);
  return errorLines().length;
}

// El filtro es el PID 1 del contenedor (el entrypoint hace exec de node): «node» en /proc/1/cmdline y el FIFO existe.
async function pipeHasReader() {
  try {
    await execFileAsync("docker", ["exec", FILTER, "sh", "-c", "test -p /var/log/nginx-ds/error.pipe && tr '\\0' ' ' < /proc/1/cmdline | grep -q node"]);
    return true;
  } catch {
    return false;
  }
}

async function webReady() {
  try {
    return (await httpStatus(CLIENT, "/desarrollo-seguro/listo.html")) === 404;
  } catch {
    return false;
  }
}

before(async () => {
  await docker("image", "inspect", NGINX_IMAGE, NODE_IMAGE); // sin pull: solo imágenes locales
  dir = mkdtempSync(join(tmpdir(), "nodo-e2-logs-"));
  confDir = mkdtempSync(join(tmpdir(), "nodo-e2-conf-"));

  const production = readFileSync(join(ROOT, "docker", "nginx-development-security.conf"), "utf8");
  const testConf = production
    .replace(/^ {4}include \/etc\/nginx\/snippets\/development-security-csp\.conf;\n/mu, "")
    .replace(/^ {4}location \^~ \/api\/desarrollo-seguro\/v1\/ \{\n[\s\S]*?^ {4}\}\n/mu, "");
  assert.match(testConf, /^ {4}error_log \/var\/log\/nginx-ds\/error\.pipe warn;$/mu, "error_log debe ir al FIFO del filtro");
  assert.doesNotMatch(testConf, /development-security-api/u, "la prueba no debe llevar proxy al API");
  const confPath = join(confDir, "default.conf");
  writeFileSync(confPath, testConf);

  await docker("network", "create", "--label", LABEL, NET);
  await docker(
    "run", "-d", "--name", FILTER, "--label", LABEL, "--network", "none", "--user", "0:0",
    "--restart", "unless-stopped",
    "-v", `${dir}:/var/log/nginx-ds`,
    "-v", `${join(ROOT, "scripts", "log-dump")}:/opt/ds/log-dump:ro`,
    "-v", `${join(ROOT, "docker", "nginx-error-filter.sh")}:/opt/ds/entrypoint.sh:ro`,
    NODE_IMAGE, "sh", "/opt/ds/entrypoint.sh",
  );
  await waitFor(pipeHasReader, "FIFO del filtro con lector");

  await docker(
    "run", "-d", "--name", WEB, "--label", LABEL, "--network", NET,
    "-v", `${dir}:/var/log/nginx-ds`,
    "-v", `${confPath}:/etc/nginx/conf.d/default.conf:ro`,
    NGINX_IMAGE,
  );
  await docker("run", "-d", "--name", CLIENT, "--label", LABEL, "--network", NET, "--entrypoint", "sleep", NGINX_IMAGE, "900");
  clientIp = (await docker("inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", CLIENT)).trim();
  assert.match(clientIp, /^\d+\.\d+\.\d+\.\d+$/u);
  await waitFor(webReady, "nginx sirve peticiones");
});

after(async () => {
  for (const name of [CLIENT, WEB, FILTER]) await execFileAsync("docker", ["rm", "-f", name]).catch(() => {});
  await execFileAsync("docker", ["network", "rm", NET]).catch(() => {});
  for (const d of [dir, confDir]) if (d) rmSync(d, { recursive: true, force: true });
});

test("sin pérdidas: cada petición fallida deja exactamente una línea en error.log", async () => {
  await failedRequests(5, "a");
  assert.equal(await countErrorLines(5), 5);
});

test("ninguna IP completa en el fichero: toda IP de cliente acaba en .0", () => {
  const text = readFileSync(join(dir, "error.log"), "utf8");
  assert.ok(!text.includes(clientIp), `IP completa ${clientIp} en error.log`);
  for (const m of text.matchAll(/client: (\d+\.\d+\.\d+\.\d+)/gu)) assert.match(m[1], /\.0$/u);
});

test("ninguna IP completa en el json-file de Docker (nginx ni filtro)", async () => {
  for (const name of [WEB, FILTER]) {
    const logs = await docker("logs", name);
    assert.ok(!logs.includes(clientIp), `IP completa ${clientIp} en docker logs de ${name}`);
  }
});

test("permisos del fichero de error: 0640 (acceso restringido)", () => {
  assert.equal(statSync(join(dir, "error.log")).mode & 0o777, 0o640);
});

test("fallo cerrado: con el filtro parado nada se escribe sin filtrar y nginx sigue sirviendo", async () => {
  await docker("stop", FILTER);
  await failedRequests(2, "parado");
  assert.equal(await httpStatus(CLIENT, "/desarrollo-seguro/sigue.html"), 404);
  assert.equal(errorLines().length, 5, "con el filtro parado no debe aparecer ninguna línea nueva");
  assert.ok(!readFileSync(join(dir, "error.log"), "utf8").includes(clientIp));
});

test("tras reiniciar el filtro, las peticiones vuelven a registrarse filtradas", async () => {
  await docker("start", FILTER);
  await waitFor(pipeHasReader, "FIFO con lector tras reinicio");
  await failedRequests(2, "tras-reinicio");
  assert.equal(await countErrorLines(7), 7);
  assert.ok(!readFileSync(join(dir, "error.log"), "utf8").includes(clientIp));
});

test("rotación de recreate-cycle: tras mover error.log, las líneas nuevas van al fichero nuevo", async () => {
  const archived = join(dir, "error.log.20261224T000000Z");
  renameSync(join(dir, "error.log"), archived);
  await failedRequests(2, "rotado");
  assert.equal(await countErrorLines(2), 2);
  assert.equal(readFileSync(archived, "utf8").split("\n").filter((l) => ERROR_LINE.test(l)).length, 7);
});

// Caída real del filtro por fallo cerrado: una línea no UTF-8 hace salir al proceso con código 1 (sin escribir nada).
// Docker lo reinicia (restart: unless-stopped). Un «docker kill» no sirve: cuenta como parada manual.
// Riesgo RO §21 (1): sin FIFO, nginx NO falla: crea error.pipe como fichero normal y escribe la IP completa en disco.
// Por eso el filtro debe estar sano antes de web, y el healthcheck del filtro (mismo comando que compose) debe fallar
// cuando no hay FIFO. Ambas cosas se comprueban con nginx y el filtro reales en contenedores efímeros.
test("sin FIFO: nginx crea un fichero normal con la IP completa, y el healthcheck del filtro falla", async () => {
  const bare = mkdtempSync(join(tmpdir(), "nodo-e2-nofifo-"));
  const web2 = `nodo-e2-nginx2-${TAG}`;
  try {
    await docker("run", "-d", "--name", web2, "--label", LABEL, "--network", NET,
      "-v", `${bare}:/var/log/nginx-ds`, "-v", `${confDir}/default.conf:/etc/nginx/conf.d/default.conf:ro`, NGINX_IMAGE);
    const statusOf = async (path) => {
      try {
        await execFileAsync("docker", ["exec", CLIENT, "wget", "-S", "-O", "/dev/null", `http://${web2}:8080${path}`]);
        return 200;
      } catch (err) {
        const m = /HTTP\/1\.1 (\d{3})/u.exec(err.stderr ?? "");
        return m ? Number(m[1]) : 0;
      }
    };
    await waitFor(async () => (await statusOf("/app/listo")) === 500, "nginx sin FIFO responde");
    await statusOf("/app/sin-filtro");
    const st = lstatSync(join(bare, "error.pipe"));
    assert.ok(st.isFile() && !st.isFIFO(), "sin FIFO, error.pipe es un fichero normal");
    assert.ok(readFileSync(join(bare, "error.pipe"), "utf8").includes(clientIp), "la IP completa queda en disco: por eso el filtro va primero");
    const health = await execFileAsync("docker", ["run", "--rm", "-v", `${bare}:/var/log/nginx-ds`, NODE_IMAGE, "sh", "-c",
      "test -p /var/log/nginx-ds/error.pipe && grep -aq node /proc/1/cmdline"]).then(() => 0, (err) => err.code);
    assert.notEqual(health, 0, "el healthcheck del filtro debe fallar sin FIFO");
  } finally {
    await execFileAsync("docker", ["rm", "-f", web2]).catch(() => {});
    rmSync(bare, { recursive: true, force: true });
  }
});

test("si el filtro sale con error, Docker lo reinicia y vuelve a filtrar", async () => {
  await execFileAsync("docker", ["exec", FILTER, "sh", "-c", "printf '\\377\\376\\n' > /var/log/nginx-ds/error.pipe"]).catch(() => {});
  await waitFor(async () => (await docker("inspect", "-f", "{{.State.Running}} {{.RestartCount}}", FILTER)).trim() === "true 1", "filtro reiniciado");
  await waitFor(pipeHasReader, "FIFO con lector tras la muerte");
  await failedRequests(1, "tras-muerte");
  assert.equal(await countErrorLines(3), 3);
  assert.ok(!readFileSync(join(dir, "error.log"), "utf8").includes(clientIp));
});
