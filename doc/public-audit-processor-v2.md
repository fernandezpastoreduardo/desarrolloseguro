# Processor público V2

`createPublicAuditProcessorV2` coordina los puertos de una auditoría pública
V2 en memoria. Valida la claim, genera IDs correlacionados, fija el deadline,
ejecuta admisión, captura, composición inicial de Run, análisis Luna, evaluación
determinista, composición final y Report, y solicita limpieza antes de devolver
un resultado al loop.

`createPublicAuditProcessorAdmissionV2` implementa la validación local de la
claim y del target inicial. Exige la URL HTTPS canónica definida por Core, un
hostname coincidente, requestId UUIDv4, señal activa y deadline futuro. Llama a
la política local `authorizePrivacyTarget` para la autorización de esquema,
puerto y host, y devuelve el mismo target inicial ligado a las ramas de rechazo
y aceptación/retiro. No resuelve DNS ni prueba destinos; tampoco abre recursos
ni se conecta a un runtime. La URL inicial sigue siendo HTTPS según el contrato
Core, aunque la política general permita HTTP para otros usos.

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
comprueba que el informe compuesto deja el score en `not_evaluable` con valor
nulo y que los composers lean el catálogo causal compartido. Esa fixture no
contiene un hallazgo y no invoca `validateCausalGroup`; la evaluación causal
404 se cubre en sus pruebas específicas. El publisher C4 de integración sigue
siendo un doble, no verifica la transacción SQL.

Otra prueba ejecuta `Processor.execute` a través del adapter real de admisión y
los composers reales de Run, assessment y Report. Capture, Luna, Run final y
cleanup son controlados por la prueba. Comprueba el contexto inicial exacto,
correlación de IDs, resultado incompleto con score nulo y cleanup. Luna devuelve
advisories vacíos en esta fixture, así que no cubre la propagación de advisories.

Estos componentes todavía no procesan análisis en producción ni son un
fallback para auditorías legacy. La admisión y composers están conectados en
una prueba controlada, pero siguen pendientes su composición de entrypoint y
las conexiones reales de captura Chromium, Luna, fuentes y cleanup. También
falta integrar el Processor con PostgreSQL/API y presentar el informe. Las
rutas V2 de lectura API tienen pruebas de proyección, pero no están conectadas
de extremo a extremo con una ejecución del Processor. El entrypoint público
permanece deshabilitado hasta que los runtime y gates necesarios estén
verificados.

La admisión V2 tiene pruebas unitarias para URL/hostname cruzados, targets
privados o no soportados, IDs, cancelación, deadline y enlace exacto de ambas
ramas. Es un adaptador puro sin pruebas de red/DNS porque no realiza esos pasos.

En este bloque, las pruebas focalizadas del Processor/Worker y de lectura
Persistencia/API pasan, además de typecheck y lint de Worker y Persistencia. La
suite Worker completa no se pudo validar en el sandbox: varios tests fallaron
por `EPERM` al abrir sockets Unix temporales y por runtime Docker no disponible;
no se atribuyen esos fallos al cambio ni se declara la suite como verde. No se
validaron PostgreSQL real, Chromium/Docker, SonarQube, Lighthouse ni producción.
