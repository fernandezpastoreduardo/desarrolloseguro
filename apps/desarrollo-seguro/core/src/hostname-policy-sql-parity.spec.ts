import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { RESERVED_NAMES, RESERVED_SUFFIXES } from "./hostname-policy.js";

// Paridad entre la lista cerrada TS (hostname-policy.ts) y la regex de ds_enqueue_public_audit en SQL.
// La migración vigente que define la función es la 104 (la 097 la introdujo y 104 la sustituye con la lista ampliada).
const LATEST_ENQUEUE_MIGRATION = new URL(
  "../../persistence/migrations/104_public_audit_reserved_hostname_suffixes.sql",
  import.meta.url,
);

async function sqlReservedLabels(): Promise<string[]> {
  const sql = await readFile(LATEST_ENQUEUE_MIGRATION, "utf8");
  const match = /IF p_hostname ~\* '\(\^\|\\\.\)\(([^)]+)\)\$' THEN/u.exec(sql);
  if (!match) throw new Error("reserved_hostname_regex_not_found");
  return match[1]!.split("|").map((alternative) => alternative.replace(/\\\./gu, "."));
}

// Nombres exactos (localhost, home.arpa) y sufijos sin el punto inicial. Un mismo rótulo puede aparecer dos veces
// (p. ej. «home.arpa» como nombre exacto y como sufijo «.home.arpa»); la regex SQL lo expresa una sola vez.
function tsReservedLabels(): string[] {
  return [...new Set([...RESERVED_NAMES, ...RESERVED_SUFFIXES.map((suffix) => suffix.slice(1))])].sort();
}

describe("reserved hostname list parity: TS frente a SQL (ds_enqueue_public_audit)", () => {
  it("la regex SQL de la migración 104 contiene exactamente la lista cerrada TS (sin duplicados)", async () => {
    expect([...new Set(await sqlReservedLabels())].sort()).toEqual(tsReservedLabels());
  });

  it("la lista TS incluye los sufijos privados añadidos por el desarrollador (H-1) y no incluye .arpa", () => {
    expect(tsReservedLabels()).toEqual(expect.arrayContaining(["lan", "home", "corp", "intranet", "localdomain"]));
    expect(tsReservedLabels()).not.toContain("arpa");
  });
});
