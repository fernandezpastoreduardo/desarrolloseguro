import assert from "node:assert/strict";
import { createServer } from "node:net";
import test from "node:test";
import { ensureE2ePort, findFreePort, parseE2ePort } from "./e2e-port.mjs";

test("E1: parseE2ePort returns null when unset or empty and the port when valid", () => {
  assert.equal(parseE2ePort(undefined), null);
  assert.equal(parseE2ePort(""), null);
  assert.equal(parseE2ePort("4273"), 4273);
  assert.equal(parseE2ePort("1024"), 1024);
  assert.equal(parseE2ePort("65535"), 65535);
});

test("E1: invalid DS_E2E_PORT values fail and name the variable", () => {
  for (const value of ["80", "70000", "abc", "42.5", " 4173", "-1", "4173x"]) {
    assert.throws(() => parseE2ePort(value), /DS_E2E_PORT debe ser un entero entre 1024 y 65535/, value);
  }
});

test("E1: an explicit DS_E2E_PORT is respected and the free-port search is not called", async () => {
  const env = { DS_E2E_PORT: "4173" };
  const port = await ensureE2ePort(env, {
    findPort: async () => {
      throw new Error("no debe buscar puerto");
    },
  });
  assert.equal(port, 4173);
  assert.equal(env.DS_E2E_PORT, "4173");
});

test("E2: without DS_E2E_PORT a free port is obtained and exported as a string", async () => {
  const env = {};
  const port = await ensureE2ePort(env, { findPort: async () => 48123 });
  assert.equal(port, 48123);
  assert.equal(env.DS_E2E_PORT, "48123");
});

test("E2: an empty DS_E2E_PORT counts as unset", async () => {
  const env = { DS_E2E_PORT: "" };
  const port = await ensureE2ePort(env, { findPort: async () => 50001 });
  assert.equal(port, 50001);
  assert.equal(env.DS_E2E_PORT, "50001");
});

test("E2: an invalid DS_E2E_PORT stops before searching a port", async () => {
  const env = { DS_E2E_PORT: "80" };
  await assert.rejects(
    ensureE2ePort(env, {
      findPort: async () => {
        throw new Error("no debe buscar puerto");
      },
    }),
    /DS_E2E_PORT/,
  );
  assert.equal(env.DS_E2E_PORT, "80");
});

test("E2: findFreePort returns a loopback port that can be bound again", async () => {
  const port = await findFreePort();
  assert.equal(Number.isInteger(port), true);
  assert.ok(port >= 1024 && port <= 65535);
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  await new Promise((resolve) => server.close(resolve));
});
