// Dictamen 32 (abogado): truncado de IP en cada línea ANTES de escribirla a disco. IPv4: último octeto a 0.
// IPv6: solo los tres primeros grupos (/48). Filtro puro: sin E/S, sin dependencias. Una línea sin IP no cambia.
// Regla de fallo: si un candidato IPv6 no se puede interpretar, se sustituye por «::» (nunca se deja tal cual).
// IPv4 seguida de «.» y dígito es parte de una cadena mayor (no es IP final): «(?!\.?\d)» lo distingue del punto final.
const IPV4 = /(?<![\d.])((?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?!\.?\d)/gu;
// Un candidato IPv6 no puede seguir a «.dígito»: así «::ffff:203.0.113.45» lo cubre la regla IPv4.
const IPV6 = /(?<![0-9A-Za-z:])((?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4})(?![0-9A-Za-z:])(?!\.\d)/gu;
const GROUP = /^[0-9A-Fa-f]{1,4}$/u;

// Expande un IPv6 a sus ocho grupos. Devuelve null si la forma no es válida.
function expandIpv6(candidate) {
  const halves = candidate.split("::");
  if (halves.length > 2) return null;
  const split = (s) => (s === "" ? [] : s.split(":"));
  if (halves.length === 1) {
    const groups = candidate.split(":");
    return groups.length === 8 ? groups : null;
  }
  const head = split(halves[0]);
  const tail = split(halves[1]);
  const missing = 8 - head.length - tail.length;
  if (missing < 1) return null;
  return [...head, ...Array(missing).fill("0"), ...tail];
}

// Solo se considera IPv6 lo que tiene «::» o son ocho grupos: así no se tocan las horas («10:00:00»).
function truncateIpv6(candidate) {
  if (!candidate.includes("::") && candidate.split(":").length !== 8) return candidate;
  const groups = expandIpv6(candidate);
  if (groups === null || !groups.every((g) => GROUP.test(g))) return "::";
  return `${groups.slice(0, 3).join(":")}::`;
}

export function anonymizeLine(line) {
  return line
    .replace(IPV6, (m) => truncateIpv6(m))
    .replace(IPV4, (m) => m.replace(/\.\d{1,3}$/u, ".0"));
}
