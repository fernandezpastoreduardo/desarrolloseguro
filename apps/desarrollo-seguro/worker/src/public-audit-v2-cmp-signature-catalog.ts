/**
 * Catálogo propio y versionado de firmas de CMP para el detector negativo de aviso (V2, T1). Cada entrada cita una
 * fuente oficial. Ampliarlo exige cambiar `CMP_SIGNATURE_CATALOG_VERSION` y registrar la fuente en esta entrada.
 *
 * Controles (`domIds`): identificadores de botones documentados en `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-reject-observation.md`.
 * Controles observados (`observedControls`): botones vistos en un despliegue real, con texto literal y fecha, sin rol asignado
 * (no son de rechazo). Ver `agentic-guidelines/desarrollo-seguro/public-audit-v2-cmp-containers.md`, sección 4.
 * Contenedores (`containers`): elementos que envuelven el banner o el diálogo, cada uno con su fuente, cita literal y fecha
 * de verificación (`agentic-guidelines/desarrollo-seguro/public-audit-v2-cmp-containers.md`). Sin fuente verificada no se añade.
 */

export const CMP_SIGNATURE_CATALOG_VERSION = "2026-12-25.1";

type CmpContainerBase = {
  /** Identificador DOM exacto (sin distinguir mayúsculas). */
  domId: string;
  /** Cita literal del identificador (documentación oficial o HTML observado tal cual). */
  quote: string;
  /** Fecha de verificación, formato AAAA-MM-DD. */
  verifiedOn: string;
};

/** Contenedor citado de la documentación oficial del proveedor, leída por el desarrollador o por el agente. */
export type CmpOfficialContainerEntry = CmpContainerBase & {
  sourceType: "official_documentation";
  /** URL https de la página oficial del proveedor. */
  source: string;
};

/**
 * Contenedor observado en un despliegue real (decisión del desarrollador, 2026-12-23). No es documentación oficial:
 * el HTML es el del sitio original, sin traducción automática, y no declara URL.
 */
export type CmpObservedContainerEntry = CmpContainerBase & {
  sourceType: "observed_real_deployment";
};

/**
 * Control observado en un despliegue real (decisión del desarrollador, 2026-12-23). No es documentación oficial: el
 * texto es el del sitio original tal como se observó, sin traducción, y no declara URL. No cambia el rol del control:
 * no entra en el vocabulario de rechazo.
 */
export type CmpObservedControlEntry = {
  /** Identificador DOM exacto (sin distinguir mayúsculas). */
  domId: string;
  /** Texto literal del botón tal como se observó. */
  quote: string;
  sourceType: "observed_real_deployment";
  /** Fecha de verificación, formato AAAA-MM-DD. */
  verifiedOn: string;
};

/** Contenedor de CMP con fuente verificada. */
export type CmpContainerEntry = CmpOfficialContainerEntry | CmpObservedContainerEntry;

export type CmpSignatureEntry = {
  id: string;
  name: string;
  /** Fuente oficial del proveedor donde consta el identificador DOM. */
  source: string;
  /** Identificadores DOM exactos (sin distinguir mayúsculas) de controles que solo aparecen con el CMP desplegado. */
  domIds: readonly string[];
  /** Controles observados en un despliegue real, con texto literal y fecha (no documentación oficial). */
  observedControls: readonly CmpObservedControlEntry[];
  /** Contenedores de banner o diálogo con fuente oficial verificada. */
  containers: readonly CmpContainerEntry[];
};

export const CMP_SIGNATURE_CATALOG: readonly CmpSignatureEntry[] = [
  {
    id: "onetrust",
    name: "OneTrust",
    source:
      "https://docs.onetrust.com/en/consent--preferences/cookie-consent/third-party-integrations-and-blocking-guidance/cookie-consent-integration-with-adobe-launch",
    domIds: ["onetrust-reject-all-handler"],
    observedControls: [],
    containers: [
      {
        domId: "onetrust-consent-sdk",
        sourceType: "official_documentation",
        source:
          "https://docs.onetrust.com/en/consent--preferences/cookie-consent/interactive-advertising-bureau-iab/configuring-the-banner-and-preference-center-for-paywall-compatibility",
        quote: "#onetrust-consent-sdk",
        verifiedOn: "2026-12-22",
      },
      {
        domId: "onetrust-banner-sdk",
        sourceType: "official_documentation",
        source:
          "https://docs.onetrust.com/en/consent--preferences/cookie-consent/interactive-advertising-bureau-iab/configuring-the-banner-and-preference-center-for-paywall-compatibility",
        quote: "#onetrust-banner-sdk",
        verifiedOn: "2026-12-22",
      },
    ],
  },
  {
    id: "cookiebot",
    name: "Cookiebot",
    source:
      "https://support.cookiebot.com/hc/en-us/articles/360003921454-Can-I-build-my-own-fully-customized-cookie-consent-banner-Cookiebot-Admin",
    domIds: ["CybotCookiebotDialogBodyButtonDecline"],
    observedControls: [
      {
        domId: "CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll",
        quote: "Permitir todas",
        sourceType: "observed_real_deployment",
        verifiedOn: "2026-12-23",
      },
      {
        domId: "CybotCookiebotDialogBodyLevelButtonCustomize",
        quote: "Personalizar",
        sourceType: "observed_real_deployment",
        verifiedOn: "2026-12-23",
      },
      {
        domId: "CybotCookiebotDialogBodyLevelButtonLevelOptinAllowallSelection",
        quote: "Permitir la selección",
        sourceType: "observed_real_deployment",
        verifiedOn: "2026-12-23",
      },
    ],
    containers: [
      {
        domId: "CybotCookiebotDialog",
        sourceType: "official_documentation",
        source:
          "https://support.cookiebot.com/hc/en-us/articles/360003922714-Overriding-styles-for-the-cookie-banner-with-an-external-stylesheet",
        quote: "#CybotCookiebotDialog input:checked+.CybotCookiebotDialogBodyLevelButtonSlider { background-color: #1032CF; }",
        verifiedOn: "2026-12-23",
      },
      {
        domId: "CybotCookiebotDialogBodyButtonsWrapper",
        sourceType: "observed_real_deployment",
        quote: '<div id="CybotCookiebotDialogBodyButtonsWrapper">',
        verifiedOn: "2026-12-23",
      },
    ],
  },
  {
    id: "iubenda",
    name: "iubenda",
    source: "https://www.iubenda.com/en/help/1205-how-to-configure-your-cookie-solution-advanced-guide-2/",
    domIds: [],
    observedControls: [],
    containers: [
      {
        domId: "iubenda-cs-banner",
        sourceType: "official_documentation",
        source: "https://www.iubenda.com/en/help/1205-how-to-configure-your-cookie-solution-advanced-guide-2/",
        quote: "#iubenda-cs-banner + *",
        verifiedOn: "2026-12-22",
      },
    ],
  },
  {
    id: "didomi",
    name: "Didomi",
    source: "https://developers.didomi.io/",
    domIds: [],
    observedControls: [],
    containers: [
      {
        domId: "didomi-popup",
        sourceType: "observed_real_deployment",
        quote: '<div id="didomi-popup" class="didomi-popup-backdrop didomi-notice-popup didomi-popup__backdrop">',
        verifiedOn: "2026-12-25",
      },
    ],
  },
];

/** Todos los identificadores DOM del catálogo (controles y contenedores) en minúsculas, para la captura del snapshot. */
export function listCmpCatalogDomIds(): string[] {
  return CMP_SIGNATURE_CATALOG.flatMap((entry) => [
    ...entry.domIds,
    ...entry.observedControls.map((control) => control.domId),
    ...entry.containers.map((container) => container.domId),
  ]).map((domId) => domId.toLowerCase());
}

/** Devuelve los identificadores del catálogo cuyo DOM id (control o contenedor) coincide, sin distinguir mayúsculas. */
export function findCmpIdsByDomId(domId: string): string[] {
  const normalized = domId.toLowerCase();
  return CMP_SIGNATURE_CATALOG.filter((entry) =>
    [
      ...entry.domIds,
      ...entry.observedControls.map((control) => control.domId),
      ...entry.containers.map((container) => container.domId),
    ].some(
      (candidate) => candidate.toLowerCase() === normalized,
    ),
  ).map((entry) => entry.id);
}
