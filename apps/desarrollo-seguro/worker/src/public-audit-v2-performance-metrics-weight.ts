import type { PublicAuditV2FinishedRequestInput } from "./public-audit-v2-performance-metrics-types.js";
import { isNonNegativeSafeInteger } from "./public-audit-v2-performance-metrics-validation.js";

/**
 * Peso transferido: suma de `receivedBytes` (cabeceras y cuerpo) de las peticiones terminadas, la misma cifra que
 * cuenta el cupo de la etapa. No se usa `transferSize` (decisión del usuario, 2026-12-19).
 * Sin peticiones, o con un valor que no sea entero seguro no negativo, da `null`: la página siempre tiene al menos
 * el documento, así que una lista vacía indica una medición incompleta.
 */
export function computeTransferredWeightBytes(requests: readonly PublicAuditV2FinishedRequestInput[]): number | null {
  if (!Array.isArray(requests) || requests.length === 0) return null;
  if (!requests.every((request) => isNonNegativeSafeInteger(request?.receivedBytes))) return null;

  const total = requests.reduce((sum, request) => sum + request.receivedBytes, 0);
  return Number.isSafeInteger(total) ? total : null;
}
