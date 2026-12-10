# Transporte duplex Docker para captura pública v1

## Alcance T08-I.3.3

Añadir un adaptador de proceso Docker interactivo y acotado para que el worker
pueda intercambiar mensajes JSONL con un único capturador browser vivo. El
adaptador solo transporta líneas; los contratos de `start`, captura y acción
consentida se validan en T08-I.3.4. No modifica `runDockerProcess`, el
coordinator/runtime privado, worker composition, colas, Luna ni la API.

## Contrato de transporte

- Usa `spawn` de `node:child_process`, `dockerCommandArguments` y `--interactive`
  existentes. El worker conserva pipes stdin/stdout del mismo comando Docker;
  no conecta el worker a la red privada del job ni monta sockets dentro del
  browser.
- Intercambia una línea JSON completa por turno, con máximo 4 KiB al enviar y
  máximo 1 MiB por línea recibida. Límite agregado de stdout: 16 MiB por
  análisis; máximo 16 frames. Rechaza frame incompleto/sobredimensionado,
  framing inválido, uso concurrente que rompa el orden, child error/exit
  prematuro, timeout o cancelación con códigos estables.
- Un solo consumidor puede esperar un frame a la vez. No almacena mensajes
  ilimitados: el total agregado y el número de frames limitan toda cola.
- El opener acepta un hook opcional y síncrono `onOutputBytes(chunkBytes)`.
  Invócalo para cada chunk de stdout, antes de copiar o retener sus bytes, para
  cargar el mismo presupuesto efímero por análisis que usa el bridge. stderr
  no se carga como evidencia y sigue descartándose con su límite propio. Si el
  hook lanza, el proceso falla cerrado con el diagnóstico categórico
  `public_audit_capture_duplex_shared_budget_exceeded`; no se expone el error
  original y se termina/espera el child para que el caller limpie Docker.
- `sendLine` serializa exactamente JSON + newline y respeta backpressure de
  stdin. `receiveLine` devuelve una línea sin delimitador. `close` envía EOF y
  espera cierre limpio; `terminate` mata el proceso y espera cierre. Ambas
  rutas son idempotentes, terminan listeners/timers y no filtran stderr.
- Timeout total y `AbortSignal` terminan el proceso. El caller mantiene la
  responsabilidad de hacer `docker rm --force`, limpiar proxy y red en `finally`
  aunque el CLI no cierre normalmente.
- No interpreta JSON, screenshots, URLs, clicks ni errores del browser. No
  registra stdout/stderr. stderr se descarta con presupuesto duro y los fallos
  públicos son categorías constantes.

## Aceptación TDD

1. Tests con child fake prueban comandos/socket, frames fragmentados, varios
   turnos ordenados, backpressure, límites por línea/agregado, el hook de
   presupuesto antes de retener bytes, callback que lanza, exceso de frames,
   cierre limpio, error/exit prematuro, timeout y AbortSignal.
2. Solo un `receiveLine` simultáneo está permitido; enviar tras cierre, frame
   truncado o malformed framing falla sin echo de contenido.
3. La suite no monta el socket en el contenedor capturador, no invoca Docker
   real y no altera los consumidores del adaptador de una sola ejecución.
4. No añade dependencias. Worker, typecheck, lint, build y Sonar local pasan;
   documentar uso terminado en `doc/`.

## Límite

Este adaptador por sí solo no conserva un contexto Chromium ni habilita un
clic. El protocolo de sesión y la política para ejecutar un control exacto se
especifican antes de que un consumidor lo conecte.
