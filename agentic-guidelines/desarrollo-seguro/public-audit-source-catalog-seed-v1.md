# Semilla del registro de fuentes públicas v1

## Alcance de T09-B

Añadir un catálogo inmutable de metadatos para las tres fuentes oficiales que
ya aparecen en `provider-legal-rules.ts`: texto del RGPD, texto consolidado de
la LOPDGDD y resolución AEPD PA-00027-2024. Mantener sus referencias
individuales al margen de las reglas legales existentes. No modificar la
interpretación, vigencia o aplicación de esas reglas.

El catálogo no descarga ni copia documentos, no guarda extractos ni cuerpos,
no se conecta a Luna, a la ejecución de auditoría, a persistencia o a API, y no
migra el catálogo de conocimiento de privacidad ni otros documentos de
proveedores. Una resolución individual sirve como referencia del caso citado;
por sí sola no acredita una regla general. La consolidación de la LOPDGDD se
identifica como informativa; para fines jurídicos prevalece su publicación
oficial.

## Registro de metadatos

- Usa el contrato `public-audit-source-registry-v1` y sus restricciones sin
  relajarlas.
- Registra una versión inicial estable para cada una de las tres fuentes, con
  emisor, título, URL oficial canónica, jurisdicción, idioma, revisión, licencia
  y fechas de recuperación y revisión.
- Usa `not-stated-by-publisher` si el emisor no declara una licencia aplicable;
  no infieras permiso de redistribución a partir de que la URL sea pública.
- La fecha de recuperación y revisión refleja la comprobación realizada para
  este catálogo. No implica monitorización posterior ni garantía de vigencia.
- No se añade digest ni contenido capturado: quedan fuera de este incremento.

## Aceptación

1. Las tres referencias oficiales están incluidas y cada entrada pasa el parser
   del registro v1.
2. Los tests comprueban exactamente las refs esperadas, orden, URL canónica,
   fecha, clase, jurisdicción e idioma; rechazan metadatos incompletos o
   duplicados.
3. La fuente AEPD conserva una advertencia explícita sobre el alcance de una
   resolución particular y no se modifica ninguna regla jurídica existente.
4. No se descargan documentos, añaden dependencias ni integran fuentes con
   Luna, auditorías, API o persistencia.
5. Suite Core, typecheck, lint, build y SonarQube local pasan.
6. El documento humano describe el catálogo y sus límites en `doc/`.

## Límites

Esta semilla no valida que las reglas existentes sean jurídicamente correctas,
no determina sanciones, no afirma que la lista de fuentes sea exhaustiva y no
habilita recuperación automática. Las fuentes y sus versiones deberán
revisarse antes de usarlas para una conclusión nueva.
