/**
 * Nombres de parámetro de consulta que pueden transportar identificadores.
 * Fuente: dictamen jurídico de 2026-12-18 (ver agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-identifier-after-reject.md).
 * Es un detector preliminar: la presencia de un nombre no prueba que se transmita un identificador personal.
 * Solo se usa para marcar `hasIdentifierParam`; los nombres y valores nunca se registran.
 */

/** Identificadores de clic publicitario. Cuentan por sí solos. */
const CLICK_AD_PARAM_NAMES = ["gclid", "fbclid", "msclkid", "ttclid"] as const;

/** Posibles identificadores de usuario o de cliente. Cuentan por sí solos. */
const USER_OR_CLIENT_PARAM_NAMES = [
  "uid", "user_id", "userid", "cid", "clientid", "client_id", "_ga", "visitor",
] as const;

/** Posibles identificadores de sesión. Cuentan por sí solos. */
const SESSION_PARAM_NAMES = ["sid", "sessionid"] as const;

/**
 * Nombres ambiguos: `id` puede ser un recurso, `vid` un vídeo y `cd` una dimensión de analítica.
 * No cuentan por sí solos; solo se consideran a través de un nombre que sí cuenta.
 */
const AMBIGUOUS_PARAM_NAMES = ["id", "vid", "cd"] as const;

/** Grupo de un nombre que cuenta como identificador. */
export type IdentifierParamGroup = "click" | "user_or_client" | "session";

const COUNTING_GROUP_BY_NAME: ReadonlyMap<string, IdentifierParamGroup> = new Map<string, IdentifierParamGroup>([
  ...CLICK_AD_PARAM_NAMES.map((name): [string, IdentifierParamGroup] => [name, "click"]),
  ...USER_OR_CLIENT_PARAM_NAMES.map((name): [string, IdentifierParamGroup] => [name, "user_or_client"]),
  ...SESSION_PARAM_NAMES.map((name): [string, IdentifierParamGroup] => [name, "session"]),
]);

/** Nombres que, con valor no vacío, marcan `hasIdentifierParam`. */
export const COUNTING_IDENTIFIER_PARAM_NAMES: ReadonlySet<string> = new Set<string>(COUNTING_GROUP_BY_NAME.keys());

/**
 * Grupo de un nombre (en minúsculas) de la lista que cuenta, o null si el nombre no cuenta.
 * Los nombres ambiguos devuelven null: no son identificadores por sí solos.
 */
export function identifierParamGroup(lowerCaseName: string): IdentifierParamGroup | null {
  return COUNTING_GROUP_BY_NAME.get(lowerCaseName) ?? null;
}

/** Nombres ambiguos: no marcan `hasIdentifierParam` por sí solos. */
export const AMBIGUOUS_IDENTIFIER_PARAM_NAMES: ReadonlySet<string> = new Set<string>(AMBIGUOUS_PARAM_NAMES);
