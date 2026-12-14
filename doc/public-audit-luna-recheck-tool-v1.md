# Rechecks deterministas solicitados por Luna

`createPublicAuditLunaRecheckToolV1` acepta una respuesta validada de Luna y,
como máximo, ejecuta una comprobación determinista ya permitida para un host
que el run observó. El control escoge la operación fija; el modelo no puede
elegir URL, path, método, headers ni payload. La fase solicitada se conserva
como contexto y no convierte una prueba de red en prueba de consentimiento.

La respuesta contiene únicamente métricas y valores allowlisted por control,
contadores y causas seguras. No devuelve IP, body, cabeceras crudas, URLs,
excepciones ni valores inesperados del observador. Si la medición queda vacía,
el resultado es `unavailable` con `observation_empty`; nunca se declara éxito.
Una cancelación evita la operación o descarta su resultado.

Este broker no modifica la observación original, no vuelve a llamar a Luna ni
está conectado todavía a jobs o informes. La integración con el run y la
persistencia se hará cuando el contrato de observación y de ejecución se
componga en T12. Más límites en
[`public-audit-luna-recheck-tool-v1.md`](../agentic-guidelines/desarrollo-seguro/public-audit-luna-recheck-tool-v1.md).
