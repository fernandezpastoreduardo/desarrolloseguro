/**
 * Entradas sintéticas de las comprobaciones puras de accesibilidad (tarea 4 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-accessibility.md). Solo tipos: describen lo que el colector de
 * la tarea 5 observará en el DOM y en el árbol de accesibilidad, sin leer ningún navegador aquí.
 *
 * Ningún campo contiene texto libre que deba publicarse: los nombres accesibles solo se usan para decidir si existen.
 */
import type { PublicAuditAccessibilityReasonCodeV1 } from "@desarrolloseguro/core/public-audit-accessibility-limits-v1";

/**
 * Origen del nombre accesible calculado por el árbol de accesibilidad. Solo algunos orígenes cuentan para cada
 * comprobación (ver cada comprobación); el resto no se acepta como alternativa identificada.
 */
export const ACCESSIBLE_NAME_SOURCES_V1 = [
  "alt",
  "aria-label",
  "aria-labelledby",
  "title",
  "label",
  "placeholder",
  "content",
  "none",
] as const;
export type AccessibleNameSourceV1 = (typeof ACCESSIBLE_NAME_SOURCES_V1)[number];

/**
 * Observación de la página. `blocked` cubre muro de acceso, error de servidor, protección o fallo técnico: la
 * comprobación queda no evaluada y nunca cuenta como favorable.
 */
export type PublicAuditAccessibilityPageObservationV1 =
  | { status: "observed" }
  | { status: "blocked"; reasonCode: PublicAuditAccessibilityReasonCodeV1 };

/** Elemento observado. `attributes` guarda nombres en minúscula y valores; los valores nunca salen a la evidencia. */
export type PublicAuditAccessibilityElementV1 = {
  /** Nombre de etiqueta en minúscula, p. ej. `img`, `input`, `a`, `button`, `meta`. */
  tag: string;
  /** Posición ordinal del elemento en el documento (0 en adelante). */
  position: number;
  attributes: Readonly<Record<string, string>>;
  /** Excluido por CSS (`display:none`, `visibility:hidden`) o por el atributo `hidden`, calculado por el colector. */
  hidden: boolean;
  /** Nombre calculado por el árbol de accesibilidad, o null si no tiene. */
  accessibleName: string | null;
  nameSource: AccessibleNameSourceV1;
};

export type PublicAuditAccessibilityLanguageCheckInputV1 = {
  observation: PublicAuditAccessibilityPageObservationV1;
  /** Valor del atributo `lang` de `html`; null si el atributo no existe. */
  htmlLang: string | null;
};

export type PublicAuditAccessibilityPageTitleCheckInputV1 = {
  observation: PublicAuditAccessibilityPageObservationV1;
  /** Texto del elemento `title`; null si el elemento no existe. */
  title: string | null;
};

/** Variante de la comprobación de imágenes fijada por la medición (contrato core). */
export type PublicAuditAccessibilityImageVariantInputV1 = "text_alternative" | "alt_attribute_only";

export type PublicAuditAccessibilityImageCheckInputV1 = {
  observation: PublicAuditAccessibilityPageObservationV1;
  variant: PublicAuditAccessibilityImageVariantInputV1;
  elements: readonly PublicAuditAccessibilityElementV1[];
};

export type PublicAuditAccessibilityElementsCheckInputV1 = {
  observation: PublicAuditAccessibilityPageObservationV1;
  elements: readonly PublicAuditAccessibilityElementV1[];
};

export type PublicAuditAccessibilityViewportCheckInputV1 = {
  observation: PublicAuditAccessibilityPageObservationV1;
  /** Metaetiqueta `viewport` del documento, o null si no existe. */
  viewportMeta: PublicAuditAccessibilityElementV1 | null;
};
