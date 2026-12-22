import type { PrivacyTrackerCategory } from "./privacy-tracker-catalog-types.js";

/**
 * Cookies de publicidad pendientes de fuente oficial verificada (dictamen n.º 14, 7.1).
 *
 * No clasifican: no tienen proveedor, dominio ni `sourceUrl` verificados, así que no entran en
 * `PRIVACY_TRACKER_CURATED_V1` ni se reconocen en ningún dominio. Se documentan para que el catálogo
 * sea explícito sobre lo pendiente. Cuando una fuente oficial fije proveedor y dominio, la entrada
 * pasa a la curación con `sourceUrl` y `sourceVerifiedAt`.
 *
 * No se conserva ningún valor de cookie: solo nombre, categoría de referencia y finalidad de referencia.
 */
export interface PrivacyTrackerPendingCookie {
  readonly cookieName: string;
  readonly referenceCategory: PrivacyTrackerCategory;
  readonly referencePurpose: string;
  readonly status: "pending_official_source";
}

export const PRIVACY_TRACKER_PENDING_COOKIES: readonly PrivacyTrackerPendingCookie[] = Object.freeze([
  {
    cookieName: "_epik",
    referenceCategory: "advertising",
    referencePurpose: "Identificación y atribución de tráfico publicitario",
    status: "pending_official_source",
  },
  {
    cookieName: "_derived_epik",
    referenceCategory: "advertising",
    referencePurpose: "Identificación y coincidencia de usuarios",
    status: "pending_official_source",
  },
  {
    cookieName: "_pin_aem",
    referenceCategory: "advertising",
    referencePurpose: "Coincidencia mejorada mediante información de clientes sometida a hash",
    status: "pending_official_source",
  },
]);
