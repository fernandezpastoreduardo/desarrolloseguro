# Metadatos de solicitudes de auditoría pública

La cronología de red registra el tipo MIME y el `Content-Length` declarado por
cada solicitud cuando el navegador facilita esos encabezados. El MIME se
normaliza al tipo/subtipo en minúsculas; la longitud se acepta solo como entero
decimal seguro no negativo. Los valores ausentes o mal formados quedan como
`null`.

La longitud es la que declara el encabezado, no una medición independiente del
cuerpo. El observador no lee ni conserva el payload ni valores de encabezados;
continúa registrando por separado nombres de cookies y metadatos de respuesta.
Estos campos son opcionales al leer eventos históricos y aparecen en los nuevos
eventos del navegador.

Esta observación de metadatos no lee ni conserva payloads. La selección de
originales, sus límites (1 MiB por artefacto y 16 MiB por run), el volumen
cifrado y el lector de Operaciones ya están definidos en el contrato de
custodia; la escritura, retención y lectura auditada aún no están conectadas al
recorrido de auditoría ni activas en producción.
