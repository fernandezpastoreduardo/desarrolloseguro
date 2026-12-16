import type {
  PublicAuditDeterministicEvidenceV1,
  PublicAuditDeterministicMeasurementsV1,
} from "./public-audit-deterministic-measurements-v1.js";

/**
 * Nombres publicados de las claves de almacenamiento (decisión de privacidad del desarrollador).
 *
 * Una clave reconocida (origen `curated` con proveedor) conserva su nombre. Una clave no reconocida se publica como
 * `clave no reconocida #n`. La numeración sigue el orden canónico (tipo de almacenamiento, host, nombre) y se asigna
 * por identidad: la misma clave en varias ramas o fases recibe la misma etiqueta. El nombre real solo sirve dentro
 * del proceso, para ordenar y para cruzar medición con evidencia; nunca sale en el informe.
 */

export const PUBLIC_AUDIT_UNRECOGNIZED_STORAGE_KEY_LABEL_PREFIX_V1 = "clave no reconocida #";
export const PUBLIC_AUDIT_UNRECOGNIZED_STORAGE_KEY_LABEL_PATTERN_V1 = /^clave no reconocida #[1-9][0-9]{0,5}$/u;

export type PublicAuditStorageKeyRowV1 = {
  storageKind: string;
  hostname: string;
  keyName: string;
  recognition: { origin: string; providerId: string | null } | null;
};

/** Etiqueta asignada por identidad (tipo de almacenamiento, host y nombre real), válida solo dentro de un informe. */
export type PublicAuditUnrecognizedStorageKeyLabelsV1 = ReadonlyMap<string, string>;

export function isRecognizedStorageKeyV1(recognition: PublicAuditStorageKeyRowV1["recognition"]): boolean {
  return recognition !== null && recognition.origin === "curated" && recognition.providerId !== null;
}

/** Numera una sola vez cada identidad no reconocida, en orden canónico, sin depender del orden de entrada. */
export function buildUnrecognizedStorageKeyLabelsV1(
  rows: readonly PublicAuditStorageKeyRowV1[],
): PublicAuditUnrecognizedStorageKeyLabelsV1 {
  const identities = new Map<string, PublicAuditStorageKeyRowV1>();
  for (const row of rows) {
    if (isRecognizedStorageKeyV1(row.recognition)) continue;
    identities.set(identityOf(row), row);
  }
  const ordered = [...identities.entries()].sort(([, left], [, right]) => compareIdentity(left, right));
  return new Map(ordered.map(([identity], index) => [identity, `${PUBLIC_AUDIT_UNRECOGNIZED_STORAGE_KEY_LABEL_PREFIX_V1}${index + 1}`]));
}

/** Nombre publicable de una fila: el real si está reconocida, la etiqueta asignada en otro caso. */
export function publishedStorageKeyNameV1(
  row: PublicAuditStorageKeyRowV1,
  labels: PublicAuditUnrecognizedStorageKeyLabelsV1,
): string {
  if (isRecognizedStorageKeyV1(row.recognition)) return row.keyName;
  const label = labels.get(identityOf(row));
  if (label === undefined) throw new Error("public_audit_storage_key_label_missing");
  return label;
}

/** Copia de la medición con los nombres publicados de sus filas `web_storage`; el resto de filas no cambia. */
export function publishStorageKeyNamesInMeasurementsV1(
  measurements: PublicAuditDeterministicMeasurementsV1,
): PublicAuditDeterministicMeasurementsV1 {
  const storageRows = measurements.evidence.flatMap((row) => row.kind === "web_storage" ? [row] : []);
  const labels = buildUnrecognizedStorageKeyLabelsV1(storageRows);
  return {
    ...measurements,
    evidence: measurements.evidence.map((row: PublicAuditDeterministicEvidenceV1) =>
      row.kind === "web_storage" ? { ...row, keyName: publishedStorageKeyNameV1(row, labels) } : row),
  };
}

function identityOf(row: PublicAuditStorageKeyRowV1): string {
  return `${row.storageKind}\u0000${row.hostname}\u0000${row.keyName}`;
}

function compareIdentity(left: PublicAuditStorageKeyRowV1, right: PublicAuditStorageKeyRowV1): number {
  return compareText(left.storageKind, right.storageKind) || compareText(left.hostname, right.hostname) ||
    compareText(left.keyName, right.keyName);
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
