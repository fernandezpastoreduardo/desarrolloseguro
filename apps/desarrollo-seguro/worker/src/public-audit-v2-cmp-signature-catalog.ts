/**
 * Catálogo propio y versionado de firmas de CMP para el detector negativo de aviso (V2, T1). Cada entrada cita una
 * fuente oficial. Ampliarlo exige cambiar `CMP_SIGNATURE_CATALOG_VERSION` y registrar la fuente en esta entrada.
 *
 * Los identificadores DOM provienen de la documentación ya citada en
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-reject-observation.md`. No se han añadido contenedores
 * de avisos sin verificar su fuente oficial.
 */

export const CMP_SIGNATURE_CATALOG_VERSION = "2026-12-21.1";

export type CmpSignatureEntry = {
  id: string;
  name: string;
  /** Fuente oficial del proveedor donde consta el identificador DOM. */
  source: string;
  /** Identificadores DOM exactos (sin distinguir mayúsculas) que solo aparecen con el CMP desplegado. */
  domIds: readonly string[];
};

export const CMP_SIGNATURE_CATALOG: readonly CmpSignatureEntry[] = [
  {
    id: "onetrust",
    name: "OneTrust",
    source:
      "https://docs.onetrust.com/en/consent--preferences/cookie-consent/third-party-integrations-and-blocking-guidance/cookie-consent-integration-with-adobe-launch",
    domIds: ["onetrust-reject-all-handler"],
  },
  {
    id: "cookiebot",
    name: "Cookiebot",
    source:
      "https://support.cookiebot.com/hc/en-us/articles/360003921454-Can-I-build-my-own-fully-customized-cookie-consent-banner-Cookiebot-Admin",
    domIds: ["CybotCookiebotDialogBodyButtonDecline"],
  },
];

/** Devuelve los identificadores del catálogo cuyo DOM id coincide (sin distinguir mayúsculas). */
export function findCmpIdsByDomId(domId: string): string[] {
  const normalized = domId.toLowerCase();
  return CMP_SIGNATURE_CATALOG.filter((entry) =>
    entry.domIds.some((candidate) => candidate.toLowerCase() === normalized),
  ).map((entry) => entry.id);
}
