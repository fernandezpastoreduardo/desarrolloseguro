/**
 * Evalúa las seis comprobaciones de accesibilidad sobre una instantánea de página (tarea 5 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-accessibility.md, sección «Productor»). Pura: no toca el navegador.
 *
 * Cada resultado usa el contrato core y lleva evidencia mínima: código de la regla, perfil, número de carga y candidatos
 * sin valores de atributos. La variante de imágenes se decide por carga (ver `imageVariantOfSnapshotV1`).
 */
import {
  PUBLIC_AUDIT_ACCESSIBILITY_ENGINE_VERSION_V1,
  type PublicAuditAccessibilityCheckCodeV1,
  type PublicAuditAccessibilityImageVariantV1,
  type PublicAuditAccessibilityLoadResultV1,
  type PublicAuditAccessibilityProfileV1,
} from "@desarrolloseguro/core";
import type { PublicAuditAccessibilityReasonCodeV1 } from "@desarrolloseguro/core/public-audit-accessibility-limits-v1";
import { checkPublicAuditV2AccessibilityLanguage } from "./public-audit-v2-accessibility-check-language.js";
import { checkPublicAuditV2AccessibilityPageTitle } from "./public-audit-v2-accessibility-check-page-title.js";
import { checkPublicAuditV2AccessibilityImageAlternatives } from "./public-audit-v2-accessibility-check-image-alternative.js";
import { checkPublicAuditV2AccessibilityFormFieldNames, isFormFieldElement } from "./public-audit-v2-accessibility-check-form-field-name.js";
import { checkPublicAuditV2AccessibilityLinkOrButtonNames, interactiveKindOf } from "./public-audit-v2-accessibility-check-link-or-button-name.js";
import { checkPublicAuditV2AccessibilityViewportZoom } from "./public-audit-v2-accessibility-check-viewport-zoom.js";
import { attributeValueV1 } from "./public-audit-v2-accessibility-check-element.js";
import { blockedOutcome, type PublicAuditAccessibilityCheckOutcomeV1 } from "./public-audit-v2-accessibility-check-outcome.js";
import type {
  PublicAuditAccessibilityElementV1,
  PublicAuditAccessibilityPageObservationV1,
} from "./public-audit-v2-accessibility-check-input.js";
import type { AccessibilityConfirmationLoadNumberV1 } from "./public-audit-v2-accessibility-confirmation-types.js";

/** Lo que el colector observa en una carga. Si la página está bloqueada, `elements` va vacío. */
export type AccessibilityPageSnapshotV1 = {
  observation: PublicAuditAccessibilityPageObservationV1;
  /** Valor del atributo `lang` de `html`; null si no existe. */
  htmlLang: string | null;
  /** Texto del elemento `title`; null si no existe. */
  title: string | null;
  elements: readonly PublicAuditAccessibilityElementV1[];
  /**
   * `true` si menos de la mitad de los candidatos visibles que necesitan nombre están en el árbol de accesibilidad (no se
   * pudo leer el fondo). Las comprobaciones que dependen del árbol quedan no evaluables.
   */
  treeUnavailable?: boolean;
  /** `true` si se vio un diálogo de aviso de cookies o privacidad. Sin él no se publica que un aviso cubriera la página. */
  noticeObserved?: boolean;
  /** `true` si al agotar la espera no había texto ni controles visibles: se habría leído una pantalla de carga. */
  notPainted?: boolean;
};

/** Datos de la carga que van a la evidencia. No contienen valores de la página. */
export type AccessibilityLoadContextV1 = {
  profile: PublicAuditAccessibilityProfileV1;
  loadNumber: AccessibilityConfirmationLoadNumberV1;
  requestedUrl: string;
  finalUrl: string;
  measuredAt: string;
  browser: { name: string; version: string };
  viewport: { width: number; height: number };
  /** Código técnico del estado de consentimiento observado sin interacción. */
  consentState: string;
};

const IMAGE_ALTERNATIVE_ATTRIBUTES = ["aria-label", "aria-labelledby", "title"] as const;

/**
 * Variante de la comprobación de imágenes para esta carga: `alt_attribute_only` si alguna imagen visible sin `alt` tiene
 * `aria-label`, `aria-labelledby` o `title`; en otro caso, `text_alternative`. Es una decisión del productor, pendiente
 * de aprobación en la spec.
 */
export function imageVariantOfSnapshotV1(elements: readonly PublicAuditAccessibilityElementV1[]): PublicAuditAccessibilityImageVariantV1 {
  const hasAlternativeAttributeWithoutAlt = elements.some(
    (element) =>
      !element.hidden &&
      isImageElement(element) &&
      attributeValueV1(element, "alt") === undefined &&
      IMAGE_ALTERNATIVE_ATTRIBUTES.some((name) => attributeValueV1(element, name) !== undefined),
  );
  return hasAlternativeAttributeWithoutAlt ? "alt_attribute_only" : "text_alternative";
}

/** Resultados de las comprobaciones pedidas, en el orden recibido. Nunca lanza por el contenido de la página. */
export function evaluateAccessibilityLoadV1(
  snapshot: AccessibilityPageSnapshotV1,
  context: AccessibilityLoadContextV1,
  codes: readonly PublicAuditAccessibilityCheckCodeV1[],
): PublicAuditAccessibilityLoadResultV1[] {
  const variant = imageVariantOfSnapshotV1(snapshot.elements);
  return codes.map((code) => toLoadResult(code, outcomeOf(code, snapshot, variant), context));
}

function outcomeOf(
  code: PublicAuditAccessibilityCheckCodeV1,
  snapshot: AccessibilityPageSnapshotV1,
  variant: PublicAuditAccessibilityImageVariantV1,
): PublicAuditAccessibilityCheckOutcomeV1 {
  const { observation, elements } = snapshot;
  switch (code) {
    case "language_not_declared":
      return checkPublicAuditV2AccessibilityLanguage({ observation, htmlLang: snapshot.htmlLang });
    case "page_title_missing":
      return checkPublicAuditV2AccessibilityPageTitle({ observation, title: snapshot.title });
    case "image_text_alternative_missing":
      if (snapshot.treeUnavailable === true) return blockedOutcome(unreadTreeReason(snapshot), variant);
      if (nothingToEvaluate(snapshot, isImageElement)) return blockedOutcome("element_not_evaluable", variant);
      return checkPublicAuditV2AccessibilityImageAlternatives({ observation, variant, elements });
    case "form_field_name_missing":
      if (snapshot.treeUnavailable === true) return blockedOutcome(unreadTreeReason(snapshot));
      if (nothingToEvaluate(snapshot, isFormFieldElement)) return blockedOutcome("element_not_evaluable");
      return checkPublicAuditV2AccessibilityFormFieldNames({ observation, elements });
    case "link_or_button_name_missing":
      if (snapshot.treeUnavailable === true) return blockedOutcome(unreadTreeReason(snapshot));
      if (nothingToEvaluate(snapshot, (element) => interactiveKindOf(element) !== null)) {
        return blockedOutcome("element_not_evaluable");
      }
      return checkPublicAuditV2AccessibilityLinkOrButtonNames({ observation, elements });
    case "viewport_zoom_restricted":
      return checkPublicAuditV2AccessibilityViewportZoom({ observation, viewportMeta: viewportMetaOf(elements) });
  }
}

/**
 * Una página observada pero sin pintar, o sin ningún elemento visible de la clase que mira la comprobación, no puede
 * darla por superada. La bloqueada conserva su propia causa.
 */
function nothingToEvaluate(
  { observation, elements, notPainted }: AccessibilityPageSnapshotV1,
  belongs: (element: PublicAuditAccessibilityElementV1) => boolean,
): boolean {
  if (observation.status === "blocked") return false;
  return notPainted === true || !elements.some((element) => !element.hidden && belongs(element));
}

/** La causa que nombra un aviso solo se publica si se observó uno. */
function unreadTreeReason({ noticeObserved }: AccessibilityPageSnapshotV1): PublicAuditAccessibilityReasonCodeV1 {
  return noticeObserved === true ? "notice_covering_page" : "element_not_evaluable";
}

function toLoadResult(
  code: PublicAuditAccessibilityCheckCodeV1,
  outcome: PublicAuditAccessibilityCheckOutcomeV1,
  context: AccessibilityLoadContextV1,
): PublicAuditAccessibilityLoadResultV1 {
  return {
    state: outcome.state,
    reasonCode: outcome.reasonCode,
    evidence: {
      ruleCode: code,
      engineVersion: PUBLIC_AUDIT_ACCESSIBILITY_ENGINE_VERSION_V1,
      requestedUrl: context.requestedUrl,
      finalUrl: context.finalUrl,
      measuredAt: context.measuredAt,
      browser: { ...context.browser },
      profile: context.profile,
      viewport: { ...context.viewport },
      loadNumber: context.loadNumber,
      consentState: context.consentState,
      candidates: outcome.candidates,
      screenshot: null,
    },
  };
}

function viewportMetaOf(elements: readonly PublicAuditAccessibilityElementV1[]): PublicAuditAccessibilityElementV1 | null {
  return (
    elements.find((element) => element.tag === "meta" && attributeValueV1(element, "name")?.trim().toLowerCase() === "viewport") ??
    null
  );
}

function isImageElement(element: PublicAuditAccessibilityElementV1): boolean {
  if (element.tag === "img") return true;
  return element.tag === "input" && attributeValueV1(element, "type")?.toLowerCase() === "image";
}
