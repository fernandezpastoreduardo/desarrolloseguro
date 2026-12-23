// Clasificación del host del SDK de Didomi frente al host de la página
// (especificación: didomi-procedure-custom-domains-v1.md, sección 2).

export type DidomiSdkOriginKind = "didomi_host" | "first_party_custom_domain" | "other" | "unknown";

const DIDOMI_HOST_SUFFIX = "didomi.io";

function normalizeHost(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim().toLowerCase().replace(/\.$/u, "");
  return trimmed.length > 0 ? trimmed : undefined;
}

function isSameOrSubdomain(host: string, parent: string): boolean {
  return host === parent || host.endsWith(`.${parent}`);
}

// Segundas etiquetas habituales bajo un ccTLD de dos letras (co.uk, com.au, gob.es…).
// No es un PSL completo: solo cubre estos sufijos de dos etiquetas; el resto usa las dos últimas.
const SECOND_LEVEL_LABELS = new Set(["co", "com", "org", "net", "gov", "edu", "ac", "gob", "nom", "or", "ne", "go"]);

function isIpLiteral(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/u.test(host) || host.includes(":");
}

// Aproximación del dominio base de la página. Devuelve undefined si el host es un sufijo público
// de dos etiquetas (p. ej. "co.uk"): en ese caso no hay base registrable que comparar.
function registrableApproximation(host: string): string | undefined {
  // Una IP no tiene dominio base: solo coincide con ella misma (no con «0.1» de «5.0.0.1»).
  if (isIpLiteral(host)) {
    return host;
  }
  const labels = host.split(".");
  const last = labels[labels.length - 1] ?? "";
  const secondLast = labels[labels.length - 2] ?? "";
  const twoLetterCcTld = /^[a-z]{2}$/u.test(last);
  const twoLabelSuffix = twoLetterCcTld && SECOND_LEVEL_LABELS.has(secondLast);

  if (twoLabelSuffix) {
    if (labels.length < 3) {
      return undefined;
    }
    return labels.slice(-3).join(".");
  }
  return labels.slice(-2).join(".");
}

export function classifyDidomiSdkOrigin(input: {
  readonly sdkHost: string | undefined;
  readonly pageHost: string | undefined;
}): DidomiSdkOriginKind {
  const sdkHost = normalizeHost(input.sdkHost);
  const pageHost = normalizeHost(input.pageHost);

  if (sdkHost === undefined || pageHost === undefined) {
    return "unknown";
  }
  if (isSameOrSubdomain(sdkHost, DIDOMI_HOST_SUFFIX)) {
    return "didomi_host";
  }
  const base = registrableApproximation(pageHost);
  if (base !== undefined && isSameOrSubdomain(sdkHost, base)) {
    return "first_party_custom_domain";
  }
  return "other";
}
