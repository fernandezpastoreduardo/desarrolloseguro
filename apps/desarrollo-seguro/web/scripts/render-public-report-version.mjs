// Uso: node scripts/render-public-report-version.mjs <informe.json> <marcas.json> <salida.html>
// Spec: agentic-guidelines/desarrollo-seguro/public-audit-finding-rectification-procedure.md.
// Requiere core compilado. Escribe el texto público completo de una versión para archivarlo al rectificar.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const [reportPath, marksPath, outputPath] = process.argv.slice(2);
if (!reportPath || !marksPath || !outputPath) throw new Error("usage: <report.json> <marks.json> <output.html>");

const readJson = async (path) => JSON.parse(await readFile(resolve(path), "utf8"));
const server = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: "custom",
  logLevel: "error",
});
try {
  const { renderPublicReportVersion } = await server.ssrLoadModule(
    "/src/public-audit-v2/report/render-public-report-version.tsx",
  );
  const html = renderPublicReportVersion(await readJson(reportPath), await readJson(marksPath));
  await writeFile(resolve(outputPath), html, { encoding: "utf8", flag: "wx" });
} finally {
  await server.close();
}
