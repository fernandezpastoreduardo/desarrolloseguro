#!/usr/bin/env node
// M4: lee la salida de `docker compose logs --no-color --timestamps` por stdin, aplica M2 y M3 y escribe
// en el spool (en claro, solo RAM). Corre en un contenedor one-shot sin red. Ver persistent-logs-dump.md §3.2.
// Uso: node redact-cli.mjs --out <dir-spool>
// Salida en <out>: events-<día>.jsonl, records.tsv (día, nº), watermark (marca y hashes vistos).
// Entrada previa: <out>/prev-watermark (misma forma que watermark). Imprime solo contadores.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ALLOWED_SERVICES } from "./allowlist.mjs";
import { redactLine } from "./redact-line.mjs";
import { normalizeTs, utcDayOf } from "./partition.mjs";

const COMPOSE_PREFIX = /^(\S+)\s+\|\s(\S+)\s(.*)$/u;
const sha256 = (s) => createHash("sha256").update(s).digest("hex");

// compose 2.x antepone «<servicio>-<n>» (nombre del contenedor) al prefijo. Solo se quita el índice si el resto es un
// servicio de la allowlist; cualquier otro nombre queda igual y se descarta como ajeno.
export function serviceOf(name) {
  if (ALLOWED_SERVICES.includes(name)) return name;
  const m = /^(.+)-\d+$/u.exec(name);
  return m && ALLOWED_SERVICES.includes(m[1]) ? m[1] : name;
}

export function parseArgs(argv) {
  const i = argv.indexOf("--out");
  if (i < 0 || !argv[i + 1]) throw new Error("uso: --out <dir>");
  return { out: argv[i + 1] };
}

export function readWatermark(path) {
  if (!existsSync(path)) return { ts: null, seen: new Set() };
  const [first, ...rest] = readFileSync(path, "utf8").split("\n").filter(Boolean);
  return { ts: first ?? null, seen: new Set(rest) };
}

/**
 * Núcleo puro: recibe el texto de compose y el watermark previo; devuelve ficheros, contadores y el nuevo watermark.
 * Las líneas ya procesadas (ts anterior, o igual con hash visto) se saltan sin contarlas.
 */
export function dumpText(text, prev) {
  const counters = { dumped: 0, droppedUnknownType: 0, droppedInvalid: 0, droppedForbidden: 0 };
  const perDay = new Map();
  let maxTs = prev.ts;
  const seenAtMax = new Set();
  const lines = text.split("\n").filter((l) => l.length > 0);
  for (const raw of lines) {
    const m = COMPOSE_PREFIX.exec(raw);
    if (!m) { counters.droppedInvalid++; continue; }
    const [, rawService, rawTs, payload] = m;
    const service = serviceOf(rawService);
    const ts = normalizeTs(rawTs);
    const day = utcDayOf(rawTs);
    if (ts === null) { counters.droppedInvalid++; continue; }
    const h = sha256(raw);
    if (maxTs === null || ts > maxTs) { maxTs = ts; seenAtMax.clear(); }
    if (ts === maxTs) seenAtMax.add(h);
    if (prev.ts !== null && ts < prev.ts) continue;
    if (prev.ts !== null && ts === prev.ts && prev.seen.has(h)) continue;
    if (!ALLOWED_SERVICES.includes(service)) { counters.droppedForbidden++; continue; }
    const r = redactLine(payload, service);
    if (!r.ok) {
      if (r.reason === "unknown_type") counters.droppedUnknownType++;
      else if (r.reason === "forbidden") counters.droppedForbidden++;
      else counters.droppedInvalid++;
      continue;
    }
    counters.dumped++;
    if (!perDay.has(day)) perDay.set(day, []);
    perDay.get(day).push(JSON.stringify({ ts, service, record: r.record }));
  }
  const seen = new Set(seenAtMax);
  if (maxTs !== null && prev.ts === maxTs) for (const s of prev.seen) seen.add(s);
  return { counters, perDay, watermark: { ts: maxTs, seen } };
}

function main() {
  const { out } = parseArgs(process.argv.slice(2));
  const prev = readWatermark(join(out, "prev-watermark"));
  const text = readFileSync(0, "utf8");
  const result = dumpText(text, prev);
  const records = [];
  for (const [day, rows] of [...result.perDay].sort()) {
    writeFileSync(join(out, `events-${day}.jsonl`), rows.join("\n") + "\n", { mode: 0o600 });
    records.push(`${day}\t${rows.length}`);
  }
  writeFileSync(join(out, "records.tsv"), records.map((r) => r + "\n").join(""), { mode: 0o600 });
  const wm = [result.watermark.ts ?? "", ...[...result.watermark.seen].sort()].join("\n") + "\n";
  writeFileSync(join(out, "watermark"), wm, { mode: 0o600 });
  const c = result.counters;
  process.stdout.write(`dumped=${c.dumped} droppedUnknownType=${c.droppedUnknownType} droppedInvalid=${c.droppedInvalid} droppedForbidden=${c.droppedForbidden} files=${result.perDay.size}\n`);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main();
