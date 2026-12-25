/**
 * Material sintético para las pruebas de Transparencia: una copia de lista con la forma de la que carga un sitio, con
 * textos distintivos que no pueden aparecer en ninguna salida, y una cadena TC mínima. No es la lista real.
 */
const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Cadena TCF con los proveedores `ids` en el segmento disclosedVendors (bitfield). */
export function transparencyTestTcString(ids: readonly number[]): string {
  const bits: number[] = [];
  const write = (value: number, width: number): void => {
    for (let shift = width - 1; shift >= 0; shift -= 1) bits.push(Math.floor(value / 2 ** shift) % 2);
  };
  const segment = (): string => {
    while (bits.length % 6 !== 0) bits.push(0);
    let output = "";
    for (let at = 0; at < bits.length; at += 6) output += BASE64URL.charAt(parseInt(bits.slice(at, at + 6).join(""), 2));
    bits.length = 0;
    return output;
  };
  // Núcleo: versión, fechas, CMP, idioma «es», versión de lista, política, específico del servicio, sin consentimientos.
  for (const [value, width] of [[2, 6], [1, 36], [1, 36], [10, 12], [3, 12], [2, 6], [4, 6], [18, 6], [120, 12], [4, 6], [1, 1],
    [0, 1], [0, 12], [0, 24], [0, 24], [0, 1], [4, 6], [18, 6], [0, 16], [0, 1], [0, 16], [0, 1], [0, 12]] as const) write(value, width);
  const core = segment();
  const maximum = Math.max(0, ...ids);
  write(1, 3);
  write(maximum, 16);
  write(0, 1);
  for (let id = 1; id <= maximum; id += 1) write(ids.includes(id) ? 1 : 0, 1);
  return `${core}.${segment()}`;
}

export const TRANSPARENCY_LIST_MARKERS = [
  "Socio Secreto", "politica-secreta.example", "Finalidad Secreta", "987654321", "vendorListVersion",
] as const;

export function transparencyTestVendorList(): Record<string, unknown> {
  const vendor = (id: number, changes: Record<string, unknown>) => ({
    id, name: `Socio Secreto ${id}`, policyUrl: "https://politica-secreta.example/p", purposes: [1], legIntPurposes: [],
    specialPurposes: [], features: [], specialFeatures: [], dataDeclaration: [1], ...changes,
  });
  return {
    gvlSpecificationVersion: 3,
    vendorListVersion: 987654321,
    purposes: { 1: { id: 1, name: "Finalidad Secreta" } },
    vendors: {
      755: vendor(755, { dataDeclaration: [1, 6], features: [2] }),
      756: vendor(756, { purposes: [], specialFeatures: [2] }),
      // No presentado por el sitio: no cuenta.
      757: vendor(757, { dataDeclaration: [9] }),
    },
  };
}
