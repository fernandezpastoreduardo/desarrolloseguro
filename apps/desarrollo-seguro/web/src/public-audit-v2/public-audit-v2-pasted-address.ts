/**
 * Reduce una dirección web pegada en la entrada a su nombre de host. No valida: el resultado pasa por la política
 * canónica (core/hostname-policy). Lo que no se sabe reducir se devuelve tal cual para que la política lo rechace.
 */
const WEB_SCHEME = /^https?:\/\//iu;
const AUTHORITY_END = /[/?#]/u;
const NUMERIC_PORT = /^([^:]+):(\d{1,5})$/u;
const MAX_PORT = 65_535;

export function hostnameFromPastedAddress(input: string): string {
  const address = input.trim();
  const authority = address.replace(WEB_SCHEME, "").split(AUTHORITY_END, 1)[0]!;
  // Credenciales y espacios no se recortan: descartarlos convertiría una entrada rechazada en otra admitida.
  if (authority.includes("@") || /\s/u.test(authority)) return address;
  const port = NUMERIC_PORT.exec(authority);
  return port !== null && Number(port[2]) <= MAX_PORT ? port[1]! : authority;
}
