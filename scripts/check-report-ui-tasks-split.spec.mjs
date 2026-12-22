import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DEFAULT_INDEX, verifySplit } from "./check-report-ui-tasks-split.mjs";
import {
  countHeadings,
  countSectionMarks,
  expandIndex,
  relativeLinkTargets,
} from "./report-ui-tasks-split.mjs";

test("expandIndex sustituye la entrada por el fragmento y quita el ../ de sus enlaces", () => {
  const index = "## Briefs\n\n### [UI-0 · Lámina](tareas/UI-0.md)\n\n### [UI-1 · Base](tareas/UI-1.md)\n";
  const fragments = {
    "tareas/UI-0.md": "### UI-0 · Lámina\n\n- ver [spec](../spec.md)\n\n",
    "tareas/UI-1.md": "### UI-1 · Base\n\n- cuerpo\n",
  };
  const expanded = expandIndex(index, "tareas", (target) => fragments[target]);
  assert.equal(
    expanded,
    "## Briefs\n\n### UI-0 · Lámina\n\n- ver [spec](spec.md)\n\n\n### UI-1 · Base\n\n- cuerpo\n",
  );
});

test("expandIndex rechaza un fragmento sin salto final", () => {
  assert.throws(
    () => expandIndex("### [A](t/A.md)\n", "t", () => "### A"),
    /debe terminar en salto de línea/,
  );
});

test("expandIndex no toca bloques de código ni entradas de otras carpetas", () => {
  const index = "```\n### [X](t/X.md)\n```\n### [Y](otra/Y.md)\n";
  assert.equal(expandIndex(index, "t", () => "nunca"), index);
});

test("los contadores ignoran bloques de código y enlaces externos o ancla", () => {
  const text = "# T\n```\n## no cuenta\n```\n## Sí\n[a](x.md) [b](https://e.org) [c](#ancla) §1 §2\n";
  assert.equal(countHeadings(text), 2);
  assert.deepEqual(relativeLinkTargets(text), ["x.md"]);
  assert.equal(countSectionMarks(text), 2);
});

test("el índice real del repositorio es estructuralmente correcto", () => {
  const { problems, stats } = verifySplit({ indexPath: DEFAULT_INDEX });
  assert.deepEqual(problems, []);
  assert.equal(stats.fragments, stats.indexEntries);
});

test("la verificación detecta diferencias con el original y fragmentos huérfanos", () => {
  const dir = mkdtempSync(join(tmpdir(), "ds-split-"));
  try {
    const index = join(dir, "guia.md");
    mkdirSync(join(dir, "guia"));
    writeFileSync(index, "## Briefs\n\n### [UI-0 · A](guia/UI-0.md)\n\n");
    writeFileSync(join(dir, "guia", "UI-0.md"), "### UI-0 · A\n\n- cuerpo\n");
    writeFileSync(join(dir, "guia", "UI-9.md"), "### UI-9 · huérfano\n");

    const baseline = "## Briefs\n\n### UI-0 · A\n\n- cuerpo distinto\n\n";
    const { problems } = verifySplit({ indexPath: index, baselineText: baseline });
    assert.ok(problems.some((p) => p.includes("UI-9.md aparece 0 veces")));
    assert.ok(problems.some((p) => p.includes("no es idéntico al original")));

    const same = readFileSync(index, "utf8");
    const ok = verifySplit({ indexPath: index, baselineText: expandIndex(same, "guia", (t) => readFileSync(join(dir, t), "utf8")) });
    assert.ok(ok.problems.every((p) => p.includes("UI-9.md")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
