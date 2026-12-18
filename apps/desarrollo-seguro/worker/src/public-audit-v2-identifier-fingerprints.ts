/**
 * Huellas de identificadores para el seguimiento sin cookies (V2, pieza C1).
 * Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md
 *
 * Los valores nunca se guardan ni se publican: solo se comparan huellas HMAC-SHA256 con una sal
 * aleatoria por análisis. La sal y los valores no salen de este módulo.
 */
import { createHmac, randomBytes } from "node:crypto";
import { COUNTING_IDENTIFIER_PARAM_NAMES, identifierParamGroup, type IdentifierParamGroup } from "./public-audit-v2-identifier-param-names.js";

/** Longitud mínima (en caracteres, tras `trim`) para que un valor cuente como identificador. */
export const MIN_IDENTIFIER_VALUE_LENGTH = 8;

const SALT_BYTES = 32;
const REDACTED = "[identifier-fingerprinter]";

export interface IdentifierFingerprinter {
  /** Hex de HMAC-SHA256(sal, valor sin espacios laterales). Determinista dentro de este fingerprinter. */
  fingerprint(value: string): string;
}

export interface IdentifierFingerprint {
  paramGroup: IdentifierParamGroup;
  fingerprint: string;
}

/** Cuenta caracteres Unicode (no unidades de código) del valor ya recortado. */
function isCountableIdentifierValue(trimmedValue: string): boolean {
  return Array.from(trimmedValue).length >= MIN_IDENTIFIER_VALUE_LENGTH;
}

/**
 * Crea un generador de huellas con una sal nueva de 32 bytes. La sal vive solo en la clausura:
 * el objeto no expone propiedades, `toJSON` ni `toString` con datos internos.
 */
export function createIdentifierFingerprinter(): IdentifierFingerprinter {
  const salt = randomBytes(SALT_BYTES);
  return Object.freeze({
    fingerprint(value: string): string {
      return createHmac("sha256", salt).update(value.trim(), "utf8").digest("hex");
    },
    toJSON(): string {
      return REDACTED;
    },
    toString(): string {
      return REDACTED;
    },
  });
}

/**
 * Huella de un parámetro identificador junto con su nombre (en minúsculas). El nombre solo vive en memoria para
 * clasificar la finalidad; nunca se publica.
 */
export interface IdentifierCandidate extends IdentifierFingerprint {
  paramName: string;
}

/**
 * Huellas y nombres de los parámetros identificadores de una URL. Solo cuentan los nombres de
 * COUNTING_IDENTIFIER_PARAM_NAMES (sin distinguir mayúsculas) con un valor de al menos
 * MIN_IDENTIFIER_VALUE_LENGTH caracteres tras `trim`. Una URL inválida lanza el error de `new URL`.
 */
export function extractIdentifierCandidates(
  urlInput: string,
  fingerprinter: IdentifierFingerprinter,
): IdentifierCandidate[] {
  const result: IdentifierCandidate[] = [];
  for (const [name, value] of new URL(urlInput).searchParams) {
    const lowerName = name.toLowerCase();
    if (!COUNTING_IDENTIFIER_PARAM_NAMES.has(lowerName)) continue;
    const trimmed = value.trim();
    if (!isCountableIdentifierValue(trimmed)) continue;
    const paramGroup = identifierParamGroup(lowerName);
    if (paramGroup === null) continue;
    result.push({ paramName: lowerName, paramGroup, fingerprint: fingerprinter.fingerprint(trimmed) });
  }
  return result;
}

/** Huellas de los parámetros identificadores de una URL, sin nombres. Ver `extractIdentifierCandidates`. */
export function extractIdentifierFingerprints(
  urlInput: string,
  fingerprinter: IdentifierFingerprinter,
): IdentifierFingerprint[] {
  return extractIdentifierCandidates(urlInput, fingerprinter).map(({ paramGroup, fingerprint }) => ({ paramGroup, fingerprint }));
}

/** Huellas de valores almacenados (localStorage, sessionStorage, cookies). Aplica el mismo mínimo de caracteres. */
export function fingerprintStoredValues(
  values: readonly string[],
  fingerprinter: IdentifierFingerprinter,
): string[] {
  return values
    .map((value) => value.trim())
    .filter(isCountableIdentifierValue)
    .map((trimmed) => fingerprinter.fingerprint(trimmed));
}

/**
 * Prueba «repetido»: alguna huella aparece en las dos cargas del mismo contexto y no aparece
 * en un contexto limpio. Los argumentos son solo huellas.
 */
export function hasRepeatedIdentifierAbsentFromCleanContext(
  firstLoad: readonly string[],
  secondLoad: readonly string[],
  cleanContext: readonly string[],
): boolean {
  return repeatedIdentifierFingerprints(firstLoad, secondLoad, cleanContext).length > 0;
}

/** Huellas (sin repetir) presentes en la primera carga y en la recarga, y ausentes del contexto limpio. */
export function repeatedIdentifierFingerprints(
  firstLoad: readonly string[],
  secondLoad: readonly string[],
  cleanContext: readonly string[],
): string[] {
  const second = new Set(secondLoad);
  const clean = new Set(cleanContext);
  return [...new Set(firstLoad.filter((fingerprint) => second.has(fingerprint) && !clean.has(fingerprint)))];
}

/**
 * Prueba «almacenado»: alguna huella de petición coincide con una huella de valor almacenado
 * leído antes de la petición.
 */
export function hasStoredValueMatch(
  requestFingerprints: readonly string[],
  storedFingerprints: readonly string[],
): boolean {
  const stored = new Set(storedFingerprints);
  return requestFingerprints.some((fingerprint) => stored.has(fingerprint));
}
