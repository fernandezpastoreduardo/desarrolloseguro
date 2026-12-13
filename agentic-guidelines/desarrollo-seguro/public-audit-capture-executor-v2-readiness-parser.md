# Parser de readiness del executor V2

## Objetivo y límites

Consumir incrementalmente stdout de fixture o proxy y confirmar únicamente el
marker de readiness exacto para el rol y `runId` esperados. El módulo es puro:
no crea procesos, no habla con Docker, no configura timers ni cancellation,
no valida conectividad, no conserva stdout y no decide cleanup.

## Contrato

- `createLabExecutorV2ReadinessMarkerParser({ role, runId })` acepta solo los
  roles `fixture` o `proxy` y un UUID v4 canónico en minúsculas.
- Devuelve `push(chunk)` y `finish()`. `chunk` debe ser `Uint8Array` (incluido
  `Buffer`). `push` devuelve `pending` hasta recibir el marker completo, luego
  `ready`. `finish` solo termina sin error después de un marker completo.
- Fixture espera exactamente
  `DS_LAB_V2_FIXTURE_READY <runId>\n`; proxy espera exactamente
  `DS_LAB_V2_PROXY_READY <runId>\n`. La entrada se compara como bytes ASCII,
  sin convertir chunks a string ni acumularlos. El estado guarda solo la
  posición actual y si el marker terminó.
- El máximo aceptado es la longitud del marker esperado, inferior a 64 bytes.
  Un chunk que excede los bytes restantes, byte no coincidente, CR/CRLF, LF
  temprano, marker de otro rol/ejecución, prefijo/sufijo, segunda línea,
  cualquier byte posterior al marker o EOF antes de completar falla cerrado
  con `lab_executor_v2_readiness_marker_invalid`. El error no incluye bytes,
  texto ni contenido de chunks.
- Chunks vacíos no cambian el estado. Después del marker, el consumidor debe
  seguir drenando stdout; cualquier byte posterior invalida la ejecución y el
  lifecycle futuro debe matar su proceso attach y entrar a cleanup ownership-
  checked. Este módulo no marca por sí solo un proceso como definitivamente
  listo: el marker es provisional mientras el proceso siga vivo. `finish()`
  exitoso es idempotente; después de él cualquier `push`, incluso vacío,
  invalida el parser. Antes de `finish()`, un `push` vacío no cambia el estado.

## Pruebas y aceptación

- Aceptar el marker entero y cada fragmentación posible, incluido el corte
  antes de LF; aceptar chunks vacíos.
- Rechazar rol/UUID inválidos, bytes no ASCII, marker de rol o ejecución
  distintos, CRLF, LF temprano, prefijos, sufijos, salida adicional en el
  mismo chunk o en uno posterior, EOF vacío/parcial y chunks mayores que el
  máximo restante. No filtrar contenido en errores.
- Verificar que `push` y `finish` son deterministas después de la finalización
  y que el límite se aplica antes de recorrer los bytes recibidos.
- Contrato Node sin Docker ni sockets, lint Worker y `git diff --check` verdes.
  No implica lifecycle, readiness de red, build de imagen o prueba de captura.
