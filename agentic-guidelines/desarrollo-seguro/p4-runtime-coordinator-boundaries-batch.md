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
