# Readiness del proxy V2 del laboratorio

## Objetivo y límites

Partir del recibo reciente `fixture-running-proxy-connected`, arrancar solo el
proxy por ID Docker completo, esperar el marker byte-exacto del run y verificar
que el fixture y el proxy están ejecutándose con la topología del plan. El
marker del proxy solo se emite después de que su listener completa un CONNECT
TCP al fixture sintético por el túnel restringido del propio proxy.

Esta prueba acredita listener y túnel TCP al fixture; no acredita handshake ni
validación TLS. Chromium comprobará TLS con confianza NSS del CA del LAB en un
incremento posterior. No iniciar executor, Chromium o navegador, no abrir
destinos externos y no habilitar egress general. No toca V1, producción,
Grumphya, auditoría privada, scheduler, certificación o sellos.

## Secuencia

1. Validar entradas canónicas del run, cliente Docker local validado, handle
   vivo del lifecycle fixture/proxy-attach, IDs completos, imágenes, IPAM,
   identidad fixture/certificado y configuración. No admitir recibos finales ni
   snapshots de estado construidos por caller.
2. Obtener inspecciones frescas de redes y containers. Emitir/validar el recibo
   `fixture-running-proxy-connected`; exigir fixture `running`, proxy `created`,
   fixture en su red y proxy en ambas redes exactas.
3. Ejecutar solo `docker start --attach --interactive <proxyId>` mediante el
   cliente local validado. Consumir stdout incrementalmente sin retenerlo y
   aceptar solo `DS_LAB_V2_PROXY_READY <runId>\n`; drenar stderr sin conservar
   contenido y cerrar stdin.
4. El entrypoint del proxy, después de bind exitoso, ejecuta una sonda local
   acotada al listener y envía un único CONNECT a
   `scan-<runId>.example.net:443`. El proxy resuelve el upstream únicamente al
   alias `public-audit-v2-fixture:8443`. Aceptar readiness solo ante respuesta
   HTTP `200 Connection Established`, dentro del límite de bytes/deadline. No
   enviar datos de TLS ni payload adicional; cerrar inmediatamente el socket.
   Sonda o respuesta fallida no emite el marker y produce un diagnóstico
   allowlisted, sin errores raw.
5. Inspeccionar de nuevo Docker. Verificar fixture y proxy `running`, redes,
   endpoints, aliases, imágenes, command, mounts, environment, puertos y
   hardening contra el plan. Emitir un recibo inmutable nuevo solo con el
   inspector; no reciclar el recibo pre-start.
6. El handle conjunto cierra recursos con cleanup ownership-checked del run.
   Solo termina procesos attach locales tras confirmar inventario vacío,
   sentinel retirado y estado Docker terminal. Cleanup incierto conserva el
   sentinel y devuelve handle de retry; no devolver readiness en ese caso.

## Fallos, deadline y privacidad

- Un deadline monotónico único cubre inspección inicial, attach, marker, inspección
  final y sonda; la sonda tiene un sub-límite y respeta el restante.
- Abort, fallo de spawn/start, marker inválido/extra, proxy caído, CONNECT
  rechazado, timeout o drift de topología ejecutan cleanup por IDs/labels
  ownership-checked. No iniciar la etapa siguiente.
- Si una mutación o cleanup queda incierta, reconciliar con inspección actual;
  el coordinador conserva sentinel automáticamente cuando no puede confirmar
  ausencia. Exponer retry seguro y no cerrar attach antes de cleanup confirmado.
- No guardar ni devolver stdout/stderr, URL, payload, certificados, paths,
  valores de entorno, IDs ajenos ni errores Docker raw. Respuestas y diagnósticos
  son códigos allowlisted.

## Aceptación y validación

1. Tests TDD cubren sonda: authority/alias/puerto exactos, status 200, límites de
   bytes, deadline, respuesta inválida, cierre del socket, y ausencia de marker
   si falla.
2. Contratos del lifecycle cubren orden exacto: fresh preflight → proxy attach
   por ID → marker → fresh final inspect → recibo. Alteraciones de cada estado,
   endpoint, alias, mount, command, imagen, label o peer bloquean readiness.
3. Tests cubren abort/timeout, respuesta ambigua, cleanup incierto, sentinel
   conservado y retry del handle; ningún texto secreto/raw aparece en DTO.
4. Pasan contratos focales, `pnpm --filter @desarrolloseguro/worker test:lab`,
   lint, typecheck aplicable y `git diff --check`.
5. La validación Docker Engine real es gate separado y requiere autorización
   operativa disponible: run UUID nuevo, digest ya presente, inventario inicial
   y final vacío, y sin llamadas a dominios externos.

## No cubre

No inicia navegador ni executor y no captura páginas. No se conecta a Worker/API,
no activa el perfil productivo y no demuestra recorrido E2E, análisis Luna,
persistencia C4, informe, benchmark, Lighthouse, CI o deploy.
