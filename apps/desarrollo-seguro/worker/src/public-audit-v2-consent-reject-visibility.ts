/**
 * Visibilidad mínima de un control de rechazo (spec «Detección por estructura de la página»). Función pura: recibe la
 * medición ya tomada del navegador y decide. Un control solo cuenta como visible si cumple todas las condiciones.
 * Fail-closed: un valor no numérico (p. ej. opacidad NaN) o un viewport ausente cuentan como no visible.
 */

/** Tamaño mínimo de objetivo en píxeles CSS (WCAG 2.2, criterio 2.5.8, referencia técnica de UX). */
export const PUBLIC_AUDIT_V2_REJECT_MIN_TARGET_CSS_PX = 24;

export type PublicAuditV2Viewport = { width: number; height: number };

/** Caja renderizada del control en píxeles CSS, relativa al viewport. */
export type PublicAuditV2RejectControlBox = { x: number; y: number; width: number; height: number };

/**
 * Medición de un control tomada en el navegador. `visibility` es el valor calculado de CSS. `centerCovered` es true cuando
 * el elemento superior en el punto central de la caja no es el control ni uno de sus descendientes.
 */
export type PublicAuditV2RejectControlMeasure = {
  box: PublicAuditV2RejectControlBox;
  opacity: number;
  visibility: string;
  centerCovered: boolean;
};

/** Devuelve true solo si el control cumple las cinco condiciones de visibilidad mínima. */
export function isPublicAuditV2ConsentControlVisible(
  measure: PublicAuditV2RejectControlMeasure,
  viewport: PublicAuditV2Viewport | null,
): boolean {
  if (viewport === null) return false;
  return (
    intersectsViewport(measure.box, viewport) &&
    measure.opacity > 0 &&
    measure.visibility === "visible" &&
    !measure.centerCovered &&
    hasMinimumTargetSize(measure.box)
  );
}

/**
 * Control mostrado, para descartar controles ocultos en el paso de rechazo (sin el tamaño mínimo de objetivo). Cuenta como
 * oculto: caja vacía, fuera de la anchura del viewport (p. ej. desplazado a -10000 px), opacidad efectiva 0, visibilidad
 * distinta de `visible`, o un elemento encima de su centro. Un control bajo el pliegue (desplazado en vertical) sigue
 * contando como mostrado: el clic del paso lo lleva a la vista. Fail-closed: sin viewport no se muestra.
 */
export function isPublicAuditV2ControlShown(
  measure: PublicAuditV2RejectControlMeasure,
  viewport: PublicAuditV2Viewport | null,
): boolean {
  if (viewport === null) return false;
  const { x, width, height } = measure.box;
  const horizontallyInside = x < viewport.width && x + width > 0;
  return (
    width > 0 && height > 0 && horizontallyInside &&
    measure.opacity > 0 &&
    measure.visibility === "visible" &&
    !measure.centerCovered
  );
}

function intersectsViewport(box: PublicAuditV2RejectControlBox, viewport: PublicAuditV2Viewport): boolean {
  if (!(box.width > 0 && box.height > 0)) return false;
  return box.x < viewport.width && box.x + box.width > 0 && box.y < viewport.height && box.y + box.height > 0;
}

function hasMinimumTargetSize(box: PublicAuditV2RejectControlBox): boolean {
  return box.width >= PUBLIC_AUDIT_V2_REJECT_MIN_TARGET_CSS_PX && box.height >= PUBLIC_AUDIT_V2_REJECT_MIN_TARGET_CSS_PX;
}
