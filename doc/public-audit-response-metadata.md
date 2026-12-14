# Metadatos de respuestas de navegación

La observación de navegación pública registra, por petición, el estado HTTP y su fase. También conserva el tipo de contenido normalizado, el tamaño declarado y, para redirecciones HTTP habituales, los hostnames de origen y destino enlazados con `Request.redirectedFrom()` de Chromium. Las rutas, parámetros de consulta y credenciales de `Location` no se guardan.

La cronología mantiene los límites de 400 peticiones por flujo y tres nombres de cookie por petición. Al superar esos límites, marca la observación como incompleta. Si no puede leer cabeceras, conserva el estado HTTP ya recibido y deja vacíos los metadatos que no pudo obtener.

## Privacidad y compatibilidad

Estos metadatos no incluyen cuerpos, valores de cabeceras, valores de cookies ni payloads. El lector acepta observaciones históricas que no tengan los tres campos nuevos; las observaciones generadas por el grabador actual sí los incluyen, con `null` cuando no hay un valor válido.

El host de `Location` por sí solo no demuestra que la auditoría haya seguido el destino. Un enlace del evento posterior de Chromium indica el salto observado; si ese evento está bloqueado o falla, se muestran el bloqueo o el fallo en sus metadatos. Cada nueva petición pasa de nuevo por el gate y por el proxy egress, que valida el DNS antes de conectar. Esto aún no modifica la nota ni el informe público. Tampoco se registran frames WebSocket en esta versión.

## Verificación de esta versión

Las pruebas locales específicas del timeline y de su contrato cubren metadatos válidos, malformados y sensibles. El smoke de Chromium real recorre el redirect entre hosts a través del proxy local, con DNS sintético y un servidor HTTPS de laboratorio. La suite completa del Worker y los 17 contratos del laboratorio pasaron. El análisis local de SonarQube también pasó su Quality Gate.
