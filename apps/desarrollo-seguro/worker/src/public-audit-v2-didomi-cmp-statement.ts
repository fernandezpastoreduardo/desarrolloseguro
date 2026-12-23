/**
 * Señal informativa del gestor de consentimiento Didomi (dictamen 21, L1, variante 2; decidido por el abogado).
 * Solo informativa: sin penalización ni tope y sin efecto en «no aplica». Solo con SDK inicializado correctamente.
 * Función pura sobre la lectura ya hecha; la lectura del SDK y su publicación no están en este módulo.
 */

/** Lectura de la API del SDK dentro de `didomiOnReady`. Valores no documentados o ausentes no son `false`. */
export type DidomiCmpReading = {
  /** El SDK quedó inicializado correctamente (`didomiOnReady` alcanzado). */
  readonly initialized: boolean;
  /** Valor de `getCurrentUserStatus().regulation`, sin interpretar salvo `"NONE"`. */
  readonly regulation: unknown;
  /** Valor de `shouldUserStatusBeCollected()`, sin interpretar salvo `false`. */
  readonly shouldUserStatusBeCollected: unknown;
};

export const DIDOMI_CMP_NO_REGULATION_STATEMENT =
  "El gestor de consentimiento indicó que no tenía ninguna regulación activa para la sesión analizada y que no procedía recabar preferencias en ese momento.";

export const DIDOMI_CMP_NO_REGULATION_DISCLAIMER =
  "Esta información corresponde al estado comunicado por el gestor de consentimiento y no constituye una determinación sobre la normativa aplicable al sitio web.";

/** Devuelve la clave informativa si la combinación exacta se cumple; en cualquier otro caso, `null`. */
export function mapDidomiCmpStatement(reading: DidomiCmpReading): "no_regulation_informative" | null {
  if (reading.initialized !== true) return null;
  if (reading.regulation !== "NONE") return null;
  if (reading.shouldUserStatusBeCollected !== false) return null;
  return "no_regulation_informative";
}
