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

function intersectsViewport(box: PublicAuditV2RejectControlBox, viewport: PublicAuditV2Viewport): boolean {
  if (!(box.width > 0 && box.height > 0)) return false;
  return box.x < viewport.width && box.x + box.width > 0 && box.y < viewport.height && box.y + box.height > 0;
}

function hasMinimumTargetSize(box: PublicAuditV2RejectControlBox): boolean {
  return box.width >= PUBLIC_AUDIT_V2_REJECT_MIN_TARGET_CSS_PX && box.height >= PUBLIC_AUDIT_V2_REJECT_MIN_TARGET_CSS_PX;
}
