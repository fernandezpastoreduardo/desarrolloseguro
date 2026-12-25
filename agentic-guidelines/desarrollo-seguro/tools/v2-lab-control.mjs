// Control previo a deploy del laboratorio V2: ejecuta v2-lab-run.mjs una vez por cada dominio autorizado (en serie) y
// falla si alguno no llega a informe validado. Salida por dominio solo con códigos (nunca contenido de páginas).
// Uso: node v2-lab-control.mjs <worktree> <directorio-de-salida-fuera-del-repo>
import { spawnSync } from "node:child_process";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const RUN_SCRIPT = join(HERE, "v2-lab-run.mjs");
const EXPECTED_DOMAIN_COUNT = 7;
// Resultados del procesador V2 que son informe validado: `ready_for_persistence` (run complete) e `incomplete`.
const VALIDATED_OUTCOMES = new Set(["ready_for_persistence", "incomplete"]);

/** Extrae los dominios del bloque AUTHORIZED_DOMAINS de v2-lab-run.mjs (fuente única de la lista). */
export function authorizedDomainsFrom(source) {
  const start = source.indexOf("const AUTHORIZED_DOMAINS = new Map([");
  if (start < 0) return [];
  const end = source.indexOf("]);", start);
  if (end < 0) return [];
  const block = source.slice(start, end);
  return [...block.matchAll(/\["([a-z0-9.-]+)",/g)].map((match) => match[1]);
}

/** Clasifica el resultado de una ejecución. Solo devuelve códigos, nunca texto de la página. */
export function classifyRun(result, exitCode) {
  if (result === null || result === undefined) {
    return { validated: false, outcome: null, failureCode: "sin_salida", stage: null, errorCode: `exit_${exitCode}` };
  }
  if (result.error) {
    const errorCode = typeof result.error.code === "string" ? result.error.code : `error_${result.error.name ?? "desconocido"}`;
    return { validated: false, outcome: null, failureCode: null, stage: null, errorCode };
  }
  const outcome = typeof result.outcome === "string" ? result.outcome : null;
  const failureCode = typeof result.failureCode === "string" ? result.failureCode : null;
  const stage = typeof result.failedStage === "string" ? result.failedStage : null;
  const validated = exitCode === 0 && outcome !== null && VALIDATED_OUTCOMES.has(outcome) && failureCode === null;
  return { validated, outcome, failureCode, stage, errorCode: null };
}

/** Ejecuta los dominios en serie con el ejecutor inyectado (`runner`) y devuelve las filas y el veredicto global. */
export async function runControl({ worktree, outDir, domains, runner }) {
  const rows = [];
  for (const domain of domains) {
    const { exitCode, result } = await runner(worktree, domain, join(outDir, `${domain}.json`));
    rows.push({ domain, ...classifyRun(result, exitCode) });
  }
  return { rows, ok: rows.length === domains.length && rows.every(({ validated }) => validated) };
}

/** Ejecutor real: un proceso `node v2-lab-run.mjs` por dominio. No imprime su salida (puede contener datos de página). */
export async function runLabForDomain(worktree, domain, outPath) {
  const child = spawnSync(process.execPath, [RUN_SCRIPT, worktree, domain, outPath], {
    stdio: ["ignore", "ignore", "ignore"],
    timeout: 15 * 60 * 1000,
  });
  let result = null;
  try {
    result = JSON.parse(await readFile(outPath, "utf8"));
  } catch {
    result = null;
  }
  return { exitCode: child.status ?? -1, result };
}

async function main() {
  const [worktreeArg, outArg] = process.argv.slice(2);
  if (!worktreeArg || !outArg) {
    process.stderr.write("Uso: node v2-lab-control.mjs <worktree> <directorio-de-salida>\n");
    process.exit(2);
  }
  const domains = authorizedDomainsFrom(await readFile(RUN_SCRIPT, "utf8"));
  if (domains.length !== EXPECTED_DOMAIN_COUNT) {
    process.stderr.write(`La lista autorizada tiene ${domains.length} dominios; se esperaban ${EXPECTED_DOMAIN_COUNT}.\n`);
    process.exit(2);
  }
  const outDir = resolve(outArg);
  await mkdir(outDir, { recursive: true, mode: 0o700 });
  const { rows, ok } = await runControl({ worktree: resolve(worktreeArg), outDir, domains, runner: runLabForDomain });
  process.stdout.write("dominio\tvalidado\toutcome\tfailureCode\tstage\terrorCode\n");
  for (const row of rows) {
    process.stdout.write([row.domain, row.validated ? "si" : "no", row.outcome ?? "-", row.failureCode ?? "-", row.stage ?? "-", row.errorCode ?? "-"].join("\t") + "\n");
  }
  process.stdout.write(ok ? "CONTROL: OK\n" : "CONTROL: FALLO\n");
  process.exit(ok ? 0 : 1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main();
}
