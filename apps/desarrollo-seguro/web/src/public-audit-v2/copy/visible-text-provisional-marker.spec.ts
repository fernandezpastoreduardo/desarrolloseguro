import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HOSTNAME_RESERVED_SUFFIX_MESSAGE } from "@desarrolloseguro/core/public-audit-hostname";

// Vitest se ejecuta desde apps/desarrollo-seguro/web. La marca «[PROVISIONAL» solo puede aparecer en comentarios
// o nombres de test, nunca en un texto que llegue a la interfaz: los textos provisionales se registran en la lista del abogado.
const APPS_ROOT = resolve(process.cwd(), "..");
const SOURCE_ROOTS = [resolve(APPS_ROOT, "web/src"), resolve(APPS_ROOT, "core/src"), resolve(APPS_ROOT, "api/src")];
const MARKER = "[PROVISIONAL";

function productionSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return productionSources(path);
    const isSource = /\.(ts|tsx)$/u.test(entry.name) && !/\.spec\.tsx?$/u.test(entry.name);
    return isSource ? [path] : [];
  });
}

describe("ningún texto de interfaz lleva la marca de provisional", () => {
  it("el mensaje de sufijo reservado es llano y sin marca", () => {
    expect(HOSTNAME_RESERVED_SUFFIX_MESSAGE).toBe("Este nombre pertenece a un espacio reservado, especial o destinado a redes internas y no puede utilizarse para una auditoría pública.");
    expect(HOSTNAME_RESERVED_SUFFIX_MESSAGE).not.toContain(MARKER);
  });

  it("web, core y api no contienen «[PROVISIONAL» en el código de producción", () => {
    const offenders = SOURCE_ROOTS.flatMap((root) => productionSources(root))
      .filter((file) => readFileSync(file, "utf8").includes(MARKER))
      .map((file) => file.slice(APPS_ROOT.length + 1));
    expect(offenders).toEqual([]);
  });
});
