# Contenedor de captura pública v1

El módulo de Worker `publicAuditCaptureContainerArgumentsV1` prepara un
array de argumentos Docker para el capturador público. Valida el nombre del
contenedor, la red interna efímera del análisis y la referencia de imagen antes
de construirlo. Fija usuario no privilegiado, filesystem read-only, límites de
CPU/memoria/procesos, ausencia de capabilities, `/tmp` temporal y ausencia de
logs Docker y montajes del host.

La topología aprobada usa una red Docker `internal` por análisis: browser y
proxy del análisis comparten esa red, mientras solo el proxy se conecta a la
red egress controlada. El capturador no obtiene una ruta directa a Internet ni
acepta el endpoint del proxy desde la solicitud de análisis.

Por ahora el módulo solo construye argumentos: no crea redes, no lanza el proxy
ni el contenedor y no está conectado a la cola pública. La integración y sus
pruebas de conexión exclusivamente por proxy están especificadas en
[`public-audit-capture-runtime-network-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-capture-runtime-network-v1.md).
Las pruebas unitarias del constructor no acreditan aislamiento Docker en
ejecución. La auditoría privada/legacy continúa con sus argumentos y
`--network none` vigentes, sin usar el capturador nuevo como fallback.
