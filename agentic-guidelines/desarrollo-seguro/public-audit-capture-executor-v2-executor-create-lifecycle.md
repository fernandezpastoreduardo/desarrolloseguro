# Creación e inspección previa del executor V2 del laboratorio

## Objetivo y límites

Crear el container executor para un run LAB únicamente después de recibir el
estado validado `fixture-proxy-ready`. La creación no arranca el executor. La
salida es un recibo nuevo `executor-created` y un handle de ownership/cleanup
integrado con los recursos del mismo run. Solo el gate de start ya existente,
con inspección compuesta fresca, puede iniciar el executor.

No llamar a Docker real en esta implementación: el lifecycle usa el cliente
local validado y dependencias de lectura/cleanup inyectables para contratos
deterministas. No inicia Chromium, no abre destinos externos, no modifica
V1/producción, auditoría privada, scheduler, sellos, certificación ni Grumphya.

## Precondiciones y secuencia

1. Validar UUID, plan canónico, direcciones reservadas, imágenes fijadas por
   digest, identidad fixture, certificado, recibo/handle `fixture-proxy-ready`,
   cliente local Docker previamente validado e inventario ownership del run.
2. Leer inspecciones Docker frescas y volver a verificar que el fixture y proxy
   están `running`, los dos networks conservan IPAM/peers previstos, el proxy
   mantiene ambas conexiones y no hay drift respecto al recibo anterior.
3. Generar argv únicamente con
   `createLabExecutorV2DockerCreateArguments`; invocar `dockerClient.run` sin
   shell, con timeout/deadline acotados, sin aceptar argv del caller.
4. Validar la salida como un ID Docker completo de 64 hex. Rechazar cualquier
   salida adicional o ambigua; nunca incluirla en errores públicos.
5. Leer de nuevo networks y containers por identidad del run. Validar el
   executor `created`, su digest, nombre, labels, usuario, entrypoint, command,
   mounts de solo lectura, entorno mínimo, hardening, puertos sin publicar y
   ausencia de endpoint conectado; fixture y proxy deben seguir `running`.
6. Emitir recibo inmutable solo si todas las verificaciones pasan. El handle
   permite cerrar recursos del run mediante cleanup ownership-checked; ante
   estado ambiguo devuelve fallo seguro y conserva sentinel/handle de retry.
7. El lifecycle nunca ejecuta `start`, `spawnAttached`, ni la etapa de protocolo.
   El start solo se permite después de una inspección compuesta fresca que
   incluya executor `created` sin endpoint, usando el gate existente.

## Errores y seguridad

- Fallos con códigos estables allowlisted por etapa; nunca se propagan errores
  Docker, stdout, stderr, rutas, certificados, valores de entorno o IDs ajenos.
- Deadline monotónico único y AbortSignal; al expirar o abortar no comienza
  ninguna etapa posterior y se intenta cleanup seguro una sola vez.
- Si `docker create` falla con resultado ambiguo, reconciliar inventario por
  run/role y nombre deterministas antes de cleanup. No asumir que no se creó.
- Cleanup solo elimina recursos atribuibles al UUID, comprobados por label y
  nombre; sentinel se conserva si no puede verificarse inventario vacío.
- No retornar un handle de éxito antes de confirmar la inspección posterior.

## Aceptación y pruebas

1. TDD cubre secuencia: inspección fresca → argv fijo de create → respuesta
   completa → inspección fresca → recibo. Asegura que nunca se llama start.
2. Mutaciones de fase, IDs, labels, digest, networks/IP, mount, command, env,
   hardening, puertos, aliases/endpoints o estado bloquean el recibo.
3. Cubre abort, timeout, fallo de CLI, salida truncada/extra, create ambiguo,
   cleanup incierto, sentinel y retry; los resultados no filtran datos raw.
4. Pasa contratos LAB focales, `pnpm --filter @desarrolloseguro/worker test:lab`,
   lint, typecheck aplicable y `git diff --check`.
5. El smoke real de Docker/Chromium queda como gate separado; esta entrega no
   lo declara probado.

## Fuera de alcance

No captura una página ni conecta el runtime a Worker/API; no implementa IA,
persistencia, informe, benchmark, Lighthouse, CI o deploy. No amplía permisos de
egress ni almacena tráfico.
