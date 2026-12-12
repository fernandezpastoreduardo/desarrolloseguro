# Runtime de la rama de rechazo V2

## Alcance

Integrar la captura de consentimiento visual con el Worker duplex para la rama
`reject`, usando una única Page y BrowserContext por rama. Esta tarea conecta
los módulos V2 ya especificados de evidencia, decisión Luna y autorización de
rechazo. Mantiene el executor V1 y la auditoría privada fuera del recorrido.

No incluye aceptar cookies, retirar consentimiento, enviar formularios,
recorrer enlaces, integrar la API pública, persistir informes o cambiar reglas
de nota, certificación, sello o escaneos programados. No añade dependencias.

## Secuencia contractual

1. Worker solicita checkpoint inicial (índice 0). Executor navega una vez y
   abre el CDP antes de actividad observable. Captura y compone localmente la
   evidencia inicial antes de cualquier decisión. Emite los hechos iniciales,
   luego un prompt saneado y exactamente una imagen correlacionada si el prompt
   es único, válido y `imageAvailable:true`.
2. Worker valida la correlación y solicita a Luna como máximo una vez. Luna
   recibe únicamente prompt saneado e imagen saneada. Worker envía una única
   decisión estructurada o `noAction`; ningún selector ni dato de página se
   devuelve al modelo.
3. Executor valida localmente la decisión y el control accesible. Para un
   rechazo confirmado abre la observación CDP posterior en la misma Page antes
   de ejecutar un único clic. Solo guarda hechos en memoria acotada; no emite
   atribución `rejected/after_action` hasta que el Worker solicite índice 1.
4. Executor completa checkpoint 0. Si la acción no fue autorizada, incierta o
   incompleta, marca cobertura de consentimiento incompleta y rechaza cualquier
   checkpoint 1. Si fue aplicada y observada, Worker solicita índice 1 y el
   executor emite el snapshot `rejected/after_action` guardado. No navega otra
   vez entre ambos checkpoints.
5. Cleanup cierra CDP, Page, BrowserContext, proceso y recursos de Docker una
   sola vez en éxito, error, timeout y aborto. Un fallo de cleanup impide
   declarar éxito.

## Seguridad y límites

- Transportar frames V2 con identidad y atribución exactas, correlación por
  prompt ID y ledger común de 16 MiB por análisis; aplicar reservas antes de
  crear copias/payloads.
- No escribir bytes de imagen, prompt, URLs completas, DOM, selectores o
  secretos en stdout/stderr ni persistir tráfico bruto.
- No ejecutar acción si falta imagen, el prompt es ambiguo, Luna no confirma
  explícitamente un intent de rechazo, el control no se puede revalidar o el
  deadline/señal de aborto no permite terminar con seguridad.
- Nunca fabricar checkpoint 1 ni atribuir hechos a `rejected` sin clic único
  aplicado, observación completa y cleanup confirmado.
- La evidencia inicial y la posterior son snapshots saneados; el executor
  conserva los datos de control opacos únicamente durante la rama.

## Criterios de aceptación

- Pruebas de contrato del protocolo prueban orden, identidad, atribución,
  correlación y límites de bytes para ambos checkpoints y el intercambio de
  consentimiento.
- Integración Worker→duplex→executor prueba una navegación, una Page/contexto,
  Luna simulada una vez, una decisión, un clic como máximo y hechos posteriores
  solo bajo checkpoint 1 solicitado.
- Casos negativos cubren imagen ausente/no correlacionada, decisión rechazada o
  incierta, control stale/ambiguo/no accionable, timeout, aborto, cuota y
  cleanup fallido; ninguno produce checkpoint 1.
- Chromium LAB confirma un rechazo inequívoco real en página sintética y
  demuestra captura antes/después y limpieza. No ejecutar API real de Luna en
  pruebas.
- Pasan pruebas Worker afectadas, typecheck, lint y `git diff --check`; el
  recorrido completo de sesión no se declara integrado hasta conectarlo y
  probarlo desde `createPublicAuditCaptureSessionV2`.
- Tras verificar, documentar uso y límites en `doc/` y limpiar de
  `wanna-bes.md` cualquier elemento completado.
