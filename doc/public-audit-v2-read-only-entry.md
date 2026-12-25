# Entrada de `/app/v2/`

La web no ofrece historial de análisis. Las direcciones antiguas (`/app/v2/?view=history` y
`/app/v2/?audit-host=<dominio>`) abren **Solicitar análisis** con el dominio ya escrito; no se
solicita nada hasta pulsar **Auditar**.

En un informe, **Analizar otra web** lleva a la entrada y **Volver a analizar esta** la abre con su
dominio escrito. Un informe se abre por su dirección (`?audit-report=<id>&audit-host=<dominio>`).

La API de lectura conserva la consulta de historial, sin uso visible en la web.
