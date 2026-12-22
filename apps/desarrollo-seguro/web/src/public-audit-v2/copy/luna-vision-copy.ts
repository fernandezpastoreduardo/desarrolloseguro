/**
 * Textos de la presentación del reconocimiento visual de Luna (spec `public-audit-v2-luna-vision.md`, LV6).
 * La línea de método es la decidida por el desarrollador (sección 8, «Publicación»); el descargo es el literal del
 * dictamen n.º 10 (se reutiliza `NO_NOTICE_SPECIFIC_DISCLAIMER`). No hay prompt, modelo ni motivos internos.
 */

/** Plantilla literal de la spec: «reconocimiento visual asistido por IA, criterios vN». */
export function lunaVisionMethodLine(criteriaVersion: string): string {
  return `reconocimiento visual asistido por IA, criterios ${criteriaVersion}`;
}

// PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (LV6-1)
export const LUNA_VISION_HEADING = "Reconocimiento visual";

// PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (LV6-2)
export const LUNA_VISION_METHOD_LABEL = "Método:";

/** Textos provisionales por Id de la lista del abogado. La prueba exige que la lista y estos textos coincidan. */
export const LUNA_VISION_PROVISIONAL_TEXTS: Readonly<Record<string, string>> = {
  "LV6-1": LUNA_VISION_HEADING,
  "LV6-2": LUNA_VISION_METHOD_LABEL,
};
