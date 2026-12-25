import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spaBoot } from "./boot-plugin.js";

type Hooks = {
  configResolved: (config: { base: string }) => void;
  writeBundle: (options: { dir?: string }, bundle: Record<string, unknown>) => Promise<void>;
};

const ENTRY_TAG = '<script type="module" crossorigin src="/app/assets/index-x.js"></script>';
const HTML = `<!doctype html><html><head>
    <script src="/desarrollo-seguro/theme.js"></script>
    ${ENTRY_TAG}
    <link rel="stylesheet" crossorigin href="/app/assets/index-x.css">
  </head><body></body></html>`;

function sri(code: string): string {
  return `sha256-${createHash("sha256").update(code).digest("base64")}`;
}

function chunk(fileName: string, code: string, extra: Record<string, unknown>) {
  return { type: "chunk", fileName, code, facadeModuleId: null, isEntry: false, isDynamicEntry: false, ...extra };
}

const BUNDLE = {
  "assets/index-x.js": chunk("assets/index-x.js", "entry code", { isEntry: true }),
  "assets/portal-a1.js": chunk("assets/portal-a1.js", "portal code", {
    isDynamicEntry: true,
    facadeModuleId: "/w/src/public-scan-portal/public-scan-portal.tsx",
    viteMetadata: { importedCss: new Set(["assets/portal-a1.css"]) },
  }),
  "assets/report-b2.js": chunk("assets/report-b2.js", "report code", {
    isDynamicEntry: true,
    facadeModuleId: "/w/src/public-audit-v2/report/public-audit-report-chunk.ts",
    viteMetadata: { importedCss: new Set() },
  }),
};

describe("spaBoot", () => {
  let directory: string;
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "ds-spa-boot-"));
    await mkdir(join(directory, "assets"));
    await writeFile(join(directory, "index.html"), HTML);
  });
  afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

  function plugin(): Hooks {
    const hooks = spaBoot() as unknown as Hooks;
    hooks.configResolved({ base: "/app/" });
    return hooks;
  }

  it("escribe el guion de arranque con nombres e integridades reales y sustituye la etiqueta del módulo", async () => {
    await plugin().writeBundle({ dir: directory }, BUNDLE);
    const [file] = (await readdir(join(directory, "assets"))).filter((name) => name.startsWith("boot-"));
    expect(file).toMatch(/^boot-[0-9a-f]{8}\.js$/);
    const script = await readFile(join(directory, "assets", file!), "utf8");
    expect(script).toContain(`"entry":{"script":"/app/assets/index-x.js","integrity":"${sri("entry code")}"}`);
    expect(script).toContain(`"portal":{"script":"/app/assets/portal-a1.js","integrity":"${sri("portal code")}","styles":["/app/assets/portal-a1.css"]}`);
    expect(script).toContain(`"report":{"script":"/app/assets/report-b2.js","integrity":"${sri("report code")}","styles":[]}`);
    const html = await readFile(join(directory, "index.html"), "utf8");
    expect(html).not.toContain('type="module"');
    expect(html).toContain(`<script src="/app/assets/${file}"></script>`);
    expect(html.indexOf("theme.js")).toBeLessThan(html.indexOf(file!));
    expect(html).toContain('<link rel="stylesheet" crossorigin href="/app/assets/index-x.css">');
  });

  it("reconoce el paquete del informe sin fachada cuando otro paquete diferido importa sus módulos", async () => {
    const report = { ...BUNDLE["assets/report-b2.js"], facadeModuleId: null, moduleIds: [BUNDLE["assets/report-b2.js"].facadeModuleId] };
    await plugin().writeBundle({ dir: directory }, { ...BUNDLE, "assets/report-b2.js": report });
    const [file] = (await readdir(join(directory, "assets"))).filter((name) => name.startsWith("boot-"));
    expect(await readFile(join(directory, "assets", file!), "utf8")).toContain("/app/assets/report-b2.js");
  });

  it("falla si falta un paquete diferido en lugar de dejar la ruta sin arranque", async () => {
    const incomplete: Record<string, unknown> = { ...BUNDLE };
    delete incomplete["assets/report-b2.js"];
    await expect(plugin().writeBundle({ dir: directory }, incomplete)).rejects.toThrow("boot_plugin_chunk_missing");
  });

  it("falla si el index.html no referencia el módulo de entrada esperado", async () => {
    await writeFile(join(directory, "index.html"), HTML.replace("index-x.js", "otro.js"));
    await expect(plugin().writeBundle({ dir: directory }, BUNDLE)).rejects.toThrow("boot_plugin_entry_tag_missing");
  });

  it("falla sin directorio de salida", async () => {
    await expect(plugin().writeBundle({}, BUNDLE)).rejects.toThrow("boot_plugin_output_directory_missing");
  });
});
