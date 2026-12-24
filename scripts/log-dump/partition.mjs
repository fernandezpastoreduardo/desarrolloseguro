// M3: marca temporal RFC 3339 UTC de Docker y día UTC del fichero diario (persistent-logs-dump.md §3.2, §8).
// Docker recorta los ceros finales de los nanosegundos, así que la marca se normaliza a 9 decimales antes de comparar.
const TS = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?Z$/u;

/** Devuelve la marca normalizada `YYYY-MM-DDTHH:MM:SS.nnnnnnnnnZ` o null si no es RFC 3339 UTC. */
export function normalizeTs(ts) {
  const m = TS.exec(ts);
  if (!m) return null;
  const frac = (m[5] ?? "").padEnd(9, "0");
  return `${m[1]}T${m[2]}:${m[3]}:${m[4]}.${frac}Z`;
}

/** Día UTC (YYYY-MM-DD) al que pertenece la marca, o null. */
export function utcDayOf(ts) {
  const n = normalizeTs(ts);
  return n === null ? null : n.slice(0, 10);
}
