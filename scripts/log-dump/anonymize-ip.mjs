// Dictamen 32 (abogado): truncado de IP en cada línea ANTES de escribirla a disco. IPv4: último octeto a 0.
// IPv6: solo los tres primeros grupos (/48). Filtro puro: sin E/S, sin dependencias. Una línea sin IP no cambia.
const IPV4 = /(?<![\d.])((?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])/gu;
const IPV6 = /(?<![0-9A-Za-z:])((?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4})(?![0-9A-Za-z:])/gu;

// Solo se considera IPv6 lo que tiene «::» o son ocho grupos: así no se tocan las horas («10:00:00»).
function truncateIpv6(candidate) {
  if (!candidate.includes("::") && candidate.split(":").length !== 8) return candidate;
  if (candidate.startsWith("::")) return "::";
  const groups = candidate.split(":").slice(0, 3);
  return `${groups.join(":")}::`;
}

export function anonymizeLine(line) {
  return line
    .replace(IPV6, (m) => truncateIpv6(m))
    .replace(IPV4, (m) => m.replace(/\.\d{1,3}$/u, ".0"));
}
