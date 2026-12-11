# Capturador público V2: sesión y puente de siete checkpoints

## Alcance del incremento

Este contrato define el próximo bloque aislado después del agregador
`aggregatePublicAuditCaptureCheckpointsV2`: una sesión pública V2 que orquesta
los siete checkpoints en una ejecución y entrega un único
`PublicAuditCaptureBundleV2` validado. No registra el Worker de producción, no
publica con C4, no llama a Luna y no altera los protocolos, drivers, fixtures ni
consumidores V1. La sesión debe ser inyectable y probarse sin Docker ni red
externa; el adaptador Chromium/Docker queda como siguiente integración LAB y
no se considera listo por pasar los tests del orquestador.

Se apoya en `public-audit-capture-bundle-v2.md`,
`public-audit-capture-deterministic-facts-v2.md`,
`public-audit-navigation-facts-v2.md`,
`public-audit-capture-runtime-network-v1.md`,
`public-audit-consent-rejection-session-v1.md`,
`public-audit-consent-acceptance-reload-v1.md` y
`public-audit-consent-withdrawal-v1.md`. Si sus detalles V1 no pueden producir
evidencia V2 allowlisted con la atribución requerida, no se proyectan ni se
aceptan como evidencia V2.

## Puerto de captura

El bridge recibe una identidad generada por el processor (`analysisId`,
`runId`, `requestId`, `requestedHostname`), la URL objetivo ya validada para
esta ejecución, un deadline monotónico, señal de cancelación, el árbitro
compartido de cuota y un port de runtime. Antes de abrir cualquier recurso,
valida la URL con Core `parseScanTargetUrl`, exige que el hostname normalizado
sea exactamente `requestedHostname` y que `targetUrl` ya esté en su forma
canónica exacta. La forma canónica validada se pasa a `open`; no se reconstruye
desde el hostname. Un rechazo solo expone etapa/código cerrado, nunca la URL.
La URL completa solo puede permanecer en el contexto efímero de admisión/
captura que necesita seguir redirecciones; no se incluye en resultados, logs ni
errores.

El port de runtime tiene estas responsabilidades separadas:

1. Abrir un único runtime aislado del análisis, con browser en la red `internal`
   del job y solo el proxy fijo autorizado como salida. Recibe identidad,
   host normalizado, cuota y deadline; no recibe flags, imagen, red, alias,
   socket Docker, puertos, mounts o variables elegibles por el usuario.
2. Ejecutar una llamada `captureCheckpoint(attribution)` por cada atribución
   canónica. Devuelve un `PublicAuditCaptureCheckpointResultV2` de clave
   cerrada con ambas proyecciones deterministas y de navegación tomadas en la
   misma frontera de snapshot. Los hechos comparten la identidad y la
   atribución y contienen solo DTOs V2 saneados.
3. Confirmar `close()` únicamente cuando browser, observadores CDP, proxy,
   socket, proceso hijo y red efímera se hayan cerrado/eliminado. El bridge
   espera y valida esta confirmación antes de resolver `finish`.

El capturador conserva los IDs CDP y URLs completas solo en memoria para
correlacionar cada request, response, frame y loader. Los borra al convertir
los hechos al DTO V2. Una pérdida o ambigüedad de correlación produce cobertura
`incomplete` con causa explícita; nunca se sintetiza un evento.

## Secuencia cerrada de consentimiento

La sesión abre un runtime y ejecuta solo este orden fijo:

1. `reject / before_consent / initial`: GET/HTTPS observado sin interacción.
2. `reject / rejected / after_action`: intentar el rechazo mediante la acción
   de consentimiento segura ya acordada; si no hay control inequívoco, no
   hacer click y registrar la observación como incompleta.
3. Cerrar completamente el contexto `reject`.
4. Abrir contexto nuevo para `accept_withdraw` y capturar
   `before_consent / initial`.
5. Aceptar solo mediante acción de consentimiento inequívoca; capturar
   `accepted / after_action`.
6. Recargar una vez la URL actual autorizada y capturar `accepted / after_reload`.
7. Retirar consentimiento usando solo la acción ya aprobada y no destructiva;
   capturar `after_withdrawal / after_action`.
8. Recargar una vez y capturar `after_withdrawal / after_reload`.
9. Cerrar completamente browser, proxy, bridge y recursos de red del análisis.

La ausencia de un banner, botón, preferencia conocida o estado visible
verificable no autoriza a inferir rechazo, aceptación ni retirada. Acciones
inciertas nunca cambian la etiqueta de fase a éxito. No se envían formularios,
datos personales, altas, pagos, mensajes ni acciones destructivas. Las
navegaciones permitidas siguen limitadas a GET/HEAD/OPTIONS según las reglas
vigentes; acciones de consentimiento no pueden cambiar host, URL, selector o
script.

## Correlación, mensajes y salida

Cada apertura, checkpoint, resultado y cierre porta `contractVersion: 2` y la
tupla completa `analysisId/runId/requestId`. El bridge rechaza IDs nulos,
cruzados, repetidos, resultados tardíos o múltiples, secuencias fuera de orden,
atribuciones duplicadas/omitidas y claves adicionales. El runtime debe producir
exactamente las atribuciones del orden anterior, sin reiniciar cuota entre
ramas, checkpoints, retries o serialización.

Para cada checkpoint, el runtime devuelve una fila con la forma ya descrita en
`public-audit-processor-v2.md`; el bridge no acepta un paquete determinista y
otro de navegación de sesiones distintas. Solo el agregador
`aggregatePublicAuditCaptureCheckpointsV2` construye el bundle combinado. El
bridge devuelve el bundle solo cuando el agregador lo valida y el cleanup fue
confirmado. La cobertura parcial válida puede producir bundle incompleto; un
fallo de protocolo, lease/deadline o cleanup no se transforma en un bundle
completo ni en informe publicable.

## Cuota, backpressure y fallos

- El máximo único por análisis es 16 MiB de captura efímera en RAM, compartido
  por ramas, checkpoints, eventos, Facts, navegación, buffers retenidos y
  serialización. El bridge recibe el mismo árbitro `reserve(byteLength)` que
  poseen los demás componentes; no crea ledger local, no reinicia ni libera
  créditos.
- Toda copia/materialización retenida o serializada se reserva antes de
  asignarla. Cada chunk es de hasta 512 KiB y se entrega con backpressure. El
  browser puede materializar transitoriamente un frame WebSocket individual
  grande antes de notificarlo; al exceder cuota se deja de retener, se aborta
  la captura y se cierra el runtime, según la excepción aprobada.
- Al primer deadline, cancelación, pérdida de lease, exceso de cuota, mismatch
  de identidad o error de protocolo se detiene la secuencia, se aborta la
  captura y se intenta cleanup con el grace operativo. Los errores observables
  son códigos cerrados (`capture_timeout`, `capture_cancelled`,
  `capture_lease_lost`, `capture_budget_exceeded`,
  `capture_protocol_failed`, `capture_cleanup_failed`); no incorporan URLs,
  IPs, contenido, cuerpos, cookies, cabeceras, secretos ni stack externo.
- Si cleanup falla, no se resuelve `finish` con resultado exitoso ni se llama a
  agregador/publisher. El caller conserva etapa y causa de cleanup para
  diagnóstico seguro.
- Todo original de red se descarta al terminar. No se escribe a disco, base de
  datos, log, trace, API ni Luna.

## Redirecciones y límites de observación

Cada redirect HTTP se sigue solo después de volver a validar DNS/IP y permiso
de destino antes de conectar. El hostname introducido se mantiene como
identidad única del análisis; se captura el hostname final y la cadena
correlacionada en hechos V2 saneados por host/scheme/sequence. No se crea un
análisis separado ni se ocultan saltos sospechosos al validador. Los detalles
brutos de URL se mantienen solo en el contexto causal temporal. El capturador
no recorre enlaces del DOM: la URL solicitada y las navegaciones de esa página
son el alcance del piloto.

No se declara completitud para un recurso/subsistema que el adaptador real no
observe. El contrato de `PublicAuditNavigationFactsV2` cubre documentos
principales, redirect HTTP y navegación documental observados por CDP; no prueba
por sí solo bodies de subrecursos, cookies, storage, WebSocket payloads,
`sendBeacon`, iframes, ni cobertura íntegra de scripts diferidos/forms. El
bridge no convierte ausencia de evento en ausencia de tráfico. Esa observación
requiere producer/adapter y pruebas propias antes de reflejarla como cobertura
completa en el informe.

## Aislamiento

Este bridge se ubica en módulos públicos nuevos del Worker. No importa ni
invoca procesadores privados, `privacy-browser`, stores legacy, rutas privadas,
scheduler, sellos o certificación. La red pública por análisis sigue la
topología aprobada en `public-audit-capture-runtime-network-v1.md`; no se
conecta a servicios Grumphya ni cambia su configuración. No añade dependencias
ni activa fallback V1.

## Aceptación previa al siguiente incremento

TDD con módulos pequeños y pruebas de contrato/integración cubre:

1. Orden exacto de siete atribuciones, transición de ramas con cierre del
   primer contexto y contexto nuevo para aceptación/retirada.
2. Idempotencia frente a doble apertura/cierre y rechazo de IDs distintos,
   mensaje duplicado, atrasado, fuera de orden, con versión/claves incorrectas
   o atribución faltante/extra.
3. Cada snapshot aporta hechos deterministas y navegación de igual identidad,
   timestamp/atribución; no mezcla resultado de sesiones distintas y el
   agregador genera el único bundle validado.
4. Cuota compartida en ambos branches: exactamente 16 MiB permitido, +1 byte
   rechazado antes de asignación, chunks >512 KiB rechazados, reserva no
   reiniciada por retry, serialización cargada, backpressure antes del chunk
   siguiente.
5. Mapeo de cada fallo a causa/etapa segura; deadline, cancelación, lease
   perdido, navegador/proxy/protocolo defectuoso y cleanup fallido no producen
   bundle publicable. Cleanup en éxito y todos los caminos de error elimina
   solo recursos etiquetados con el UUID del análisis.
6. Rechazo de acciones de consentimiento cuando el control no sea visible,
   único, habilitado y reconocible; no formularios, click arbitrario ni
   navegación/host nuevo.
7. Redirecciones fijadas por conexión: nuevo destino se revalida antes de
   conectar; loopback, IP privada, link-local, DNS mixto/rebind y destinos no
   autorizados no reciben conexión. Una cadena no correlacionada queda
   incompleta.
8. Pruebas fixture con datos sintéticos confirman que ningún URL/path/query,
   IP, ID CDP, HTML/texto, raw body, cookie/storage value, payload, token,
   header arbitrario o dato de formulario aparece en bundle, errores, logs o
   resultados de API.
9. Pruebas de contrato/integración privadas demuestran que los módulos,
   protocolos y consumers privados siguen sin cambios. Las pruebas Docker
   Chromium con fixture HTTPS prueban red aislada, TLS validado sin desactivar
   verificaciones en runtime, navegación solicitada, redirect y cierre
   terminal. Mocks no sustituyen ese gate para conectar a jobs de producción.

Hasta que el gate Docker/Chromium pruebe los comportamientos anteriores, el
bridge de orquestación no se conecta al Worker de producción y no se presenta
como capacidad de auditoría pública disponible.
