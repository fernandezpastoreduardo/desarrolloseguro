# Fuentes oficiales del motor de auditoría pública

El paquete Core mantiene una instantánea versionada con tres referencias
oficiales que ya utiliza el catálogo jurídico existente: el RGPD, el texto
consolidado de la LOPDGDD y la resolución AEPD PA-00027-2024. Cada entrada
identifica el emisor, título, URL, jurisdicción, idioma, revisión y cuándo se
revisó su ficha. El código está en
`apps/desarrollo-seguro/core/src/public-audit-source-catalog-v1.ts`.

El registro conserva metadatos de procedencia, no copias de documentos. Las
licencias se marcan como no declaradas por el editor cuando no se verificó un
permiso expreso de redistribución. La fecha de revisión documenta esta
comprobación inicial y no garantiza que la fuente permanezca vigente.

La consolidación de la LOPDGDD se presenta como informativa; para usos
jurídicos prevalece la publicación oficial. La resolución AEPD es un caso
concreto: debe leerse en su contexto y no demuestra por sí sola una regla
general. La presencia de una fuente no valida automáticamente las reglas que la
citan ni determina que sean aplicables a un sitio auditado.

Este catálogo todavía no alimenta las ejecuciones, los hallazgos, Luna ni la
API. No hace descargas ni almacena el contenido de las fuentes.
