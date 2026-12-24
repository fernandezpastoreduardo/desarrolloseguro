/**
 * Textos literales del dictamen 34, sección B2 (cookie _ga y petición indeterminada a un dominio de Google).
 * Son el texto aprobado por el abogado: no se reescriben. Copia del dictamen:
 * agentic-guidelines/desarrollo-seguro/legal-dictamen-34.md (la prueba `public-audit-v2-ga-dictamen-34-texts.spec.ts`
 * comprueba que coinciden con ella).
 */

/** Petición a un dominio de Google sin producto confirmado: texto de la petición indeterminada. */
export const GA_UNDETERMINED_REQUEST_TEXT =
  "Se observó una petición a un dominio asociado a servicios de Google que incluía un identificador o parámetro de correlación. No se ha podido confirmar mediante documentación actual el producto concreto ni su finalidad efectiva.";

/** Cookie _ga reconocida (nombre, observación y contexto de Google Analytics o Google Tag). */
export const GA_COOKIE_TEXT =
  "Se observó una cookie _ga, que la documentación de Google describe como identificador de cliente utilizado para distinguir usuarios y sesiones en Google Analytics.";

/** Dictamen 35, punto 3: texto interno sobre el contexto auxiliar (Tag Manager y gtag.js). */
export const GA_AUXILIARY_CONTEXT_TEXT =
  "La presencia de Google Tag Manager o de gtag.js se considera contexto auxiliar y no prueba por sí sola que la cookie _ga pertenezca a Google Analytics.";
