# Processor público V2

`createPublicAuditProcessorV2` coordina los puertos de una auditoría pública
V2 en memoria. Valida la claim, genera IDs correlacionados, fija el deadline,
ejecuta admisión, captura, composición inicial de Run, análisis Luna, evaluación
determinista, composición final y Report, y solicita limpieza antes de devolver
un resultado al loop.

El Processor no hace I/O ni crea por sí mismo el runtime. Admisión, captura,
proyección/ensamblaje, evaluación, Luna, Report y limpieza se inyectan mediante
puertos exactos. Los errores se reducen a etapas y códigos allowlisted; no se
devuelven mensajes de red, páginas o adapters. Una cancelación conserva la
etapa activa y una limpieza fallida impide devolver un agregado publicable.

La captura debe producir el bundle V2 con la identidad de la claim. La
evaluación determinista es obligatoria: el Processor no inventa findings ni
acepta que esa evaluación reemplace los advisories de Luna. Luna aporta
advisories no puntuables. Los IDs de análisis, Run, request y Report deben
permanecer correlacionados hasta la composición del informe.

## Composición pura y estado

`createPublicAuditProcessorCompositionV2` conecta los composers reales de Run,
assessment determinista y Report. Recibe una validación causal confiable y la
usa para el assessment y el Report; también conserva el contexto de la URL
solicitada y los IDs que genera el Processor. La evaluación determinista
produce actualmente solo la observación acreditada de 404 de la URL solicitada.

Una prueba de integración recorre Processor → Worker loop → publisher C4
controlado y verifica correlación, lease, progreso y cleanup. La prueba de
composición pura ejecuta Run, assessment y Report sobre una captura incompleta;
comprueba que no se publique una nota y que los composers lean el catálogo
causal compartido. Esa fixture no contiene un hallazgo y no invoca
`validateCausalGroup`; la evaluación causal 404 se cubre en sus pruebas
específicas. El publisher C4 de integración sigue siendo un doble, no verifica
la transacción SQL.

Estos componentes todavía no procesan análisis en producción ni son un
fallback para auditorías legacy. Permanecen pendientes la composición de
admisión, captura Chromium, Luna, fuentes y cleanup reales, así como la
integración con PostgreSQL/API y el informe presentado. El entrypoint público
permanece deshabilitado hasta que los runtime y gates necesarios estén
verificados.

En este bloque, las pruebas focalizadas del Processor/Worker y de lectura
Persistencia/API pasan, además de typecheck y lint de Worker y Persistencia. La
suite Worker completa no se pudo validar en el sandbox: varios tests fallaron
por `EPERM` al abrir sockets Unix temporales y por runtime Docker no disponible;
no se atribuyen esos fallos al cambio ni se declara la suite como verde. No se
validaron PostgreSQL real, Chromium/Docker, SonarQube, Lighthouse ni producción.
