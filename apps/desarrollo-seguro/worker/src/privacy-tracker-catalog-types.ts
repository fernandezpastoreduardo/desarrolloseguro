/**
 * Tipos del catálogo de rastreadores V2.
 *
 * Limitaciones deliberadas (ver doc/public-audit-v2-tracker-catalog.md):
 * - Reconocer un host o una cookie no prueba qué datos se enviaron ni a quién.
 * - Los nombres de cookie se comparan literalmente (distingue mayúsculas); un sufijo `*` marca prefijo.
 * - Solo los proveedores curados tienen categoría y nombre; la semilla devuelve `unclassified_tracker`.
 */

export type PrivacyTrackerCategory = "analytics" | "advertising" | "heatmap" | "social";

export type PrivacyTrackerClassificationCategory = PrivacyTrackerCategory | "unclassified_tracker";

export interface PrivacyTrackerCuratedEntry {
  readonly providerId: string;
  readonly provider: string;
  readonly category: PrivacyTrackerCategory;
  /** Hostnames del proveedor; coinciden por sufijo con límite de etiqueta. */
  readonly hostnames: readonly string[];
  /**
   * Nombres de cookie documentados. Exacto (`_ga`) o prefijo terminado en `*` (`_pk_id*`).
   * Vacío si no hay nombres verificados en la fuente: no se inventan.
   */
  readonly cookieNames: readonly string[];
  /**
   * Subconjunto de `cookieNames` que el proveedor fija en el dominio del propio sitio (primera parte).
   * Solo se reconocen si el llamador indica el hostname del sitio auditado.
   */
  readonly firstPartyNames: readonly string[];
  /**
   * Dominios donde el proveedor fija cookies de tercera parte (dictamen n.º 22, 3). Separados de `hostnames`: los hosts
   * clasifican peticiones y no se amplían con estos dominios. Coinciden por sufijo con límite de etiqueta.
   */
  readonly cookieDomains?: readonly string[];
  /**
   * Nombres que aparecen en una fuente oficial sin que esta acredite su naturaleza de cookie (p. ej. `ttp`).
   * No clasifican: se documentan hasta verificar la fuente, y no se usan en `cookieNames`.
   */
  readonly pendingVerificationCookieNames?: readonly string[];
  /**
   * Proveedor tal como lo nombra la fuente de referencia. Solo sirve para la atribución publicable
   * (`privacy-tracker-attribution.ts`); no es una comprobación de que el proveedor interviniera en la sesión.
   */
  readonly referenceProvider: string;
  /** Finalidad documentada por la fuente de referencia, o `null` si no consta en ella. */
  readonly referencePurpose: PrivacyTrackerCategory | null;
  /** Duración de referencia que declara la fuente (texto), o `null`. No es una duración observada. */
  readonly referenceDuration: string | null;
  /** Documentación oficial del proveedor verificada accesible. */
  readonly sourceUrl: string;
  /** Fecha de la última comprobación de `sourceUrl` y de los nombres/hosts declarados. */
  readonly sourceVerifiedAt: "2026-12-16" | "2026-12-21" | "2026-12-22" | "2026-12-23" | "2026-12-25";
}

export type PrivacyTrackerHostClassification =
  | {
      readonly recognized: true;
      readonly origin: "curated";
      /** Identificador estable del proveedor curado; el nombre visible puede repetirse entre entradas. */
      readonly providerId: string;
      readonly provider: string;
      readonly category: PrivacyTrackerCategory;
      readonly matchedDomain: string;
    }
  | {
      readonly recognized: true;
      readonly origin: "seed";
      readonly providerId: null;
      readonly provider: null;
      readonly category: "unclassified_tracker";
      readonly matchedDomain: string;
    }
  | {
      readonly recognized: false;
      readonly origin: null;
      readonly providerId: null;
      readonly provider: null;
      readonly category: null;
      readonly matchedDomain: null;
    };

export type PrivacyTrackerCookieBasis = "provider_domain" | "first_party_site";

export type PrivacyTrackerCookieClassification =
  | {
      readonly recognized: true;
      readonly providerId: string;
      readonly provider: string;
      readonly category: PrivacyTrackerCategory;
      readonly basis: PrivacyTrackerCookieBasis;
    }
  | {
      readonly recognized: false;
      readonly providerId: null;
      readonly provider: null;
      readonly category: null;
      readonly basis: null;
    };
