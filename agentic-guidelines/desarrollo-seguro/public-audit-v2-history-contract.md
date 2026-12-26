# Contrato de respuesta del historial público V2

## Alcance
Validación en la web de la respuesta de `GET /api/desarrollo-seguro/v1/public-audit-v2/domains/{dominio}/history`, implementada en `apps/desarrollo-seguro/web/src/public-audit-v2/public-audit-v2-api.ts` (`parseHistory`). No cambia el producto ni la API: solo fija y prueba el contrato ya implementado.

## Límites
- Entrada: el dominio se normaliza con `normalizePublicAuditHostname` antes de la petición; una entrada inválida no produce petición.
- Cuerpo: máximo 64 KiB, UTF-8 JSON válido. Se rechaza antes de parsear.
- Lista: array con como máximo 12 entradas, sin IDs duplicados (sin distinguir mayúsculas) y ordenada de más reciente a más antigua (igualdad permitida).

## Comportamiento
Cada entrada debe tener exactamente las claves `reportId`, `hostname`, `status`, `completedAt`, `score`, `methodology`, y:
- `reportId`: UUID versión 1-8 con variante RFC; se devuelve en minúsculas.
- `hostname`: igual al dominio solicitado ya normalizado.
- `status`: `complete`, `incomplete` o `failed`.
- `completedAt`: UTC canónico (`toISOString()` idéntico al valor recibido).
- `score`: `null` o entero entre 0 y 100 (sin cadenas, booleanos, decimales ni infinitos).
- `methodology`: `current` o `previous`.

Cualquier violación lanza `PublicAuditV2ReadApiError` con código `invalid_response`. Fallos de red o respuesta no correcta lanzan `http_error` (con `status` si lo hay). Una entrada no válida invalida toda la lista; no se descartan entradas en silencio.

## Criterios de aceptación
1. Lista vacía y lista de 12 entradas aceptadas; 13 rechazadas.
2. Payload que no es array, o con elementos no objeto o arrays anidados: rechazado.
3. Cuerpo mayor de 64 KiB o JSON inválido: rechazado.
4. Duplicados, orden incorrecto, fechas no canónicas, estados desconocidos e IDs no UUID: rechazados.
5. Scores fuera de 0-100, no enteros o de tipo no numérico: rechazados; 0 y 100 aceptados.
6. Dominio de entrada inválido: `invalid_input` sin petición.
7. Error de red y estado HTTP no correcto: `http_error`.

## Pruebas
`apps/desarrollo-seguro/web/src/public-audit-v2/public-audit-v2-history-contract.spec.ts` (contrato de módulo, mediante `fetch` simulado) y `public-audit-v2-api.spec.ts` (existente).

## Pendiente del abogado
Ninguno: el contrato es técnico y no contiene textos publicables.

## API: una fila guardada que no se puede leer (H1, nodo/AUTO1, 2026-12-25)
En producción varios dominios respondían `503` en el historial y el fallo no dejaba ningún dato de la causa.

- Una fila ilegible (columnas que no cuadran con su informe, u hechos, ejecución o informe que no pasan su parser) se excluye de la lista y deja un aviso `public_audit_v2_stored_report_unreadable` con: `reportId`, etapa (`row`, `aggregate`, `capture_facts`, `run`, `report`), paso y nombres de campo cuando el parser los da, versión de rúbrica y de reglas y `completedAt`. Nunca valores ni mensajes de terceros.
- Si ninguna fila se puede leer, la respuesta es la lista vacía (encargo H1): el aviso del log es lo que distingue ese caso de un dominio sin historial.
- Siguen siendo `503` para toda la respuesta: una fila de otro dominio, más de 12 filas, IDs duplicados, orden incorrecto y el fallo de lectura de la base de datos (registrado como `public_audit_v2_history_read_failed`, con su código).
- `GET .../reports/<id>` sigue respondiendo `503` ante un informe ilegible y deja `public_audit_v2_report_read_failed` con el mismo diagnóstico.
- Pruebas: `public-audit-v2-read.service.spec.ts` y `public-audit-v2-postgres-reader.spec.ts`.
