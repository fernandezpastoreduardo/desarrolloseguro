// Semáforo de máquina para las suites pesadas de los hooks de Git.
//
// Cada worktree o agente que ejecuta typecheck/test/build a la vez satura los
// núcleos del equipo. Este módulo limita cuántas suites corren simultáneamente
// usando plazas (directorios creados con mkdir, que es atómico) bajo una raíz
// fija y compartida por todos los worktrees (ver defaultGateRoot). La raíz no
// depende de TMPDIR: procesos con TMPDIR distinto usan el mismo semáforo.
// Una plaza se libera siempre: al
// terminar la tarea, al lanzar una excepción, al recibir una señal o al salir
// del proceso. Las plazas de procesos muertos o demasiado antiguas se recuperan.
//
// Uso como CLI:    node scripts/heavy-gate.mjs -- <comando> [argumentos...]
// Uso como módulo: withHeavySlot(task, { label })

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { readFileSync, rmSync } from "node:fs";
import { homedir, constants as osConstants } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_SLOTS = 3;
export const DEFAULT_WAIT_TIMEOUT_MS = 45 * 60 * 1000;
// Una plaza con más de esta antigüedad se considera huérfana aunque su pid siga vivo (pid reutilizado).
export const STALE_OWNER_AGE_MS = 6 * 60 * 60 * 1000;
// Una plaza sin owner.json solo se recupera si su directorio no se ha tocado en este tiempo.
export const INITIALIZING_GRACE_MS = 15 * 1000;
const POLL_MIN_MS = 250;
const POLL_MAX_MS = 5000;
const REPORT_EVERY_MS = 30 * 1000;
const GATE_DIRECTORY_NAME = "ds-heavy-gate";
const TOMBSTONE_MARKER = ".stale-";

export class HeavyGateConfigError extends Error {}
export class HeavyGateTimeoutError extends Error {}

// Raíz fija del semáforo. Sin TMPDIR: cada agente tiene el suyo y el semáforo dejaría de limitar la máquina.
// Con DS_HEAVY_GATE_DIR se sustituye (uso explícito, p. ej. pruebas). Ver agentic-guidelines/desarrollo-seguro/git-hooks.md.
export function defaultGateRoot({
  env = process.env,
  platform = process.platform,
  home = homedir(),
} = {}) {
  const override = env.DS_HEAVY_GATE_DIR ?? "";
  if (override !== "") return override;
  if (platform === "darwin") return join(home, "Library", "Caches", GATE_DIRECTORY_NAME);
  const cacheHome = env.XDG_CACHE_HOME ?? "";
  const base = cacheHome !== "" && isAbsolute(cacheHome) ? cacheHome : join(home, ".cache");
  return join(base, GATE_DIRECTORY_NAME);
}

export function resolveGateConfig(env = process.env, options = {}) {
  const disabledValue = env.DS_HEAVY_GATE_DISABLED ?? "";
  if (disabledValue !== "" && disabledValue !== "0" && disabledValue !== "1") {
    throw new HeavyGateConfigError(
      `DS_HEAVY_GATE_DISABLED debe ser 1 o 0 (valor recibido: "${disabledValue}")`,
    );
  }
  return {
    disabled: disabledValue === "1",
    slots: parsePositiveInteger(env.DS_HEAVY_GATE_SLOTS, "DS_HEAVY_GATE_SLOTS", DEFAULT_SLOTS),
    timeoutMs: parsePositiveInteger(
      env.DS_HEAVY_GATE_TIMEOUT_MS,
      "DS_HEAVY_GATE_TIMEOUT_MS",
      DEFAULT_WAIT_TIMEOUT_MS,
    ),
    root: defaultGateRoot({ env, ...options }),
  };
}

function parsePositiveInteger(raw, name, fallback) {
  if (raw === undefined || raw === "") return fallback;
  if (!/^[1-9]\d*$/.test(raw)) {
    throw new HeavyGateConfigError(`${name} debe ser un entero positivo (valor recibido: "${raw}")`);
  }
  return Number(raw);
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: el proceso existe pero pertenece a otro usuario.
    return error.code === "EPERM";
  }
}

async function readOwner(slotDirectory) {
  try {
    const owner = JSON.parse(await readFile(join(slotDirectory, "owner.json"), "utf8"));
    if (Number.isInteger(owner.pid) && typeof owner.token === "string" && Number.isFinite(owner.startedAt)) {
      return owner;
    }
    return null;
  } catch {
    return null;
  }
}

// Devuelve null si la ruta ya no existe: otra ejecución la liberó entre la comprobación y el stat.
async function statOrNull(path) {
  try {
    return await stat(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

// Una plaza que desaparece mientras se evalúa ya está libre: no es obsoleta, y el bucle de
// adquisición la volverá a intentar en la siguiente vuelta.
export async function isStale(slotDirectory, now) {
  const owner = await readOwner(slotDirectory);
  if (owner === null) {
    const stats = await statOrNull(slotDirectory);
    if (stats === null) return false;
    return now - stats.mtimeMs > INITIALIZING_GRACE_MS;
  }
  if (!isProcessAlive(owner.pid)) return true;
  return now - owner.startedAt > STALE_OWNER_AGE_MS;
}

async function reclaimStaleSlot(slotDirectory, root, now) {
  const tombstone = join(root, `${basename(slotDirectory)}${TOMBSTONE_MARKER}${randomUUID()}`);
  try {
    await rename(slotDirectory, tombstone);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  if (await isStale(tombstone, now)) {
    await rm(tombstone, { recursive: true, force: true });
    return;
  }
  // Otra ejecución renovó la plaza entre la comprobación y el renombrado: se devuelve.
  await rename(tombstone, slotDirectory).catch(() => {});
}

async function removeOrphanedTombstones(root, now) {
  for (const entry of await readdir(root)) {
    if (!entry.includes(TOMBSTONE_MARKER)) continue;
    const path = join(root, entry);
    const stats = await statOrNull(path);
    if (stats === null) continue;
    if (now - stats.mtimeMs > INITIALIZING_GRACE_MS) {
      await rm(path, { recursive: true, force: true });
    }
  }
}

function slotDirectories(root, slots) {
  return Array.from({ length: slots }, (_, index) => join(root, `slot-${index + 1}`));
}

async function tryTakeSlot(slotDirectory, token, label) {
  try {
    await mkdir(slotDirectory);
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  }
  try {
    const owner = { pid: process.pid, token, startedAt: Date.now(), label };
    await writeFile(join(slotDirectory, "owner.json"), `${JSON.stringify(owner)}\n`);
  } catch (error) {
    await rm(slotDirectory, { recursive: true, force: true });
    throw error;
  }
  return true;
}

function releaseSlotSync(slotDirectory, token) {
  let owner = null;
  try {
    owner = JSON.parse(readFileSync(join(slotDirectory, "owner.json"), "utf8"));
  } catch {
    owner = null;
  }
  if (owner?.token !== token) return;
  rmSync(slotDirectory, { recursive: true, force: true });
}

// Espera hasta conseguir una plaza. Lanza HeavyGateTimeoutError si no la consigue a tiempo.
export async function acquireSlot({
  root,
  slots,
  timeoutMs,
  label = "suite pesada",
  report = (message) => process.stdout.write(`${message}\n`),
  pollMs = { min: POLL_MIN_MS, max: POLL_MAX_MS },
  now = () => Date.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  await mkdir(root, { recursive: true });
  const startedWaiting = now();
  let lastReport = -Infinity;
  let delay = pollMs.min;
  const token = randomUUID();

  for (;;) {
    await removeOrphanedTombstones(root, now());
    for (const slotDirectory of slotDirectories(root, slots)) {
      if (await tryTakeSlot(slotDirectory, token, label)) {
        return buildSlot(slotDirectory, token);
      }
      if (await isStale(slotDirectory, now())) {
        await reclaimStaleSlot(slotDirectory, root, now());
        if (await tryTakeSlot(slotDirectory, token, label)) {
          return buildSlot(slotDirectory, token);
        }
      }
    }

    const waited = now() - startedWaiting;
    if (waited >= timeoutMs) {
      throw new HeavyGateTimeoutError(
        `no se obtuvo plaza de suite pesada en ${timeoutMs} ms (${slots}/${slots} ocupadas, ${root}). ` +
          "Revisa si hay suites colgadas o sube DS_HEAVY_GATE_TIMEOUT_MS; la suite no se ha ejecutado.",
      );
    }
    if (waited - lastReport >= REPORT_EVERY_MS || lastReport === -Infinity) {
      report(
        `esperando plaza de suite pesada (${slots}/${slots}) para ${label}: ` +
          `${Math.round(waited / 1000)} s de espera, máximo ${Math.round(timeoutMs / 1000)} s`,
      );
      lastReport = waited;
    }
    await sleep(delay);
    delay = Math.min(delay * 2, pollMs.max);
  }
}

function buildSlot(slotDirectory, token) {
  let released = false;
  return {
    directory: slotDirectory,
    release() {
      if (released) return;
      released = true;
      releaseSlotSync(slotDirectory, token);
    },
  };
}

// Ejecuta task con una plaza reservada. Nunca ejecuta task sin plaza salvo con DS_HEAVY_GATE_DISABLED=1.
export async function withHeavySlot(task, { env = process.env, label, report, pollMs, now, sleep } = {}) {
  const config = resolveGateConfig(env);
  if (config.disabled) {
    (report ?? ((message) => process.stdout.write(`${message}\n`)))(
      "heavy-gate: DS_HEAVY_GATE_DISABLED=1; la suite se ejecuta sin plaza del semáforo",
    );
    return task();
  }

  const slot = await acquireSlot({
    root: config.root,
    slots: config.slots,
    timeoutMs: config.timeoutMs,
    label,
    report,
    pollMs,
    now,
    sleep,
  });

  const releaseOnExit = () => slot.release();
  const signalHandlers = [];
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    const handler = () => {
      slot.release();
      process.exit(128 + osConstants.signals[signal]);
    };
    signalHandlers.push([signal, handler]);
    process.on(signal, handler);
  }
  process.on("exit", releaseOnExit);

  try {
    return await task();
  } finally {
    process.off("exit", releaseOnExit);
    for (const [signal, handler] of signalHandlers) process.off(signal, handler);
    slot.release();
  }
}

function runCommand(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (code !== null) resolve(code);
      else resolve(128 + (osConstants.signals[signal] ?? 1));
    });
  });
}

async function main(argv) {
  const separator = argv.indexOf("--");
  const [command, ...args] = separator === -1 ? [] : argv.slice(separator + 1);
  if (command === undefined) {
    process.stderr.write("uso: node scripts/heavy-gate.mjs -- <comando> [argumentos...]\n");
    return 2;
  }
  const label = [command, ...args].join(" ");
  return withHeavySlot(() => runCommand(command, args), { label });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`heavy-gate: ${error.message}\n`);
    process.exitCode = 1;
  }
}
