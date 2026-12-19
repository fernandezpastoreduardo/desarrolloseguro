import { PUBLIC_AUDIT_V2_TCF_MAX_VENDOR_ID } from "./public-audit-v2-tcf-limits.js";
import type { PublicAuditV2TcfBitReader } from "./public-audit-v2-tcf-bit-reader.js";
import {
  publicAuditV2TcfFail,
  publicAuditV2TcfOk,
  type PublicAuditV2TcfParse,
} from "./public-audit-v2-tcf-parse-result.js";

/** Intervalo cerrado de identificadores de proveedor (ambos extremos incluidos). */
export interface PublicAuditV2TcfRange {
  readonly start: number;
  readonly end: number;
}

/**
 * Conjunto de proveedores de una sección TCF. Se guarda en rangos para que el tamaño dependa del número de intervalos
 * y no de los proveedores activos.
 */
export interface PublicAuditV2TcfVendorSet {
  readonly maxVendorId: number;
  readonly ranges: readonly PublicAuditV2TcfRange[];
}

/**
 * Lee una sección de proveedores con cabecera MaxVendorId (16 bits) e IsRangeEncoding (1 bit). En codificación BitField
 * cada bit i corresponde al proveedor i+1. En codificación Range, cada entrada es un proveedor o un intervalo.
 */
export function readPublicAuditV2TcfVendorSet(
  reader: PublicAuditV2TcfBitReader,
  field: string,
): PublicAuditV2TcfParse<PublicAuditV2TcfVendorSet> {
  const maxVendorId = reader.read(16, `${field}.maxVendorId`);
  if (!maxVendorId.ok) return maxVendorId;
  const isRangeEncoding = reader.readFlag(`${field}.isRangeEncoding`);
  if (!isRangeEncoding.ok) return isRangeEncoding;

  if (isRangeEncoding.value) {
    const ranges = readPublicAuditV2TcfRangeEntries(reader, `${field}.range`, maxVendorId.value);
    if (!ranges.ok) return ranges;
    return publicAuditV2TcfOk({ maxVendorId: maxVendorId.value, ranges: ranges.value });
  }

  const ranges = readBitField(reader, `${field}.bitfield`, maxVendorId.value);
  if (!ranges.ok) return ranges;
  return publicAuditV2TcfOk({ maxVendorId: maxVendorId.value, ranges: ranges.value });
}

/**
 * Lee NumEntries (12 bits) y cada RangeEntry: IsARange (1 bit), StartOrOnlyVendorId (16) y EndVendorId (16, solo si
 * IsARange). Cada intervalo debe cumplir 1 ≤ inicio ≤ fin ≤ límite; si no, es un valor inválido.
 */
export function readPublicAuditV2TcfRangeEntries(
  reader: PublicAuditV2TcfBitReader,
  field: string,
  upperBound: number = PUBLIC_AUDIT_V2_TCF_MAX_VENDOR_ID,
): PublicAuditV2TcfParse<PublicAuditV2TcfRange[]> {
  const numEntries = reader.read(12, `${field}.numEntries`);
  if (!numEntries.ok) return numEntries;

  const ranges: PublicAuditV2TcfRange[] = [];
  for (let entry = 0; entry < numEntries.value; entry += 1) {
    const isARange = reader.readFlag(`${field}.entry.isARange`);
    if (!isARange.ok) return isARange;
    const start = reader.read(16, `${field}.entry.start`);
    if (!start.ok) return start;
    let end = start.value;
    if (isARange.value) {
      const endRead = reader.read(16, `${field}.entry.end`);
      if (!endRead.ok) return endRead;
      end = endRead.value;
    }
    if (start.value < 1 || start.value > end || end > upperBound) {
      return publicAuditV2TcfFail("invalid_value", `${field}.entry`);
    }
    ranges.push({ start: start.value, end });
  }
  return publicAuditV2TcfOk(ranges);
}

/** Convierte un mapa de bits en intervalos contiguos. El bit i (desde 0) corresponde al proveedor i+1. */
function readBitField(
  reader: PublicAuditV2TcfBitReader,
  field: string,
  maxVendorId: number,
): PublicAuditV2TcfParse<PublicAuditV2TcfRange[]> {
  const ranges: PublicAuditV2TcfRange[] = [];
  let runStart: number | null = null;
  for (let vendorId = 1; vendorId <= maxVendorId; vendorId += 1) {
    const bit = reader.read(1, field);
    if (!bit.ok) return bit;
    if (bit.value === 1 && runStart === null) {
      runStart = vendorId;
    } else if (bit.value === 0 && runStart !== null) {
      ranges.push({ start: runStart, end: vendorId - 1 });
      runStart = null;
    }
  }
  if (runStart !== null) ranges.push({ start: runStart, end: maxVendorId });
  return publicAuditV2TcfOk(ranges);
}
