# Persistencia del informe de auditoría pública v2

La migración `090_public_audit_report_v2.sql` añade a cada fila de informe
público dos sidecars privados: `run_json` y `capture_facts_json`. El DTO
`public-audit-published-report-v2` permanece en `report_json`. Las filas
históricas V1 conservan `report_json` y dejan ambos sidecars a `NULL`; los
lectores siguen validándolas con el parser V1. Los informes nuevos V2 requieren
las tres partes y se validan de forma estricta antes de escribir y después de
leer.

La migración forward-only `091_distinct_public_audit_v2_report_id.sql` añade
una constraint que exige `reportId` distinto de `runId` para los informes V2.
Los informes V1 mantienen su regla anterior. Un intento de publicación SQL que
iguale ambos identificadores falla atómicamente y deja sin cambios el informe
y el job.

El processor genera `reportId` antes de validar el informe. Persistencia guarda
ese mismo UUID como clave de fila y mantiene separado el `runId` correlacionado
con RunV2 y FactsV2. El public worker publica el agregado mediante una operación
atómica bajo lease, junto con el cierre del job. Un replay idéntico es
idempotente; un ID repetido con distinto informe, Run o Facts falla.

FactsV2 es metadata allowlisted: hostnames, secuencias, fases, estados,
timestamps de observación, conteos DNS y causas tipadas. Este almacenamiento no
guarda URL completa, path/query, IP, cookies, cabeceras arbitrarias, cuerpos,
payloads, frames o tráfico original. El tamaño compacto UTF-8 del agregado tiene
un máximo de 16 MiB; SQL aplica además un guard de 16 MiB a la representación
de texto de JSONB. Como esa representación incluye espacios de formato, SQL
puede rechazar de forma conservadora un agregado compacto algo menor de 16 MiB.
Este guard también cubre llamadas directas al publisher que no pasen por el
store TypeScript.

El reader interno de persistencia revalida esquema, correlaciones, referencias,
proyecciones y rúbrica. La verificación causal que depende de la URL exacta y
el contexto de admisión se realiza durante la publicación, cuando ese contexto
existe; la lectura no lo reconstruye ni infiere causalidad desde un hostname.
Las reglas causales disponibles se pasan desde un catálogo confiable; no se
derivan de los grupos del informe.

Las columnas sidecar viven en la misma fila que el informe y desaparecen en las
mismas purgas existentes: historial visible de hasta 12 resultados, purga de
inactividad vigente y purga general de informes. No cambian los informes
históricos, scheduler, sellos, certificados ni los contratos privados. La
integración del API que selecciona V1/V2 y devuelve solo el DTO `report` es un
incremento posterior; esta persistencia todavía no habilita una respuesta
HTTP V2.

## Verificación

La suite PostgreSQL de `public-audit-report-store.postgres.spec.ts` valida
migración desde cero, escritura bajo lease, rollback, replay, lectura V1/V2,
sidecars incompletos o cruzados, rechazo por SQL directo de agregados superiores
a 16 MiB, retención y columnas indexadas. Las suites de
`provision-database.postgres.spec.ts` y
`production-provision-database.postgres.spec.ts` comprueban los grants: solo el
public worker puede invocar el publisher V2; el writer interno no queda
ejecutable por `PUBLIC`, API, worker privado ni login del public worker.
