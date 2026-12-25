import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Plugin } from "vite";
import { buildBootScript, type BootChunk, type BootModule } from "./boot-script.js";

const PORTAL_FACADE = "public-scan-portal/public-scan-portal.tsx";
const REPORT_FACADE = "public-audit-v2/report/public-audit-report-chunk.ts";
const HTML_FILE = "index.html";
const ENTRY_TAG = /<script\b(?=[^>]*\btype="module")[^>]*\bsrc="([^"]+)"[^>]*><\/script>/u;

type BundleChunk = {
  type: "chunk";
  fileName: string;
  code: string;
  facadeModuleId: string | null;
  moduleIds?: readonly string[];
  isEntry: boolean;
  isDynamicEntry: boolean;
  viteMetadata?: { importedCss: Set<string> };
};
type BundleItem = BundleChunk | { type: "asset" };

function isChunk(item: BundleItem): item is BundleChunk {
  return item.type === "chunk";
}

function integrityOf(code: string): string {
  return `sha256-${createHash("sha256").update(code).digest("base64")}`;
}

function bootModule(chunk: BundleChunk, base: string): BootModule {
  return { script: `${base}${chunk.fileName}`, integrity: integrityOf(chunk.code) };
}

function find(chunks: BundleChunk[], match: (chunk: BundleChunk) => boolean, name: string): BundleChunk {
  const chunk = chunks.find(match);
  if (chunk === undefined) throw new Error(`boot_plugin_chunk_missing:${name}`);
  return chunk;
}

// Rollup deja  a null cuando otro paquete diferido importa módulos de este (el de los bloques del
// informe usa los del informe): entonces se reconoce por los módulos que contiene.
function holds(chunk: BundleChunk, facade: string): boolean {
  return chunk.facadeModuleId?.endsWith(facade) === true || (chunk.moduleIds?.some((id) => id.endsWith(facade)) ?? false);
}

function bootChunk(chunks: BundleChunk[], facade: string, base: string): BootChunk {
  const chunk = find(chunks, (candidate) => candidate.isDynamicEntry && holds(candidate, facade), facade);
  return { ...bootModule(chunk, base), styles: [...(chunk.viteMetadata?.importedCss ?? [])].map((name) => `${base}${name}`) };
}

// Tras escribir el paquete: genera el guion de arranque con los nombres con hash y las integridades
// reales y lo coloca en el index.html en lugar de la etiqueta del módulo de entrada. Después,
// build-public-site-assets le calcula la integridad y añade su hash a la CSP, igual que a theme.js.
export function spaBoot(): Plugin {
  let base = "/";
  return {
    name: "ds-spa-boot",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    async writeBundle(options, bundle) {
      if (options.dir === undefined) throw new Error("boot_plugin_output_directory_missing");
      const chunks = Object.values(bundle as Record<string, BundleItem>).filter(isChunk);
      const entry = find(chunks, (candidate) => candidate.isEntry, "entry");
      const script = buildBootScript({
        entry: bootModule(entry, base),
        portal: bootChunk(chunks, PORTAL_FACADE, base),
        report: bootChunk(chunks, REPORT_FACADE, base),
      });
      const fileName = `assets/boot-${createHash("sha256").update(script).digest("hex").slice(0, 8)}.js`;
      await writeFile(join(options.dir, fileName), script);
      const htmlPath = join(options.dir, HTML_FILE);
      const html = await readFile(htmlPath, "utf8");
      const tag = html.match(ENTRY_TAG);
      if (tag === null || tag[1] !== `${base}${entry.fileName}`) throw new Error("boot_plugin_entry_tag_missing");
      await writeFile(htmlPath, html.replace(ENTRY_TAG, `<script src="${base}${fileName}"></script>`));
    },
  };
}
