/**
 * Límites de la lectura de cadenas TCF (pieza C de la línea de interés legítimo). Acotan el trabajo y la memoria de la
 * decodificación; una cadena que los supere produce «no evaluable», nunca un recorte silencioso.
 */

/** Longitud máxima aceptada de la cadena completa, con sus segmentos y separadores. */
export const PUBLIC_AUDIT_V2_TCF_MAX_STRING_LENGTH = 8192;

/** Segmentos admitidos: núcleo, disclosedVendors y PublisherTC. Cualquier otro cuenta contra este límite. */
export const PUBLIC_AUDIT_V2_TCF_MAX_SEGMENTS = 3;

/** Identificador máximo de proveedor (campo MaxVendorId de 16 bits). */
export const PUBLIC_AUDIT_V2_TCF_MAX_VENDOR_ID = 65535;

/** Número de finalidades representables en los campos de 24 bits del núcleo y de PublisherTC. */
export const PUBLIC_AUDIT_V2_TCF_MAX_PURPOSE_ID = 24;

/** Única versión de cadena que se decodifica. */
export const PUBLIC_AUDIT_V2_TCF_SUPPORTED_VERSION = 2;
