/**
 * Tipos de los textos publicables sobre cookies y política de cookies (CP5 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookie-policy-evidence.md, y dictamen #13).
 *
 * Un texto es un título opcional y uno o varios párrafos literales. El marcador `[categoría declarada]` de los textos
 * solo se sustituye por una etiqueta cerrada de `cookie-policy-copy-labels`. El texto publicable se compone de bloques
 * ordenados: párrafos y listas con viñetas (dictamen n.º 14, 1.d).
 */
import type { PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";
import type { EnabledCookieOmissionId } from "./public-audit-v2-cookie-policy-copy-omissions.js";
import type { UnreadPolicyState } from "./public-audit-v2-cookie-policy-copy-texts.js";

/** Texto literal tal como aparece en el dictamen. Puede contener el marcador `[categoría declarada]` sin sustituir. */
export type CookiePolicyCopyText = {
  readonly title: string | null;
  readonly paragraphs: readonly string[];
};

/** Bloque de un texto publicable: un párrafo o una lista con viñetas (dictamen n.º 14, 1.d). */
export type CookiePolicyCopyBlock =
  | { readonly kind: "paragraph"; readonly text: string }
  | { readonly kind: "bullets"; readonly items: readonly string[] };

/** Texto listo para publicar: marcadores ya sustituidos y bloques en orden de publicación. */
export type CookiePolicyCopy = {
  readonly title: string | null;
  readonly blocks: readonly CookiePolicyCopyBlock[];
};

/**
 * Situación que pide un texto aprobado. Cada variante corresponde a un resultado tipado de CP4 o a un estado de etapa.
 * Ninguna variante admite texto libre: solo categorías cerradas, omisiones del vocabulario y banderas.
 */
export type CookiePolicyCopyRequest =
  /** Candidato a incumplimiento: no se ha localizado información sobre cookies (dictamen #11, sección 1). */
  | { readonly kind: "information_not_located" }
  /** Estado «No aplica» de la comprobación (dictamen #11, sección 2). */
  | { readonly kind: "not_applicable" }
  /** Atribución documental de una declaración del sitio web (dictamen #11, sección 3). */
  | { readonly kind: "declared_information" }
  /** Cookie no reconocida por el catálogo y declarada como técnica o necesaria (dictamen #12, 1.a). */
  | { readonly kind: "declared_technical" }
  /**
   * Cookie no reconocida y declarada como analítica, publicitaria o de seguimiento (dictamen #12, 1.b; variante del
   * dictamen #13, 1.d). Sin acción afirmativa de consentimiento solo se usa la variante completa del dictamen #13 si
   * la secuencia temporal de instalación está acreditada; si no lo está, se usa el texto general.
   */
  | {
      readonly kind: "declared_purpose";
      readonly category: PolicyCookieCategory;
      readonly withoutAffirmativeConsent: false;
    }
  | {
      readonly kind: "declared_purpose";
      readonly category: PolicyCookieCategory;
      readonly withoutAffirmativeConsent: true;
      readonly temporalSequenceProven: boolean;
    }
  /**
   * Discrepancia entre la información declarada y el comportamiento acreditado (dictamen #13, 1.e). No se activa por
   * coincidencia de nombre y dominio: exige `additionalEvidenceProven` verdadero.
   */
  | { readonly kind: "proven_discrepancy"; readonly additionalEvidenceProven: boolean }
  /**
   * Información insuficiente acreditada (dictamen #13, 1.a). Las omisiones son identificadores del vocabulario cerrado
   * que no estén desactivados. Lista vacía: no hay texto.
   */
  | { readonly kind: "insufficient_information_proven"; readonly omissions: readonly EnabledCookieOmissionId[] }
  /**
   * Política localizada pero no leída (dictamen #13, 1.b; dictamen #14, 1.a y 1.b). `unsupported_format` tiene texto
   * propio (dictamen #14, 1.a). `access_restricted` usa el texto atribuible al sitio o el de origen indeterminado
   * (dictamen #14, 1.b) según `attributableToSite`.
   */
  | {
      readonly kind: "policy_unread";
      readonly state: Exclude<UnreadPolicyState, "access_restricted">;
    }
  | { readonly kind: "policy_unread"; readonly state: "access_restricted"; readonly attributableToSite: boolean }
  /** Cookie propia desconocida y no declarada (dictamen #12, 3.b). */
  | { readonly kind: "own_cookie_unknown" }
  /** Descargo de clasificación por dominio (dictamen #12, 3.a). */
  | { readonly kind: "domain_classification_disclaimer" };
