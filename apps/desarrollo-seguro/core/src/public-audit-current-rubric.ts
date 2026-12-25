import { PUBLIC_AUDIT_RUBRIC_VERSION_V2 } from "./public-audit-rubric-v2.js";

/**
 * Versión de la rúbrica EN VIGOR: la que escribe el worker en los informes nuevos y con la que la web decide si un informe
 * es de una metodología ya sustituida (aviso «Rúbrica anterior»). Una sola constante compartida: no depende de banderas.
 *
 * Al encender la dimensión Seguridad (LOTE5, `public-audit-rubric-v3`), este valor pasa a `PUBLIC_AUDIT_RUBRIC_VERSION_V3`
 * en el MISMO cambio que hace que el worker publique v3 (el test de worker lo comprueba). Desde entonces los informes v2
 * con `scoreV3` muestran el aviso y los v3 no. Se despliegan juntos web y worker.
 */
export const PUBLIC_AUDIT_CURRENT_RUBRIC_VERSION: string = PUBLIC_AUDIT_RUBRIC_VERSION_V2;
