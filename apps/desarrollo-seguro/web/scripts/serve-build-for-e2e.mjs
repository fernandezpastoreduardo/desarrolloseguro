// Sirve `dist` (el BUILD de web) con la Content-Security-Policy que genera la compilación, por HTTPS en
// loopback, para el recorrido e2e contra build (playwright.build.config.ts). No compila: `dist` debe existir.
// Sin `nginx-security-headers.conf` la política no existiría y la prueba pasaría sin probar nada: falla.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseE2ePort } from "./e2e-port.mjs";
import { lighthouseApiFixtures } from "../../../../scripts/lighthouse-api-fixtures.mjs";
import {
  createLighthouseStaticServer,
  readGeneratedContentSecurityPolicy,
} from "../../../../scripts/lighthouse-static-server.mjs";

const webDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDirectory = join(webDirectory, "dist");
const port = parseE2ePort(process.env.DS_E2E_PORT);
if (port === null) throw new Error("e2e_build_port_missing");
if (readGeneratedContentSecurityPolicy(distDirectory) === undefined) {
  throw new Error("e2e_build_csp_missing: ejecuta antes la compilación de web");
}

const artifactDirectory = mkdtempSync(join(tmpdir(), "ds-build-e2e-"));
const keyPath = join(artifactDirectory, "localhost.key");
const certificatePath = join(artifactDirectory, "localhost.crt");
// El progreso de openssl va a stdout del servidor, que Playwright muestra; solo se conserva stderr.
execFileSync("openssl", [
  "req", "-x509", "-newkey", "rsa:2048", "-nodes",
  "-keyout", keyPath,
  "-out", certificatePath,
  "-subj", "/CN=127.0.0.1",
  "-addext", "subjectAltName=IP:127.0.0.1,DNS:localhost",
  "-days", "1",
], { stdio: ["ignore", "ignore", "pipe"] });

const server = createLighthouseStaticServer({
  distDirectory,
  key: readFileSync(keyPath),
  cert: readFileSync(certificatePath),
  apiFixtures: lighthouseApiFixtures(),
});

function stop() {
  server.close();
  rmSync(artifactDirectory, { recursive: true, force: true });
  process.exit(0);
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(`e2e contra build: https://127.0.0.1:${port}\n`);
});
