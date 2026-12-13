# Lifecycle de attach y readiness del fixture V2

## Objetivo y límites

Arrancar un fixture sintético V2 previamente creado y validado, reconocer su
marker de readiness sin retener stdout y mantener supervisado el proceso local
de `docker start --attach --interactive`. La implementación es un módulo
streaming separado del cliente Docker de comandos finitos (`execFile`). Esta
unidad termina en la preparación del recibo
`fixture-running-proxy-connected`; no inicia proxy, Chromium ni executor, y no
abre destinos públicos.

## Precondiciones e identidad

- El caller entrega el recibo `support-created`, el manifest completo del run,
  el plan y sus asignaciones de red, fixture/proxy IDs Docker completos,
  imágenes y snapshots actuales de containers/redes.
- El lifecycle valida identidad por IDs completos, nombre canónico, labels de
  run/rol, estado `created`, digest de imagen, configuración y reservas IP con
  la puerta existente `support-created`; no confía en un booleano o recibo
  armado por el caller sin contrastar la inspección actual.
- Solo inicia el fixture por ID completo con argv exacto
  `docker start --attach --interactive <fixtureId>`, `shell:false`, sin TTY.
  El fixture debe estar todavía `created` al iniciar. Nunca usa `docker start`
  por nombre o selector.
- El proceso se crea con `spawn` mediante una interfaz inyectable y el mismo
  resolver de endpoint local/API y environment allowlistado del cliente local
  Docker. No hereda credenciales de aplicación/nube. `stdin` se cierra sin
  enviar bytes; stdout y stderr se consumen desde el spawn.

## Protocolo streaming

- Enviar cada chunk stdout como `Uint8Array` directamente al parser existente
  `createLabExecutorV2ReadinessMarkerParser({ role: "fixture", runId })`.
  No convertir a texto, acumular, registrar, serializar ni exponer stdout.
- Requerir exactamente `DS_LAB_V2_FIXTURE_READY <runId>\n`. El marker indica
  que el listener sintético hizo bind, pero es provisional hasta que el
  proceso siga vivo y la inspección Docker posterior confirme el estado.
- Mantener stdout observado después del marker y antes de terminar el proceso;
  cualquier byte posterior hace fallar el parser y obliga a cleanup. No llamar
  `finish()` mientras el proceso siga abierto, porque bloquearía los bytes
  posteriores que invalidan el marker.
- Drenar stderr inmediatamente para no bloquear el child, sin guardar bytes ni
  texto. Cualquier byte en stderr es fallo de protocolo. No incluir contenido
  en resultados, excepciones o logs.
- Un `error`, cierre antes del marker, EOF parcial, exit no cero, señal del
  child, stderr no vacío o salida extra falla cerrado. No interpretar la
  terminación del CLI como container detenido sin reinspección.

## Deadlines, cancelación y cleanup

- Usar reloj monotónico/deadline del caller; el tiempo máximo propio de este
  lifecycle es 15 segundos para startup/readiness y operaciones de inspección.
  Cada fase usa el tiempo restante, no reinicia el presupuesto. Abort y timeout
  son resultados distintos y estables.
- Carreras en que abort/timeout coincide con que Docker aplicó `start` se
  resuelven reinspeccionando por ID completo y ownership antes de mutar. Nunca
  usar `docker kill` ni terminar el child local para detener el container.
- Ante cualquier fallo luego de iniciar, invocar el coordinador de cleanup
  existente con manifest/sentinel ownership-checked. Este detiene con gracia,
  reinspecciona estado terminal, elimina por ID no-force y verifica inventario;
  el sentinel se conserva ante cualquier incertidumbre.
- Tras confirmar que el container está detenido/ausente por Docker, esperar
  cierre del child attach. Si el CLI local sigue colgado, solo entonces se
  permite terminar ese proceso local con señal y grace period acotados; esto
  no sustituye ni antecede la parada confirmada del container.
- Nunca devolver readiness como éxito si cleanup requerido queda incompleto.
  Reducir errores a códigos allowlisted sin raw stdout/stderr, ID, ruta o
  mensaje de sistema operativo.

## Salida correcta y gate siguiente

Después del marker, inspeccionar containers y ambas redes de nuevo, validar que
el fixture siga `running`, el proxy `created`, endpoints/peers/aliases/IPs y
configuración coincidan con el plan, y producir el recibo existente
`fixture-running-proxy-connected`. Solo tras esa inspección se puede solicitar
la conexión secundaria planificada del proxy y volver a inspeccionar ambas
redes para ese mismo gate. Esta unidad no prueba TLS, CONNECT ni habilita el
start del proxy/Chromium; cualquier probe posterior debe quedar especificado
aparte. El caller mantiene vivo el handle attach durante el resto de la sesión
y lo entrega al cleanup terminal.

## Contratos de aceptación

- Pruebas deterministas con `spawn`, reloj, inspección, conexión de red y
  cleanup inyectados. No requieren Docker ni sockets.
- Cubrir chunks fragmentados y vacíos, cada frontera del marker, byte extra en
  el mismo/siguiente chunk, EOF parcial, stderr, child `error`, cierre temprano,
  exit no cero/señal, timeout y abort antes/durante/después de readiness, así
  como carreras donde `start` ocurrió pese a error local.
- Afirmar orden: preflight/ownership → attach → marker → inspect running →
  conexión secundaria del proxy → inspección compuesta. Proxy permanece
  `created`; no se inicia proxy ni navegador.
- Ante fallo, afirmar stop verificado antes de terminar el child local, cleanup
  por IDs exactos, sentinel al final y preservado ante incertidumbre. Mutaciones
  de identidad deben impedir start/stop/remove del recurso discrepante.
- Verificar que errores/resultados no exponen bytes de streams, output,
  secretos, URLs, rutas locales ni mensajes crudos.
- Ejecutar contratos focales, Worker y suite LAB; lint, typecheck y
  `git diff --check`. La prueba Docker real de creación/start/gate/cleanup se
  hará en un incremento posterior con UUID exclusivo e inventario inicial y
  final vacío. No incluye egress externo.
