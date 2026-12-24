// Vigilancia del json-file de un contenedor (E-5, segunda parte). Ver scripts/json-log-watch.spec.mjs y
// persistent-logs-dump.md §20.6 para el supuesto de volumen y el presupuesto.
//
// Uso (CLI):  node json-log-watch.mjs <estado.json> <logpath> <max-size-bytes> <alerta-%> <presupuesto-bytes-hora>
//   · lee el fichero activo <logpath> y los rotados <logpath>.1, .2, … (json-file de Docker);
//   · compara con la muestra anterior guardada en <estado.json> y guarda la nueva;
//   · imprime una línea por alerta. Códigos de salida: 0 sin alertas, 3 con alertas, 2 uso incorrecto.
// Nunca imprime contenido de los logs.
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const MB = 1024 * 1024;
const HOUR_MS = 3600 * 1000;

// Mide el activo y los rotados. «total» es la suma de bytes de todos (activo + rotados): crece con la escritura y no
// cambia al rotar, así que la tasa se calcula sobre «total».
export function readSample(logpath) {
  const active = statSync(logpath).size;
  let rotated = 0;
  let total = active;
  for (let n = 1; ; n++) {
    let size;
    try {
      size = statSync(`${logpath}.${n}`).size;
    } catch (err) {
      if (err.code === "ENOENT") break;
      throw err;
    }
    rotated++;
    total += size;
  }
  return { active, rotated, total };
}

const mb = (bytes) => (bytes / MB).toFixed(1);

// Evalúa una muestra frente a la anterior. Pura: sin E/S.
export function evaluate({ now, maxSizeBytes, alertPct, budgetBytesPerHour, sample, prev }) {
  const alerts = [];
  const total = sample.total ?? sample.active;
  let ratePerHour = null;

  if (sample.active * 100 >= maxSizeBytes * alertPct) {
    const pct = Math.floor((sample.active / maxSizeBytes) * 100);
    alerts.push(`fichero activo al ${pct}% del límite (${mb(sample.active)} de ${mb(maxSizeBytes)} MB)`);
  }

  if (prev) {
    const elapsed = now - prev.at;
    const prevTotal = prev.total ?? prev.active;
    if (elapsed > 0) {
      ratePerHour = ((total - prevTotal) * HOUR_MS) / elapsed;
      if (ratePerHour > budgetBytesPerHour) {
        alerts.push(`tasa ${mb(ratePerHour)} MB/h > presupuesto ${mb(budgetBytesPerHour)} MB/h`);
      }
    }
    if (sample.rotated > prev.rotated) {
      alerts.push("rotó entre muestras: el volumen superó el tamaño del json-file antes del volcado");
    }
    if (sample.rotated < prev.rotated) {
      alerts.push("se borraron ficheros rotados entre muestras (posible pérdida antes del volcado)");
    }
  }

  return {
    alerts,
    ratePerHour,
    state: { at: now, active: sample.active, rotated: sample.rotated, total },
  };
}

function readState(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return {};
    throw err;
  }
}

function main(argv) {
  const [statePath, logpath, maxRaw, pctRaw, budgetRaw] = argv;
  const numbers = [maxRaw, pctRaw, budgetRaw].map(Number);
  if (!statePath || !logpath || numbers.some((n) => !Number.isFinite(n) || n <= 0)) {
    process.stderr.write("uso: json-log-watch.mjs <estado.json> <logpath> <max-size-bytes> <alerta-%> <presupuesto-bytes-hora>\n");
    return 2;
  }
  const [maxSizeBytes, alertPct, budgetBytesPerHour] = numbers;
  const states = readState(statePath);
  const result = evaluate({
    now: Date.now(),
    maxSizeBytes,
    alertPct,
    budgetBytesPerHour,
    sample: readSample(logpath),
    prev: states[logpath] ?? null,
  });
  states[logpath] = result.state;
  writeFileSync(statePath, `${JSON.stringify(states, null, 2)}\n`);
  for (const a of result.alerts) process.stdout.write(`ALERTA json-file ${logpath}: ${a}\n`);
  return result.alerts.length > 0 ? 3 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exitCode = main(process.argv.slice(2));
}
