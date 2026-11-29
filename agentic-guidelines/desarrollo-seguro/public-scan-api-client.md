# Cliente HTTP del portal público

## Objetivo

Extraer las cinco operaciones HTTP del portal público a un módulo de transporte
independiente de React. Este slice crea una frontera comprobable para la fase P4;
la navegación, estado de pantalla, autorización, polling y reintento permanecen en
el componente hasta una extracción separada.

## Alcance

- GET de informe por identificador.
- GET de estado para una URL exacta.
- GET de estado de un trabajo activo por `jobId`.
- GET de historial por hostname.
- POST de solicitud autorizada con `{ authorized: true, targetUrl }`.
- Validar las respuestas con los esquemas compartidos del portal y propagar fallos
  tipados que no expongan cuerpos, URLs ni datos libres del servidor.
- Permitir inyectar `fetch` para probar método, URL, opciones y respuestas. La
  instancia de producto delega a `globalThis.fetch` al momento de cada llamada.

## Límites de comportamiento

- Mantener rutas, codificación de hostname/ID/query, headers, `credentials: omit`,
  `cache: no-store`, content-type, body JSON y `AbortSignal` del polling.
- Mantener la respuesta HTTP 429 de lectura: interpretar solo `Retry-After` entero
  entre 1 y 3600 segundos; cualquier otro valor conserva el mensaje genérico actual.
- No cambiar estados del portal, copy, autorización, contador de polling, intervalos,
  visibilidad del informe, puntuaciones ni conclusiones legales.
- Historial sigue siendo opcional para el informe; su fallo se maneja en la capa
  llamante como lista vacía. Fallos del resto de solicitudes conservan los estados
  y mensajes actuales.
- No añadir dependencias ni modificar la API del servidor.

## Criterios de aceptación

1. Pruebas unitarias del cliente cubren las cinco operaciones y verifican sus
   métodos, rutas, query, headers, credenciales, cache, body y señal de aborto.
2. Respuestas JSON malformadas, esquema incorrecto o identidad discordante fallan
   sin exponer el cuerpo del servidor ni datos de la petición en el error.
3. 429 conserva los límites y el mensaje existente de `Retry-After`.
4. La suite del portal confirma que siguen funcionando consulta, solicitud,
   polling, informe terminal y reintento real sin recargar.
5. Los bundles y el componente no contienen una segunda implementación del
   transporte para las cinco operaciones.
6. No cambian criterios de auditoría, resultados, puntuaciones ni textos jurídicos.

## Verificación

Ejecutar primero las pruebas unitarias del cliente y del componente web; después
los gates de calidad, E2E y el laboratorio integral P1 sobre el árbol completo.
Comparar explícitamente el comportamiento HTTP anterior y posterior. CI es la
puerta final, no el mecanismo para descubrir el contrato.
