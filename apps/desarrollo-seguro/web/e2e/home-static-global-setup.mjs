// Publica la home estática (con su CSP y scripts reales) en test-results/home-e2e antes de las pruebas.
// Vite solo sirve /app/; el spec home-scan-form responde la home desde este directorio.
import { rm } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { buildPublicSiteAssets } from "../scripts/build-public-site-assets.mjs";

export default async function globalSetup() {
  const outputDirectory = fileURLToPath(new URL("../test-results/home-e2e/", import.meta.url));
  await rm(outputDirectory, { recursive: true, force: true });
  await buildPublicSiteAssets(outputDirectory);
}
