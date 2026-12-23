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

// Aproximación: se comparan las dos últimas etiquetas de la página (sin lista de sufijos públicos).
function registrableApproximation(host: string): string {
  const labels = host.split(".");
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
  if (isSameOrSubdomain(sdkHost, registrableApproximation(pageHost))) {
    return "first_party_custom_domain";
  }
  return "other";
}
