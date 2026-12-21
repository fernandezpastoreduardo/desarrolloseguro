/**
 * Normalización de los nombres accesibles de los controles de consentimiento del detector (NA2c, spec
 * `public-audit-v2-consent-not-applicable.md`, sección 14.2; dictamen #14, 14.2). Parte de la forma comparable del
 * localizador de rechazo (minúsculas, sin acentos, espacios colapsados) y además:
 * - sustituye la puntuación por espacios («¿Aceptar cookies?» y «Aceptar-cookies» quedan igual);
 * - descarta artículos («Aceptar las cookies» = «Aceptar cookies»).
 *
 * No hay coincidencias parciales: la forma normalizada debe ser igual a un nombre de la lista. «No aceptar cookies»
 * no se convierte en «aceptar cookies». No se usa en el localizador de rechazo, que conserva su normalización.
 */
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";

/** Artículos determinados e indeterminados de español e inglés. Las preposiciones («de») no se descartan. */
const ARTICLES: ReadonlySet<string> = new Set(["el", "la", "los", "las", "un", "una", "unos", "unas", "the", "a", "an"]);

const PUNCTUATION = /\p{P}+/gu;

export function normalizePublicAuditV2ConsentControlName(value: string): string {
  return normalizePublicAuditV2ControlName(value)
    .replace(PUNCTUATION, " ")
    .split(" ")
    .filter((word) => word !== "" && !ARTICLES.has(word))
    .join(" ");
}
