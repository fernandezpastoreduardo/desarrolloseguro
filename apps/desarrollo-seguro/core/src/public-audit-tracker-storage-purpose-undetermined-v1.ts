/**
 * Nombres de cookie o clave de almacenamiento cuya finalidad no está determinada por el catálogo (dictamen jurídico
 * del 2026-12-18). Un nombre de esta lista, del proveedor indicado, no genera hallazgo legal acreditado en las reglas
 * de almacenamiento (regla A y `tracker_storage_after_reject_v1`), pero sus filas siguen publicándose como hechos medidos.
 *
 * Criterio: el nombre aparece en la documentación oficial del proveedor como estado de encuestas
 * (`_hjClosedSurveyInvites`, `_hjDonePolls`, `_hjMinimizedPolls`), y no como identificador de seguimiento por sí
 * mismo. No están exentas: su finalidad no se ha determinado.
 *
 * Las comprobaciones técnicas de Hotjar (`_hjCookieTest`, `_hjLocalStorageTest`, `_hjSessionStorageTest`, `_hjTLDTest`)
 * NO están en esta lista: el dictamen jurídico del 2026-12-18 las considera almacenamiento no necesario y generan
 * hallazgo, aunque no guarden identificador. Decisión del desarrollador del 2026-12-18 (ampliación): no son exentas.
 *
 * Fuentes: documentación oficial de Hotjar sobre cookies del código de seguimiento
 * (https://help.hotjar.com/hc/en-us/articles/36819973371409-Cookies-Set-by-the-Hotjar-Tracking-Code) y dictamen
 * jurídico del 2026-12-18 con su ampliación. Lista cerrada y versionada: cambiarla requiere decisión del desarrollador.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-legal-tracker-findings.md
 */
export const PUBLIC_AUDIT_TRACKER_STORAGE_PURPOSE_UNDETERMINED_NAMES_V1: Readonly<Record<string, readonly string[]>> = {
  hotjar: [
    "_hjClosedSurveyInvites",
    "_hjDonePolls",
    "_hjMinimizedPolls",
  ],
};

/**
 * True si el nombre de la fila (cookie `name` o clave `keyName`) pertenece a la lista del proveedor indicado.
 * Coincidencia exacta tras normalizar a minúsculas; un nombre de otro proveedor no se excluye.
 */
export function isPurposeUndeterminedStorageNameV1(providerId: string, name: string): boolean {
  if (!Object.hasOwn(PUBLIC_AUDIT_TRACKER_STORAGE_PURPOSE_UNDETERMINED_NAMES_V1, providerId)) return false;
  const normalized = name.toLowerCase();
  return PUBLIC_AUDIT_TRACKER_STORAGE_PURPOSE_UNDETERMINED_NAMES_V1[providerId]!
    .some((listed) => listed.toLowerCase() === normalized);
}
