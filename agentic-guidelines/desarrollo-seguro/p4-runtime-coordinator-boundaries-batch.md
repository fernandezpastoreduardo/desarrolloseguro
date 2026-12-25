# Lote P4 · argumentos Docker y ciclos de egress del coordinador

## Alcance

Dos extracciones mecánicas de `worker/src/docker-runtime-coordinator-runner.ts`:

1. Mover los constructores puros de argumentos Docker a
   `runtime-container-arguments.ts`: `dockerCommandArguments`,
   `executorArguments`, `restrictedContainerArguments` y
   `restrictedPrivacyBrowserArguments`, `privacyBrowserArguments` y `brokerArguments` (argv del `docker
   run` interactivo del broker, hoy construido dentro de `startBroker`). El
   runner conserva cuándo se llama cada constructor y con qué recursos.
2. Mover las operaciones de ciclo de vida de broker/proxy a
   `runtime-egress-lifecycle.ts`: preparación del volumen del broker, creación
   del proceso broker y espera de readiness, espera de readiness del proxy y
   parada/lectura/validación de estadísticas. El módulo recibe las fronteras de
   ejecución de procesos necesarias para probarlo sin Docker; no gestiona la
   sesión completa ni decide cuándo se crean o eliminan recursos.

## Invariantes de argumentos

- Los arrays devueltos conservan exactamente orden, valores, flags y formas de
  mount anteriores: red aislada, volumen/socket, imagen, UID/GID, read-only,
  capacidades, no-new-privileges, cuotas y tmpfs.
- `dockerCommandArguments` conserva el socket de la opción configurada o el
  predeterminado `/var/run/docker.sock` y preserva todos los argumentos. La
  fachada siempre entrega una ruta absoluta; este lote no introduce un modo sin
  `--host`.
- Las pruebas fijan argv completo para executor, broker, navegador de privacidad
  y CLI con socket configurado y con el predeterminado; no reconstruyen el mismo
  valor esperado desde helpers.

## Invariantes del ciclo de egress

- Mantener códigos, texto JSONL aceptado, orden de eventos, límite temporal,
  abortos, señales, fragmentos de stdout/stderr, cierre del proceso y resultado
  de estadísticas tal como opera hoy.
- No convertir un timeout, salida no válida, stats ausentes o presupuesto
  excedido en readiness o éxito; no inventar valores por defecto.
- Las funciones reciben adaptadores explícitos para spawn y ejecución Docker;
  las pruebas unitarias no requieren Docker ni red.
- El runner conserva el orden de preparación del volumen, arranque de broker,
  readiness, proxy, captura y limpieza. No cambian presupuestos, diagnósticos,
  persistencia ni salida del informe.

## Criterios de aceptación

- Pruebas directas de ambos módulos cubren argv, readiness, abort, timeout,
  estados terminales, JSONL y stats válidas/invalidas. Tests de fachada fijan la
  misma secuencia y los mismos errores que antes.
- Ejecutar en paralelo las suites modulares independientes; agrupar una sola
  validación integrada del runner/sandbox y LAB-04 al terminar las extracciones.
- Pasan `ci:verify quality`, PostgreSQL, auditoría de dependencias, Playwright,
  Lighthouse, LAB-01, LAB-04, Sonar y Trivy/CI antes de cerrar. No hacer deploy
  durante P4.
- No cambiar comportamiento de auditoría, evidencia, puntuación, criterios,
  permisos de red, aislamiento de contenedor ni payloads.

## Respuesta de slot ocupado (DG4)

El coordinador admite una sola ejecución (`MAX_ACTIVE_JOBS = 1`). Si llega una
conexión con el slot tomado, responde una única línea y cierra, antes de leer la
petición y sin ejecutar nada:

```
{"protocolVersion":1,"slot":"busy"}\n
```

- Es la única forma aceptada: exactamente dos claves, `protocolVersion` 1 y
  `slot` `"busy"`. Cualquier otra línea sigue siendo `executor_response_invalid`.
- Los dos clientes del coordinador reintentan solo ante esa línea, cada 500 ms, con
  presupuesto `RUNTIME_COORDINATOR_BUSY_RETRY_BUDGET_MS` (150 s): el ejecutor V1
  (`RuntimeCoordinatorExecutor`) y el intercambio V2 del navegador
  (`createPublicAuditV2BrowserCoordinatorSocketExchange`). Ambos reconocen la línea con
  `runtime-coordinator-busy.ts`. Respetan la señal de cancelación: al abortar, fallan
  con `request_aborted`. Agotado el presupuesto, fallan con `coordinator_unavailable`.
- El coordinador no cae por un cliente que resetea su conexión: cada conexión aceptada
  tiene escuchador de error y se cierra solo esa conexión. Antes, un ECONNRESET o EPIPE
  sin escuchador tumbaba el proceso y mataba la ejecución en curso (LAB-04).
- Diagnóstico sin contenido: `runtime_coordinator_exchange_shape` (motivo cerrado,
  bytes, líneas y clase de cada línea) cuando el cliente recibe una respuesta inválida,
  y `runtime_coordinator_request_closed` (banderas) cuando el coordinador cierra una
  petición aceptada sin escribir respuesta final.
- Un cierre sin esa línea (sin bytes, reset, respuesta inválida) no se reintenta.
  El cliente no puede distinguir ese cierre de un trabajo aceptado que cae, y
  reintentar duplicaría la ejecución.
- Orden de despliegue: **primero el worker, después el coordinador**. Un worker
  nuevo con un coordinador antiguo no recibe la línea y conserva el comportamiento
  anterior. Un worker antiguo con un coordinador nuevo ve una línea que no es una
  respuesta válida: falla como `transport_failed` con diagnóstico
  `executor_response_invalid` en vez de `runtime_coordinator_unavailable`. Ese es el
  único cambio visible en ese orden.
- Pruebas de integración (`runtime-coordinator-busy-integration.spec.ts`), con el
  coordinador real en un socket Unix y el slot tomado: V1 y V2 reciben la línea,
  reintentan y completan al liberarse; un cliente que corta la conexión no tumba el
  coordinador; un worker nuevo con un coordinador anterior a DG4 hace una sola conexión
  y falla sin reintento; un worker antiguo recibe la línea como respuesta inválida.
  Un rechazo por ocupado no escribe diagnóstico `runtime_coordinator_exchange_shape`.
