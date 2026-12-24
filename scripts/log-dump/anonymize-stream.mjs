// Filtro de flujo para el error_log de nginx: lee líneas de stdin, aplica anonymizeLine y escribe el resultado.
//   node anonymize-stream.mjs            → salida por stdout (pruebas y uso con redirección)
//   node anonymize-stream.mjs <fichero>  → añade a <fichero>; si el fichero se ha movido o borrado (rotación de
//                                          recreate-cycle.sh), comprueba el inodo antes de cada línea y reabre.
// Fallo cerrado: ante una línea no UTF-8, una línea sin fin demasiado larga o un error de escritura, sale con
// código 1 sin haber escrito nada de esa línea. Nunca imprime el contenido de la línea (ni en stderr).
import { open, stat } from "node:fs/promises";
import { anonymizeLine } from "./anonymize-ip.mjs";

const MAX_LINE_BYTES = 65536;
const NEWLINE = 0x0a;
const FILE_MODE = 0o640;
const decoder = new TextDecoder("utf-8", { fatal: true });

function stdoutSink() {
  return {
    write: (text) =>
      new Promise((resolve, reject) => {
        process.stdout.write(text, (err) => (err ? reject(err) : resolve()));
      }),
  };
}

// Escribe en <path> en modo append. Antes de cada escritura compara el inodo de <path> con el del descriptor:
// si no coinciden (fichero movido o borrado), cierra el descriptor y abre el fichero nuevo.
function fileSink(path) {
  let handle = null;
  let ino = null;
  const reopen = async () => {
    if (handle !== null) await handle.close();
    handle = await open(path, "a", FILE_MODE);
    ino = (await handle.stat()).ino;
  };
  return {
    write: async (text) => {
      const current = await stat(path).catch((err) => (err.code === "ENOENT" ? null : Promise.reject(err)));
      if (handle === null || current === null || current.ino !== ino) await reopen();
      await handle.write(text);
    },
  };
}

async function main() {
  const sink = process.argv[2] ? fileSink(process.argv[2]) : stdoutSink();
  let pending = Buffer.alloc(0);
  for await (const chunk of process.stdin) {
    pending = Buffer.concat([pending, chunk]);
    let nl = pending.indexOf(NEWLINE);
    while (nl !== -1) {
      const line = decoder.decode(pending.subarray(0, nl));
      pending = pending.subarray(nl + 1);
      await sink.write(`${anonymizeLine(line)}\n`);
      nl = pending.indexOf(NEWLINE);
    }
    if (pending.length > MAX_LINE_BYTES) throw new Error("línea sin fin demasiado larga");
  }
  if (pending.length > 0) await sink.write(anonymizeLine(decoder.decode(pending)));
}

main().catch((err) => {
  process.stderr.write(`anonymize-stream: ${err.name}: filtro detenido, nada sin filtrar\n`);
  process.exitCode = 1;
});
