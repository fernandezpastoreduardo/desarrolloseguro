/** Contrato de las preferencias valoradas en la carga (CLAVES). Solo nombres, dominios y códigos: nunca valores. */
export const PREFERENCE_KEY_SOURCES = ["cookie", "local_storage", "session_storage"] as const;
export type PreferenceKeySource = (typeof PREFERENCE_KEY_SOURCES)[number];

export const PREFERENCE_GAPS = [
  "value_not_preference",
  "not_first_party",
  "third_party_sharing_not_excluded",
  "duration_unlimited",
  "no_visible_match",
] as const;
export type PreferenceGap = (typeof PREFERENCE_GAPS)[number];

/** Tope de candidatas por carga. */
export const MAX_PREFERENCE_KEYS = 64;

export type PreferenceKeyFinding = {
  readonly source: PreferenceKeySource;
  readonly name: string;
  readonly domain: string;
  /** Vacío: cumple todo y deja de ser «no reconocida». */
  readonly missing: readonly PreferenceGap[];
};
