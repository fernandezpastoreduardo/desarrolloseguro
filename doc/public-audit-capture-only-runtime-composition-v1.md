# Composición del runtime de captura pública v1

El runtime coordinator puede exponer un socket Unix dedicado para solicitudes
de captura pública. Ese socket se inicia únicamente cuando están configurados
tanto sus permisos como el bridge aislado de Chromium. La comunicación conserva
un contrato separado del socket genérico usado por los procesos existentes.

## Ciclo de una captura

El coordinator valida y correlaciona la solicitud mediante
`analysisId`, `runId`, `requestId` y el dominio solicitado. Cuando el worker
abre la sesión capture-only, el coordinator prepara el rendezvous de la captura
y devuelve `ready`. El bridge entrega los hechos agregados al rendezvous exacto;
el worker recibe el resultado solo después del cierre de la sesión.

Al cerrar el coordinator, deja de aceptar capturas primero, cierra después el
bridge y finalmente el socket genérico. Si no puede iniciar el listener
capture-only, revierte el bridge que abrió durante ese inicio. La configuración
capture-only incompleta o inválida falla antes de abrir sockets.

## Límites operativos

- El socket requiere ruta, UID y GID dedicados, y no puede compartir ruta con
  el socket genérico o con el bridge.
- El coordinator no llama al runner legacy ni a la auditoría privada para
  procesar una solicitud capture-only.
- Sin configuración capture-only, el funcionamiento de los sockets existentes
  conserva su ruta actual.
- La ausencia o fallo de inicio del bridge opcional mantiene disponible el
  listener genérico y no anuncia disponibilidad de captura pública.
- No se guardan bytes de tráfico en este flujo; el resultado transporta hechos
  agregados y saneados.

## Estado de disponibilidad

Esta composición conecta el socket capture-only con el bridge y sus resultados
correlacionados. **Todavía no conecta el worker loop de auditoría pública, la
cola/API pública, la persistencia ni el informe.** Tampoco configura el socket
en Compose ni activa capturas en producción. Por tanto, este incremento por sí
solo no publica análisis nuevos ni cambia la auditoría privada, los informes
históricos, el scheduler o las reglas de certificación.
