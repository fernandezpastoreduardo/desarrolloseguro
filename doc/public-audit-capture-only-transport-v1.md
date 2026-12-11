# Transporte aislado de captura pública v1

Este módulo define una comunicación local entre el worker y un coordinador de
captura pública. Está diseñado para aceptar una sesión, avisar al worker cuando
está lista, ejecutar el callback del bridge y devolver hechos saneados después
de que termine la limpieza de la sesión.

## Estado

El transporte todavía no está registrado en el entrypoint ni conectado al
bridge o al proceso público de informes. Importarlo desde otro módulo no activa
capturas ni tráfico. No llama al runner legacy, al procesador de auditorías
privadas ni a evaluadores de certificación.

## Intercambio

Cada solicitud usa un socket Unix dedicado con propietario y grupo esperados y
modo `0660`. El worker envía un único objeto JSON UTF-8 terminado en LF. El
coordinador responde con un mensaje `ready` correlacionado por `analysisId`,
`runId` y `requestId`; el worker ejecuta el callback de captura. Tras recibir
el resultado y completar `close()` de la sesión, el coordinador envía un único
resultado terminal y cierra el socket.

El cliente mantiene el socket abierto mientras espera el resultado. Esto permite
al coordinador observar una desconexión del worker, abortar la sesión y esperar
su limpieza. Una solicitud adicional, datos después del LF, un frame inválido,
un cierre antes del resultado o una identidad que no coincide fallan de forma
cerrada. El worker exige EOF después del resultado terminal.

## Límites

- Solicitud: máximo 4 KiB.
- Mensaje `ready`: máximo 4 KiB.
- Resultado terminal: máximo 2 MiB.
- Una sesión activa y una solicitud por socket.
- Deadline del coordinador: máximo 435 segundos.
- El cierre del coordinador, el cleanup de sesión y el callback del worker
  comparten la gracia de cleanup de cinco segundos del runtime. El callback
  recibe una señal cancelable derivada; si no termina en la gracia, el cliente
  cierra el socket y rechaza el resultado. Si `close()` no termina, se registra
  `capture_cleanup_failed`, se libera el slot activo y el listener capture-only
  deja de aceptar nuevas sesiones hasta reiniciar el coordinador. El socket
  genérico privado no forma parte de este listener.
- El resultado no se entrega si falla la limpieza.
- Los diagnósticos públicos solo contienen etapa y código; no incluyen mensajes
  de excepción ni contenido de captura.
- El protocolo transmite únicamente hechos saneados. No transporta HTML, cuerpos,
  cookies, almacenamiento, formularios, direcciones IP ni cabeceras arbitrarias.

Las pruebas de módulo verifican framing fragmentado, correlación, permisos,
límite de payload, cancelación, desconexión, cleanup colgado, cierre del
coordinador y rechazo de frames extra.
