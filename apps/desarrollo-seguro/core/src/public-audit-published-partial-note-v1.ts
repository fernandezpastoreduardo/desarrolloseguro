/**
 * Campo opcional `partialNoteV1` del informe publicado V2 (aditivo; especificación
 * agentic-guidelines/desarrollo-seguro/public-audit-partial-note-v1.md). Ausente en los informes anteriores y con la
 * bandera apagada. Su forma es la salida de `computePartialNoteV1`: siempre provisional, fuera de rankings y de
 * comparativas, nunca nota global ordinaria. Sin texto libre.
 */
import { PARTIAL_NOTE_PUBLISHED_CAP_V1, type PartialNoteResultV1 } from "./public-audit-partial-note-v1.js";

export type PublicAuditPublishedPartialNoteV1 = PartialNoteResultV1;

const COMMON_KEYS = [
  "kind", "provisional", "completitud", "pesoEvaluado", "pesoPerfil",
  "excluidaDeRankings", "excluidaDeComparativas", "notaGlobalOrdinaria",
] as const;
const CON_CIFRA_KEYS = [...COMMON_KEYS, "valor", "notaSinTope", "topeAplicado"] as const;
const SIN_CIFRA_KEYS = COMMON_KEYS;
const INVALID = "invalid_public_audit_published_partial_note_v1";

/**
 * Valida el campo opcional. Ausente: no devuelve clave alguna. Presente: claves exactas e invariantes que produce el
 * módulo. Si no cumple, lanza error; no se corrige ni se rellena.
 */
export function parseOptionalPublishedPartialNoteV1(input: Record<string, unknown>): { partialNoteV1?: PublicAuditPublishedPartialNoteV1 } {
  if (!Object.hasOwn(input, "partialNoteV1")) return {};
  const value = input.partialNoteV1;
  if (!isPlainRecord(value)) throw new Error(INVALID);
  if (value.kind === "con_cifra") {
    if (!hasExactKeys(value, CON_CIFRA_KEYS) || !isValidCommon(value) || !isValidConCifra(value)) throw new Error(INVALID);
  } else if (value.kind === "sin_cifra") {
    if (!hasExactKeys(value, SIN_CIFRA_KEYS) || !isValidCommon(value) || !isBelowThreshold(value)) throw new Error(INVALID);
  } else {
    throw new Error(INVALID);
  }
  return { partialNoteV1: value as PublicAuditPublishedPartialNoteV1 };
}

function isValidCommon(value: Record<string, unknown>): boolean {
  const { pesoEvaluado, pesoPerfil, completitud } = value;
  if (value.provisional !== true || value.excluidaDeRankings !== true ||
      value.excluidaDeComparativas !== true || value.notaGlobalOrdinaria !== false) return false;
  if (!isNonNegativeInteger(pesoEvaluado) || !isNonNegativeInteger(pesoPerfil) || pesoPerfil < 1) return false;
  if (pesoEvaluado > pesoPerfil) return false;
  if (completitud !== "completa" && completitud !== "parcial") return false;
  // Completa exactamente cuando no queda ningún criterio del perfil sin resultado.
  return (completitud === "completa") === (pesoEvaluado === pesoPerfil);
}

function isValidConCifra(value: Record<string, unknown>): boolean {
  const { valor, notaSinTope, topeAplicado, pesoEvaluado, pesoPerfil } = value;
  if (!isScore(notaSinTope) || !isScore(valor) || typeof topeAplicado !== "boolean") return false;
  if (valor !== Math.min(notaSinTope, PARTIAL_NOTE_PUBLISHED_CAP_V1)) return false;
  if (topeAplicado !== notaSinTope > PARTIAL_NOTE_PUBLISHED_CAP_V1) return false;
  return (pesoEvaluado as number) * 100 >= 50 * (pesoPerfil as number) && pesoEvaluado !== 0;
}

function isBelowThreshold(value: Record<string, unknown>): boolean {
  return (value.pesoEvaluado as number) * 100 < 50 * (value.pesoPerfil as number);
}

function isScore(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100;
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function hasExactKeys(input: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Reflect.ownKeys(input);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(input, key));
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}
