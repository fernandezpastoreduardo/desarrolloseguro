import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./evidence-key.sh", import.meta.url));

test("crea la clave de prueba de evidencias: 32 bytes aleatorios en base64, solo para su dueño y sin imprimirla", () => {
  const directory = mkdtempSync(join(tmpdir(), "evidence-key-"));
  try {
    const create = () => {
      const printed = execFileSync("bash", [script, directory], { encoding: "utf8", timeout: 30_000 });
      const file = join(directory, "development_security_evidence_capture_key");
      const key = readFileSync(file, "utf8").trim();
      assert.equal(Buffer.from(key, "base64").length, 32);
      assert.equal(Buffer.from(key, "base64").toString("base64"), key);
      assert.equal(statSync(file).mode & 0o777, 0o600);
      assert.ok(!printed.includes(key));
      rmSync(file);
      return key;
    };
    assert.notEqual(create(), create());
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
