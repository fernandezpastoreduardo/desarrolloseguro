import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { childProblems, flagsReadFrom, serviceProblems, staticProblems } from "./flag-reach.mjs";

function sources(files) {
  const directory = mkdtempSync(join(tmpdir(), "flag-reach-"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(directory, name), text);
  return directory;
}

const CONFIG = `
export function resolveAlphaEnabled(environment) {
  return environment.DS_ALPHA_ENABLED === "true";
}
export function resolveBetaEnabled(environment) {
  return environment.DS_BETA_ENABLED === "true";
}
`;

test("solo cuenta las banderas que el punto de entrada lee de verdad", () => {
  const directory = sources({
    "config.ts": CONFIG,
    "entry.ts": 'import { resolveAlphaEnabled } from "./config.js";\n// DS_COMMENT_ENABLED\nimport type { T } from "./types.js";\nresolveAlphaEnabled(process.env);\n',
    "types.ts": "export type T = 1;\nprocess.env.DS_TYPE_ONLY_ENABLED;\n",
  });
  try {
    assert.deepEqual([...flagsReadFrom(join(directory, "entry.ts"))], ["DS_ALPHA_ENABLED"]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("detecta una bandera que el coordinador lee y el compose no le pasa", () => {
  const problems = staticProblems({
    required: { coordinator: new Set(["DS_ALPHA_ENABLED"]) },
    childRequired: { browser: new Set(["DS_BETA_ENABLED"]) },
    environments: { coordinator: {} },
    exceptions: [],
  });
  assert.deepEqual(problems.map((problem) => `${problem.service}:${problem.flag}`), [
    "coordinator:DS_ALPHA_ENABLED",
    "browser:DS_BETA_ENABLED",
  ]);
});

test("una excepción con motivo silencia solo su servicio y su bandera", () => {
  const problems = staticProblems({
    required: { coordinator: new Set(["DS_ALPHA_ENABLED", "DS_BETA_ENABLED"]) },
    childRequired: {},
    environments: { coordinator: {} },
    exceptions: [{ service: "coordinator", flag: "DS_ALPHA_ENABLED", reason: "apagada a propósito" }],
  });
  assert.deepEqual(problems.map((problem) => problem.flag), ["DS_BETA_ENABLED"]);
});

test("detecta un contenedor de servicio sin el valor del compose", () => {
  const problems = serviceProblems({ worker: { DS_ALPHA_ENABLED: "true" } }, { worker: { DS_ALPHA_ENABLED: "false" } });
  assert.equal(problems.length, 1);
});

test("detecta una bandera encendida que no llega al contenedor efímero", () => {
  const problems = childProblems({
    coordinator: { DS_ALPHA_ENABLED: "true", DS_BETA_ENABLED: "false" },
    childRequired: { browser: new Set(["DS_ALPHA_ENABLED", "DS_BETA_ENABLED"]) },
    children: [{ kind: "browser", environment: {} }],
  });
  assert.deepEqual(problems.map((problem) => problem.flag), ["DS_ALPHA_ENABLED"]);
});

test("una variable ajena a las banderas DS_ no cuenta aunque acabe en _ENABLED", () => {
  assert.deepEqual(serviceProblems({ auditor: { AUDIT_ENABLED: "false" } }, { auditor: {} }), []);
});
