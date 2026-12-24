import { readdir, readFile, stat } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// Política de paquetes de la aplicación (href-https-defense.md, lighthouse-laboratory.md): la defensa de
// enlaces https se comparte desde el paquete de entrada. Si Rollup vuelve a emitirla como chunk aparte
// (https-url-*.js, 141 B) se añade una petición a la cadena crítica del informe, así que el build falla.
export const MIN_CHUNK_BYTES = 1024;
const HTTPS_SCHEME_LITERAL = '"https:"';

export async function findTinySafeUrlChunks(assetsDirectory) {
  const names = (await readdir(assetsDirectory)).filter((name) => name.endsWith(".js"));
  const offenders = [];
  for (const name of names) {
    const path = join(assetsDirectory, name);
    const { size } = await stat(path);
    if (size >= MIN_CHUNK_BYTES) continue;
    if ((await readFile(path, "utf8")).includes(HTTPS_SCHEME_LITERAL)) offenders.push({ name, size });
  }
  return offenders;
}

async function main() {
  const scriptDirectory = dirname(fileURLToPath(import.meta.url));
  const assetsDirectory = resolve(process.argv[2] ?? join(scriptDirectory, "../dist/assets"));
  const offenders = await findTinySafeUrlChunks(assetsDirectory);
  if (offenders.length > 0) {
    const list = offenders.map(({ name, size }) => `${name} (${size} B)`).join(", ");
    console.error(`app_chunk_policy_violation: chunk de safe-url menor de ${MIN_CHUNK_BYTES} B: ${list}. Mover el helper a un módulo del paquete de entrada.`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
