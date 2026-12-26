/**
 * Qué se puede afirmar que NO había al enviar algo antes de elegir: cookies del proveedor de destino y el identificador
 * guardado. Ante la duda (proveedor no identificado, almacenamiento ilegible) no se afirma nada.
 */
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

export type PublicAuditV2BeforeChoiceAbsence = {
  storageRead: boolean;
  /** `true` también cuando no se puede saber. */
  mayHaveCookiesFor: (hostname: string) => boolean;
};

export function beforeChoiceAbsence(
  cookies: readonly { name: string; domain: string }[],
  siteHostname: string,
  storageRead: boolean,
): PublicAuditV2BeforeChoiceAbsence {
  const { classifier } = createDefaultPublicAuditTrackerCatalogV2();
  const domains = cookies.map(({ domain }) => domain.replace(/^\./u, ""));
  const providers = new Set(cookies.map(({ name }, index) =>
    classifier.classifyTrackerCookie(name, domains[index]!, siteHostname).providerId));
  return {
    storageRead,
    mayHaveCookiesFor: (hostname) => {
      const found = classifier.classifyTrackerHost(hostname);
      return !found.recognized || found.providerId === null || providers.has(found.providerId) ||
        domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`) || domain.endsWith(`.${hostname}`));
    },
  };
}
