import type { BrowserContext, Page } from "playwright";
import { MIN_IDENTIFIER_VALUE_LENGTH } from "./public-audit-v2-identifier-fingerprints.js";

/**
 * Lectura de valores guardados del sitio (localStorage, sessionStorage y cookies) para la medición sin cookies (C2a).
 * Los valores solo viven en memoria: el llamador los pasa a huellas y los descarta. Nunca salen de aquí en claro.
 *
 * Límites: valores de al menos `MIN_IDENTIFIER_VALUE_LENGTH` caracteres (tras `trim`), de como máximo
 * `MAX_STORED_VALUE_CHARS` caracteres cada uno, y `MAX_STORED_VALUES` valores en total. Un valor que supera el
 * tope de caracteres se descarta entero, nunca se recorta. El orden de prioridad es localStorage, sessionStorage y
 * cookies: si el total se agota, las cookies quedan fuera (limitación documentada, nunca un error).
 */
export const MAX_STORED_VALUE_CHARS = 512;
export const MAX_STORED_VALUES = 64;

/** Lector de valores guardados, inyectable: en producción lee la página y las cookies; en pruebas, una lista fija. */
export type StoredValuesReader = () => Promise<string[]>;

type StorageBounds = { minLength: number; maxChars: number; maxValues: number };

const BOUNDS: StorageBounds = {
  minLength: MIN_IDENTIFIER_VALUE_LENGTH,
  maxChars: MAX_STORED_VALUE_CHARS,
  maxValues: MAX_STORED_VALUES,
};

/**
 * Selecciona los valores elegibles de las fuentes, en el orden recibido, con los mismos límites de la lectura.
 * Función pura: es la parte de la regla que se prueba sin navegador.
 */
export function selectStoredIdentifierValues(sources: readonly (readonly string[])[]): string[] {
  const selected: string[] = [];
  for (const source of sources) {
    for (const value of source) {
      if (selected.length >= BOUNDS.maxValues) return selected;
      if (value.length > BOUNDS.maxChars || value.trim().length < BOUNDS.minLength) continue;
      selected.push(value);
    }
  }
  return selected;
}

/**
 * Lee los valores guardados de la página principal y las cookies que el navegador enviaría a su URL. Lanza si el
 * almacenamiento no está disponible; el llamador lo convierte en `not_measured_failed`.
 */
export async function readStoredIdentifierValues(page: Page, context: BrowserContext): Promise<string[]> {
  const storage = await page.evaluate(collectStorageValues, BOUNDS);
  const cookies = await context.cookies(page.url());
  return selectStoredIdentifierValues([storage.local, storage.session, cookies.map((cookie) => cookie.value)]);
}

/**
 * Se serializa y ejecuta dentro de la página: no puede usar nada del módulo. Solo devuelve, por almacenamiento, valores
 * dentro de los límites y como máximo `maxValues`, para no transferir más de lo necesario.
 */
function collectStorageValues(bounds: StorageBounds): { local: string[]; session: string[] } {
  const read = (storage: Storage): string[] => {
    const values: string[] = [];
    for (let index = 0; index < storage.length && values.length < bounds.maxValues; index += 1) {
      const key = storage.key(index);
      const value = key === null ? null : storage.getItem(key);
      if (value !== null && value.length <= bounds.maxChars && value.trim().length >= bounds.minLength) values.push(value);
    }
    return values;
  };
  return { local: read(window.localStorage), session: read(window.sessionStorage) };
}
