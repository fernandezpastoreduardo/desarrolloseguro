// Envoltorio de Vitest para los scripts de test de paquetes (git-hooks.md, reglas 23-25).
// Uso desde apps/desarrollo-seguro/<paquete>: node ../../../scripts/vitest-run-with-retry.mjs run [args]
// Ejecuta el binario local node_modules/.bin/vitest. Si falla solo por timeouts puros, repite cada
// fichero afectado en aislado una vez. La política está en test-retry-policy.mjs.

import { spawn } from "node:child_process";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decideIsolatedRetries } from "./test-retry-policy.mjs";
import { RETRY_LOG_ENV, appendRetryRecord } from "./test-retry-log.mjs";

// Ejecuta Vitest mostrando su salida en vivo y devuelve el código de salida y la salida completa.
function runVitest(cwd, args) {
  return new Promise((resolve) => {
    const child = spawn(join(cwd, "node_modules", ".bin", "vitest"), args, {
      cwd,
      stdio: ["inherit", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => {
      process.stdout.write(chunk);
      output += chunk;
    });
    child.stderr.on("data", (chunk) => {
      process.stderr.write(chunk);
      output += chunk;
    });
    child.on("error", (error) => {
      output += `${error.message}\n`;
      resolve({ status: 1, output });
    });
    child.on("close", (code) => resolve({ status: code ?? 1, output }));
  });
}

// Devuelve el código de salida del paquete. logPath, si existe, recibe cada repetición aprobada.
export async function runVitestWithRetry({ cwd, args, logPath = process.env[RETRY_LOG_ENV] }) {
  const first = await runVitest(cwd, args);
  if (first.status === 0) return 0;

  const decision = decideIsolatedRetries(first.output);
  if (decision.blocked) {
    process.stdout.write(`vitest-retry: no se repite (${decision.reason}).\n`);
    return first.status;
  }
  process.stdout.write(`vitest-retry: ${decision.reason}; se repite cada fichero en aislado una vez.\n`);

  let status = 0;
  for (const file of decision.retry) {
    const isolated = await runVitest(cwd, ["run", file]);
    if (isolated.status === 0) {
      process.stdout.write(`repetido en aislado: ${file}: pasó\n`);
      if (logPath !== undefined && logPath !== "") {
        appendRetryRecord(logPath, { file, package: basename(cwd), result: "passed" });
      }
    } else {
      process.stdout.write(`repetido en aislado: ${file}: falló\n`);
      status = isolated.status;
    }
  }
  return status;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runVitestWithRetry({ cwd: process.cwd(), args: process.argv.slice(2) }).then((status) => {
    process.exitCode = status;
  });
}
