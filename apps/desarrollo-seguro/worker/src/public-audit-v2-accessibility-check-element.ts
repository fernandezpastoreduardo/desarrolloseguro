/**
 * Lectura de elementos observados y reglas de nombre accesible compartidas por las comprobaciones puras.
 */
import type {
  AccessibleNameSourceV1,
  PublicAuditAccessibilityElementV1,
} from "./public-audit-v2-accessibility-check-input.js";

/** Orígenes de nombre aceptados para campos de formulario (spec: label asociada, aria-label, aria-labelledby). */
export const FORM_FIELD_NAME_SOURCES_V1: readonly AccessibleNameSourceV1[] = ["label", "aria-label", "aria-labelledby"];

/** Orígenes de alternativa textual aceptados para imágenes (spec: alt, aria-label, aria-labelledby, title como último recurso). */
export const IMAGE_NAME_SOURCES_V1: readonly AccessibleNameSourceV1[] = ["alt", "aria-label", "aria-labelledby", "title"];

/** Valor de un atributo, o undefined si el atributo no existe. Distingue ausente de vacío. */
export function attributeValueV1(element: PublicAuditAccessibilityElementV1, name: string): string | undefined {
  return Object.hasOwn(element.attributes, name) ? element.attributes[name] : undefined;
}

/** Nombre accesible utilizable: existe y tiene algo distinto de espacios. */
export function hasUsableAccessibleNameV1(name: string | null): boolean {
  return name !== null && name.trim().length > 0;
}
