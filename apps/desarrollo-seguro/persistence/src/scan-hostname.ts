import { normalizeHostname } from "@desarrolloseguro/core";

// Mismo validador que la API V1 (normalizeRequestHostname -> normalizeHostname
// de core). El almacén solo acepta hosts ya canónicos: si normalizar falla o
// cambia la entrada (mayúsculas, punto final, espacios, IP, IDN...), rechaza.
export const SCAN_HOSTNAME_ERROR_CODES = ["scan_hostname_not_canonical"] as const;

export type ScanHostnameErrorCode = (typeof SCAN_HOSTNAME_ERROR_CODES)[number];

// El mensaje es el código: el host nunca se imprime en errores.
export class ScanHostnameError extends Error {
  constructor(readonly code: ScanHostnameErrorCode) {
    super(code);
    this.name = "ScanHostnameError";
  }
}

export function assertCanonicalScanHostname(input: unknown): string {
  let canonical: string;
  try {
    canonical = normalizeHostname(input);
  } catch {
    throw new ScanHostnameError("scan_hostname_not_canonical");
  }
  if (canonical !== input) {
    throw new ScanHostnameError("scan_hostname_not_canonical");
  }
  return canonical;
}
