/**
 * Textos de la presentación del reconocimiento visual de Luna (spec `public-audit-v2-luna-vision.md`, LV6).
 * La línea de método es la decidida por el desarrollador (sección 8, «Publicación»); el descargo es el literal del
 * dictamen n.º 10 (se reutiliza `NO_NOTICE_SPECIFIC_DISCLAIMER`). No hay prompt, modelo ni motivos internos.
 */

/** Plantilla literal de la spec: «reconocimiento visual asistido por IA, criterios vN». */
export function lunaVisionMethodLine(criteriaVersion: string): string {
  return `reconocimiento visual asistido por IA, criterios ${criteriaVersion}`;
}

/** Dictamen n.º 19, LV6-1 (sustituye al texto previo). Se refiere a elementos de la interfaz web, no a reconocimiento facial. */
export const LUNA_VISION_HEADING = "Reconocimiento visual asistido por IA";

/** Dictamen n.º 19, LV6-2: aprobado literal. */
export const LUNA_VISION_METHOD_LABEL = "Método:";

/**
 * Dictamen n.º 19, B3 nivel 1: descargo breve, siempre visible (fuera del plegable) cuando la fila de Luna está presente.
 * El nivel 2 (método, versión de criterios, descargo completo del dictamen n.º 10) va en «Cómo se hizo».
 */
export const LUNA_VISION_BRIEF_DISCLAIMER =
  "El reconocimiento visual asistido por inteligencia artificial es una técnica complementaria de observación. La ausencia de detección de un elemento no acredita por sí sola su inexistencia.";
