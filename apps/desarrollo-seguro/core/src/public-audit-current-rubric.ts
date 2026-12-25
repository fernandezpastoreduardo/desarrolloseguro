import { PUBLIC_AUDIT_RUBRIC_VERSION_V3 } from "./public-audit-rubric-v3.js";

/**
 * Versión de la rúbrica EN VIGOR: la que escribe el worker en los informes nuevos y con la que la web decide si un informe
 * es de una metodología ya sustituida (aviso «Rúbrica anterior»). Una sola constante compartida: no depende de banderas.
 *
 * Con la dimensión Seguridad encendida (LOTE5) el worker publica `public-audit-rubric-v3` (test del worker: debe coincidir con esta
 * constante). Los informes v2 muestran el aviso «Rúbrica anterior» y los v3 no. Web y worker se despliegan juntos.
 */
export const PUBLIC_AUDIT_CURRENT_RUBRIC_VERSION: string = PUBLIC_AUDIT_RUBRIC_VERSION_V3;
