/**
 * Lectura de informes publicados antes de la nota única: el golden (dos informes V2 completos, escritos por el productor
 * anterior) se lee con los lectores vigentes y sale idéntico. El fichero no se regenera: es el histórico.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core";

const GOLDEN = fileURLToPath(new URL("./fixtures/public-audit-v2-flags-off-golden.json", import.meta.url));
const GOLDEN_SHA256_BASE = "b36ca6f34c204cf5cf946c95a2257d6830ae9ecd478977bd2795bd11d647f85f";

describe("informes anteriores a la nota única", () => {
  it("el histórico no se ha tocado", () => {
    expect(createHash("sha256").update(readFileSync(GOLDEN)).digest("hex")).toBe(GOLDEN_SHA256_BASE);
  });

  it.each(["clean", "withCookie"])("el informe «%s» se lee idéntico, sin recalcular su nota", (name) => {
    const stored = (JSON.parse(readFileSync(GOLDEN, "utf8")) as Record<string, { report: unknown }>)[name]!.report;
    expect(parsePublicAuditPublicReportV2(structuredClone(stored))).toEqual(stored);
  });
});
