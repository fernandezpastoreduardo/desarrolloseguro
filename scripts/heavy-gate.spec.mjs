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

test("config defaults to 3 slots and 45 minutes and rejects invalid values", () => {
  const defaults = resolveGateConfig({ TMPDIR: "/var/x" });
  assert.equal(defaults.slots, 3);
  assert.equal(defaults.disabled, false);
  assert.equal(defaults.timeoutMs, 45 * 60 * 1000);
  assert.equal(defaults.root, "/var/x/ds-heavy-gate");
  assert.equal(resolveGateConfig({}).root, "/tmp/ds-heavy-gate");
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
  const env = { TMPDIR: directory, DS_HEAVY_GATE_SLOTS: "1" };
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
          env: { TMPDIR: directory, DS_HEAVY_GATE_SLOTS: "1", DS_HEAVY_GATE_TIMEOUT_MS: "100" },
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
      env: { TMPDIR: directory, DS_HEAVY_GATE_DISABLED: "1" },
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
  const env = { ...process.env, TMPDIR: directory, DS_HEAVY_GATE_SLOTS: "1" };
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
  const { directory } = await temporaryRoot();
  const env = { ...process.env, TMPDIR: directory, DS_HEAVY_GATE_SLOTS: "1" };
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
