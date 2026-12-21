import {
  parsePublicAuditAccessibilityMeasurementsV1,
  type PublicAuditAccessibilityMeasurementV1,
} from "@desarrolloseguro/core";

/**
 * Texto global «sin incidencias» (decisión 3 del 2026-12-21): se permite solo si ambos perfiles tienen
 * `noIssuesPublished` true. Valida antes que exista exactamente una fila por perfil; una entrada incompleta lanza error.
 */
export function allowsAccessibilityNoIssuesGlobalTextV1(
  rows: readonly PublicAuditAccessibilityMeasurementV1[],
): boolean {
  return parsePublicAuditAccessibilityMeasurementsV1(rows).every((row) => row.noIssuesPublished);
}
