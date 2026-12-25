import { isIPv6 } from "node:net";

/** Grupos de 16 bits que identifican a un abonado IPv6: el /64, la asignación mínima habitual. */
const IPV6_SUBSCRIBER_GROUPS = 4;

/**
 * Clave de origen del límite de ritmo. Contar cada dirección IPv6 por separado dejaba que un solo equipo, rotando
 * direcciones de su /64, no llegara nunca al límite. Una IPv4 mapeada (`::ffff:a.b.c.d`) cuenta como su IPv4.
 */
export function toRateLimitOrigin(address: string): string {
  const unzoned = address.split("%", 1)[0]!;
  if (!isIPv6(unzoned)) return address;
  const [head = "", tail] = new URL(`http://[${unzoned}]`).hostname.slice(1, -1).split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  const groups = [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right]
    .map((group) => Number.parseInt(group, 16));
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return [groups[6]! >> 8, groups[6]! & 0xff, groups[7]! >> 8, groups[7]! & 0xff].join(".");
  }
  return `${groups.slice(0, IPV6_SUBSCRIBER_GROUPS).map((group) => group.toString(16)).join(":")}::/64`;
}
