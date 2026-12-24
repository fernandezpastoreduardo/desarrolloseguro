import { describe, expect, it } from "vitest";

// Los colores del informe V2 salen de var(--ds-*); solo los archivos de definición de tokens pueden fijar valores.
// Este paquete no declara tipos de Node: se tipa a mano lo mínimo de node:fs y se lee en disco, porque Vitest
// sustituye las hojas de estilo importadas (también con ?raw) por una cadena vacía.
interface NodeFs {
  readdirSync(path: string, options: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
  readFileSync(path: string, encoding: "utf8"): string;
}
const nodeFs = "node:fs";
const fs = (await import(/* @vite-ignore */ nodeFs)) as NodeFs;

// Vitest se ejecuta desde apps/desarrollo-seguro/web.
const ROOT = "src/public-audit-v2/";
const TOKEN_DEFINITION_FILES = new Set(["styles/_report-tokens.scss"]);
const HEX_COLOR = /#[0-9a-fA-F]{3,8}\b/g;

function scssFiles(directory: string, prefix = ""): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relative = prefix + entry.name;
    if (entry.isDirectory()) return scssFiles(directory + entry.name + "/", relative + "/");
    return entry.name.endsWith(".scss") ? [relative] : [];
  });
}

/** Quita comentarios y las interpolaciones `#{…}` de Sass, que no son colores. */
function withoutCommentsAndInterpolation(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").replace(/#\{[^}]*\}/g, "");
}

describe("SCSS de public-audit-v2: sin colores hexadecimales literales", () => {
  const watched = scssFiles(ROOT).filter((path) => !TOKEN_DEFINITION_FILES.has(path));

  it("encuentra los archivos que debe vigilar", () => {
    expect(watched.length).toBeGreaterThan(5);
  });

  it.each(watched)("%s usa solo tokens", (path) => {
    const source = fs.readFileSync(ROOT + path, "utf8");
    expect(source.length).toBeGreaterThan(0);
    expect(withoutCommentsAndInterpolation(source).match(HEX_COLOR) ?? []).toEqual([]);
  });

  // Spec §4.3.1: ese tono no se redefine en claro y como texto no se lee sobre crema.
  it.each(watched)("%s no usa --ds-status-fail-ink como color de texto", (path) => {
    expect(fs.readFileSync(ROOT + path, "utf8")).not.toMatch(/(?<![-\w])color:\s*var\(--ds-status-fail-ink\)/);
  });

  it("detecta un literal si reaparece", () => {
    expect(withoutCommentsAndInterpolation(".x { color: #9c2414; }").match(HEX_COLOR)).toEqual(["#9c2414"]);
  });
});
