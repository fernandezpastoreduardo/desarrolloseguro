# Host-flow de rechazo sobre bridge LAB ya iniciado V2

## Objetivo y límites

Permitir que el runner sintético LAB continúe desde el mismo bridge duplex cuyo
runtime y topología ya fueron verificados, ejecutando el host-flow de rechazo
V2 sin repetir `attach`, inspección ni `start`. El paso se invoca explícitamente
y recibe un cliente Luna inyectado; no crea credenciales, no persiste evidencia
ni publica informes.

El target sigue siendo la fixture HTTPS sintética fijada por el plan LAB y el
proxy restringido. No se conecta a dominios de usuario ni a Worker/API
productivos. El host-flow puede decidir y aplicar únicamente rechazo sobre la
UI sintética; no acepta, paga, registra cuentas ni envía formularios.

## Contrato

1. Conservar `runPublicAuditCaptureRejectBranchHostFlowV2` para bridge nuevo y
   añadir un entrypoint tipado para bridge ya iniciado. El segundo exige solo
   `captureCheckpoint`, `receiveNext`, `decideConsent` y `abort`; nunca llama
   `attach`, `verifyRuntimeTopology` ni `start`.
2. Reutilizar el mismo bucle validado de checkpoint, correlación de prompt,
   decisión Luna, acción acotada y comprobación posterior. No duplicar reglas
   de protocolo.
3. El handle LAB expone `runRejectBranch(client)` de uso único. Solo se puede
   invocar en estado abierto y antes de cerrar/abortar. Una segunda llamada
   falla sin consumir eventos ni hacer otra petición a Luna.
4. Fallos abortan el bridge y limpian los recursos del mismo run. Si cleanup
   queda incompleto, devolver el handle de recuperación existente y conservar
   sentinel; no ocultar el error como éxito.
5. Proyectar el resultado a un resumen con estados, conteos y causa allowlisted.
   No exponer frames, imágenes, prompts, nombres de controles, URLs, payloads,
   cookies ni excepciones.
6. Los tests prueban que el entrypoint listo no repite lifecycle, integra el
   fake LAB hasta checkpoint terminal, bloquea doble invocación/uso tras cierre,
   aborta errores y no filtra evidencia. La suite existente de host-flow nuevo
   conserva su secuencia.

## Validación y documentación

Ejecutar pruebas focales de host-flow y composición, suite LAB, lint, typecheck y
diff-check. La ausencia de daemon mantiene pendiente el smoke real Docker/Chromium.
Documentar que el recorrido y Luna no han sido verificados contra la fixture real
hasta ejecutar ese smoke.
