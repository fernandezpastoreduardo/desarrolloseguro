/** Contrato de las preferencias valoradas en la carga (CLAVES). Solo nombres, dominios y códigos: nunca valores. */
export const PREFERENCE_KEY_SOURCES = ["cookie", "local_storage", "session_storage"] as const;
export type PreferenceKeySource = (typeof PREFERENCE_KEY_SOURCES)[number];

export const PREFERENCE_GAPS = [
  "value_not_preference",
  "not_first_party",
  "sent_in_request",
  "no_visible_match",
  "not_stable_between_loads",
] as const;
export type PreferenceGap = (typeof PREFERENCE_GAPS)[number];

/** Valor categorizado (dictamen 24 §3): lista cerrada, sin identificador. Solo sirve para comparar las dos cargas. */
export const PREFERENCE_CATEGORIES = ["light", "dark", "true", "false", "es", "en", "ca", "eu", "gl", "fr", "de", "it", "pt"] as const;
export type PreferenceCategory = (typeof PREFERENCE_CATEGORIES)[number];

/** Cuánto persiste: dato que se muestra, no descalifica. `none`: almacenamiento local, sin caducidad. */
export const PREFERENCE_PERSISTENCES = ["none", "session", "up_to_year", "over_year"] as const;
export type PreferencePersistence = (typeof PREFERENCE_PERSISTENCES)[number];

/** Tope de candidatas por carga. */
export const MAX_PREFERENCE_KEYS = 64;

export type PreferenceKeyFinding = {
  readonly source: PreferenceKeySource;
  readonly name: string;
  readonly domain: string;
  /** Vacío: cumple todo y deja de ser «no reconocida». */
  readonly missing: readonly PreferenceGap[];
  /** `null` si el valor no está en la lista cerrada (o es un balanceador). */
  readonly category: PreferenceCategory | null;
  readonly persistence: PreferencePersistence;
};
