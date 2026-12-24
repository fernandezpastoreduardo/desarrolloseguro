import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  HeavyGateConfigError,
  HeavyGateTimeoutError,
  STALE_OWNER_AGE_MS,
  acquireSlot,
  defaultGateRoot,
  isStale,
  resolveGateConfig,
  withHeavySlot,
} from "./heavy-gate.mjs";

const GATE_SCRIPT = fileURLToPath(new URL("./heavy-gate.mjs", import.meta.url));
const FAST_POLL = { min: 5, max: 20 };
const quietReport = () => {};

async function temporaryRoot() {
  const directory = await mkdtemp(join(tmpdir(), "ds-heavy-gate-spec-"));
  return { directory, root: join(directory, "ds-heavy-gate") };
}

function deadPid() {
  const child = spawnSync(process.execPath, ["-e", ""]);
  assert.equal(child.status, 0);
  return child.pid;
}

async function writeOwner(root, slot, owner) {
  const directory = join(root, `slot-${slot}`);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "owner.json"), JSON.stringify(owner));
  return directory;
}

test("H1: default root is a fixed user cache directory, independent of TMPDIR", () => {
  const home = "/Users/ejemplo";
  assert.equal(
    defaultGateRoot({ env: {}, platform: "darwin", home }),
    "/Users/ejemplo/Library/Caches/ds-heavy-gate",
  );
  assert.equal(defaultGateRoot({ env: {}, platform: "linux", home: "/home/ejemplo" }), "/home/ejemplo/.cache/ds-heavy-gate");
  assert.equal(
    defaultGateRoot({ env: { XDG_CACHE_HOME: "/srv/cache" }, platform: "linux", home: "/home/ejemplo" }),
    "/srv/cache/ds-heavy-gate",
  );
  assert.equal(
    defaultGateRoot({ env: { XDG_CACHE_HOME: "relativo" }, platform: "linux", home: "/home/ejemplo" }),
    "/home/ejemplo/.cache/ds-heavy-gate",
    "XDG_CACHE_HOME relativo se ignora",
  );
  const withTmp = resolveGateConfig({ TMPDIR: "/var/x" }, { platform: "darwin", home });
  const withOtherTmp = resolveGateConfig({ TMPDIR: "/var/y" }, { platform: "darwin", home });
  assert.equal(withTmp.root, "/Users/ejemplo/Library/Caches/ds-heavy-gate");
  assert.equal(withTmp.root, withOtherTmp.root, "TMPDIR no cambia la raíz");
});

test("H2: DS_HEAVY_GATE_DIR overrides the root and an empty value means unset", () => {
  assert.equal(resolveGateConfig({ DS_HEAVY_GATE_DIR: "/tmp/gate-x" }).root, "/tmp/gate-x");
  assert.equal(
    resolveGateConfig({ DS_HEAVY_GATE_DIR: "", TMPDIR: "/var/x" }, { platform: "darwin", home: "/Users/a" }).root,
    "/Users/a/Library/Caches/ds-heavy-gate",
  );
});

test("config defaults to 3 slots and 45 minutes and rejects invalid values", () => {
  const defaults = resolveGateConfig({}, { platform: "darwin", home: "/Users/a" });
  assert.equal(defaults.slots, 3);
  assert.equal(defaults.disabled, false);
  assert.equal(defaults.timeoutMs, 45 * 60 * 1000);
  assert.equal(defaults.root, "/Users/a/Library/Caches/ds-heavy-gate");
  assert.equal(resolveGateConfig({ DS_HEAVY_GATE_SLOTS: "1" }).slots, 1);
  assert.equal(resolveGateConfig({ DS_HEAVY_GATE_DISABLED: "1" }).disabled, true);
  for (const value of ["0", "-1", "abc", "2.5", " 2"]) {
    assert.throws(() => resolveGateConfig({ DS_HEAVY_GATE_SLOTS: value }), HeavyGateConfigError, value);
  }
  assert.throws(() => resolveGateConfig({ DS_HEAVY_GATE_DISABLED: "yes" }), HeavyGateConfigError);
  assert.throws(() => resolveGateConfig({ DS_HEAVY_GATE_TIMEOUT_MS: "0" }), HeavyGateConfigError);
});

test("concurrency: a third holder waits until a slot is released", async () => {
  const { directory, root } = await temporaryRoot();
  try {
    const options = { root, slots: 2, timeoutMs: 10_000, pollMs: FAST_POLL, report: quietReport };
    const first = await acquireSlot(options);
    const second = await acquireSlot(options);
    let thirdAcquired = false;
    const third = acquireSlot(options).then((slot) => {
      thirdAcquired = true;
      return slot;
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(thirdAcquired, false, "no debe entrar sin plaza libre");
    first.release();
    const thirdSlot = await third;
    assert.equal(thirdAcquired, true);
    assert.equal(thirdSlot.directory, first.directory);
    second.release();
    thirdSlot.release();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("race: a slot released between EEXIST and the staleness check is retaken without error", async () => {
  const { directory, root } = await temporaryRoot();
  try {
    // Plaza sin owner.json: el mkdir da EEXIST y la comprobación de obsolescencia debe decidir.
    const slotPath = await writeOwner(root, 1, { pid: process.pid, token: "x", startedAt: Date.now() });
    await rm(join(slotPath, "owner.json"));
    // Orden fijo de llamadas a now() en acquireSlot: 1 inicio de espera, 2 limpieza de tumbas,
    // 3 argumento de isStale justo después del EEXIST. Ahí simulamos la liberación concurrente.
    let clockCalls = 0;
    const now = () => {
      clockCalls += 1;
      if (clockCalls === 3) rmSync(slotPath, { recursive: true, force: true });
      return Date.now();
    };
    const slot = await acquireSlot({ root, slots: 1, timeoutMs: 5000, pollMs: FAST_POLL, report: quietReport, now });
    assert.equal(slot.directory, join(root, "slot-1"));
    assert.equal(clockCalls >= 3, true, "la liberación debe haberse simulado durante la comprobación");
    slot.release();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("race: isStale treats a vanished slot as not stale instead of failing", async () => {
  const { directory, root } = await temporaryRoot();
  try {
    const missing = join(root, "slot-9");
    assert.equal(await isStale(missing, Date.now()), false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("release is guaranteed when the task throws and the slot is reusable afterwards", async () => {
  const { directory, root } = await temporaryRoot();
  const env = { DS_HEAVY_GATE_DIR: root, DS_HEAVY_GATE_SLOTS: "1" };
  try {
    await assert.rejects(
      withHeavySlot(async () => {
        throw new Error("suite rota");
      }, { env, report: quietReport }),
      /suite rota/,
    );
    assert.deepEqual(await readdir(root), [], "la plaza debe liberarse tras la excepción");
    const result = await withHeavySlot(async () => "ok", { env, report: quietReport });
    assert.equal(result, "ok");
    assert.deepEqual(await readdir(root), []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("release never removes a slot now owned by another holder", async () => {
  const { directory, root } = await temporaryRoot();
  const options = { root, slots: 1, timeoutMs: 1000, pollMs: FAST_POLL, report: quietReport };
  try {
    const slot = await acquireSlot(options);
    const slotPath = join(root, "slot-1");
    await writeFile(
      join(slotPath, "owner.json"),
      JSON.stringify({ pid: process.pid, token: "otro-titular", startedAt: Date.now() }),
    );
    slot.release();
    assert.equal(existsSync(slotPath), true, "no debe borrar la plaza de otro titular");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("orphans: a slot whose owner process is dead is recovered immediately", async () => {
  const { directory, root } = await temporaryRoot();
  try {
    await writeOwner(root, 1, { pid: deadPid(), token: "huerfano", startedAt: Date.now() });
    const slot = await acquireSlot({ root, slots: 1, timeoutMs: 1000, pollMs: FAST_POLL, report: quietReport });
    assert.equal(slot.directory, join(root, "slot-1"));
    slot.release();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("orphans: a slot older than the maximum age is recovered even if its pid is alive", async () => {
  const { directory, root } = await temporaryRoot();
  try {
    await writeOwner(root, 1, {
      pid: process.pid,
      token: "antiguo",
      startedAt: Date.now() - STALE_OWNER_AGE_MS - 60_000,
    });
    const slot = await acquireSlot({ root, slots: 1, timeoutMs: 1000, pollMs: FAST_POLL, report: quietReport });
    slot.release();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("orphans: a slot without owner file is recovered only after the grace period", async () => {
  const { directory, root } = await temporaryRoot();
  try {
    const slotPath = await writeOwner(root, 1, { pid: process.pid, token: "x", startedAt: Date.now() });
    await rm(join(slotPath, "owner.json"));
    await assert.rejects(
      acquireSlot({ root, slots: 1, timeoutMs: 50, pollMs: FAST_POLL, report: quietReport }),
      HeavyGateTimeoutError,
      "un directorio recién creado puede estar inicializándose",
    );
    const old = new Date(Date.now() - 60 * 60 * 1000);
    await utimes(slotPath, old, old);
    const slot = await acquireSlot({ root, slots: 1, timeoutMs: 1000, pollMs: FAST_POLL, report: quietReport });
    slot.release();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("timeout: fails with a clear message and never runs the task without a slot", async () => {
  const { directory, root } = await temporaryRoot();
  let ran = false;
  try {
    await writeOwner(root, 1, { pid: process.pid, token: "vivo", startedAt: Date.now() });
    await assert.rejects(
      withHeavySlot(
        async () => {
          ran = true;
        },
        {
          env: { DS_HEAVY_GATE_DIR: root, DS_HEAVY_GATE_SLOTS: "1", DS_HEAVY_GATE_TIMEOUT_MS: "100" },
          report: quietReport,
        },
      ),
      (error) => {
        assert.ok(error instanceof HeavyGateTimeoutError);
        assert.match(error.message, /plaza de suite pesada/);
        assert.match(error.message, /no se ha ejecutado/);
        return true;
      },
    );
    assert.equal(ran, false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("DS_HEAVY_GATE_DISABLED=1 runs the task explicitly without a slot", async () => {
  const { directory, root } = await temporaryRoot();
  try {
    const result = await withHeavySlot(async () => 42, {
      env: { DS_HEAVY_GATE_DIR: root, DS_HEAVY_GATE_DISABLED: "1" },
      report: quietReport,
    });
    assert.equal(result, 42);
    assert.equal(existsSync(root), false, "no debe crear plazas");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("CLI forwards the exit code of the wrapped command and releases its slot", async () => {
  const { directory, root } = await temporaryRoot();
  const env = { ...process.env, DS_HEAVY_GATE_DIR: root, DS_HEAVY_GATE_SLOTS: "1" };
  try {
    const failing = spawnSync(process.execPath, [GATE_SCRIPT, "--", process.execPath, "-e", "process.exit(7)"], {
      env,
      encoding: "utf8",
    });
    assert.equal(failing.status, 7);
    const passing = spawnSync(process.execPath, [GATE_SCRIPT, "--", process.execPath, "-e", ""], {
      env,
      encoding: "utf8",
    });
    assert.equal(passing.status, 0);
    assert.deepEqual(await readdir(root), []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("two real processes with one slot: the second waits with a visible message", async () => {
  const { directory, root } = await temporaryRoot();
  const env = { ...process.env, DS_HEAVY_GATE_DIR: root, DS_HEAVY_GATE_SLOTS: "1" };
  const holdFor = 1500;
  const script = `setTimeout(() => {}, ${holdFor})`;
  try {
    const run = (label) =>
      new Promise((resolve) => {
        const child = spawn(process.execPath, [GATE_SCRIPT, "--", process.execPath, "-e", script], { env });
        let output = "";
        child.stdout.on("data", (chunk) => (output += chunk));
        child.stderr.on("data", (chunk) => (output += chunk));
        child.on("exit", (code) => resolve({ label, code, output }));
      });
    const started = Date.now();
    const [first, second] = await Promise.all([run("a"), new Promise((r) => setTimeout(r, 200)).then(() => run("b"))]);
    const elapsed = Date.now() - started;
    assert.equal(first.code, 0);
    assert.equal(second.code, 0);
    assert.doesNotMatch(first.output, /esperando plaza/);
    assert.match(second.output, /esperando plaza de suite pesada \(1\/1\)/);
    assert.ok(elapsed >= holdFor, `la segunda suite debe esperar a la primera (${elapsed} ms)`);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

// H3: dos procesos con TMPDIR distinto y la misma raíz compartida se limitan entre sí.
test("H3: two processes with different TMPDIR share the same slots", async () => {
  const { directory } = await temporaryRoot();
  const home = join(directory, "home");
  const holdMs = 1500;
  // Sin XDG_CACHE_HOME heredado: la raíz por defecto debe salir de HOME en cualquier plataforma.
  const { XDG_CACHE_HOME: _ignored, ...inherited } = process.env;
  const env = (tmp) => ({ ...inherited, HOME: home, TMPDIR: join(directory, tmp), DS_HEAVY_GATE_SLOTS: "1" });
  await mkdir(join(directory, "tmp-a"), { recursive: true });
  await mkdir(join(directory, "tmp-b"), { recursive: true });
  const runGate = (tmp, script) =>
    new Promise((resolve, reject) => {
      let output = "";
      const child = spawn(process.execPath, [GATE_SCRIPT, "--", process.execPath, "-e", script], { env: env(tmp) });
      child.stdout.on("data", (chunk) => (output += chunk));
      child.stderr.on("data", (chunk) => (output += chunk));
      child.on("error", reject);
      child.on("exit", (code) => resolve({ code, output }));
    });
  try {
    const first = runGate("tmp-a", `setTimeout(() => {}, ${holdMs})`);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const startedSecond = Date.now();
    const second = await runGate("tmp-b", "process.stdout.write('segundo')");
    const waited = Date.now() - startedSecond;
    const firstResult = await first;
    assert.equal(firstResult.code, 0);
    assert.equal(second.code, 0, second.output);
    assert.match(second.output, /esperando plaza de suite pesada/);
    assert.match(second.output, /segundo/);
    assert.ok(waited >= holdMs - 500, `el segundo proceso debe esperar a la plaza compartida (esperó ${waited} ms)`);
    assert.equal(existsSync(defaultGateRoot({ env: inherited, home })), true, "la raíz compartida vive bajo HOME");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
