# Transporte capture-only público v1

## Motivo y alcance

La composición actual del runtime anuncia `publicAuditCaptureReady`, pero
después invoca `runner.execute()` con un `TransportV1ScanJob` del motor público
legacy. Ese runner ejecuta su executor, observaciones de privacidad y
`evaluateVerdict`. Aunque no invoca el procesador privado Grumphya, no sirve
para la sustitución acordada de la auditoría pública y mezcla contratos.

Este incremento define una frontera de coordinador para el processor
`public-audit-v1` que solo ejecuta captura pública. No acepta
`TransportV1ScanJob`, no invoca `runner.execute`, no produce `ScanRunInput` ni
evalúa veredictos/certificación. Mantiene sin cambios el protocolo y flujo
privados existentes.

## Protocolo

El worker público abre una solicitud de captura sobre un socket Unix dedicado,
con propietario, grupo y permisos restringidos. El request estricto contiene:

```ts
type PublicAuditCaptureOnlyRequestV1 = {
  protocolVersion: 1;
  kind: "public_audit_capture";
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  targetUrl: string;
  deadlineAt: number;
};
```

El parser verifica claves exactas, UUID canónicos distintos, hostname y URL
canónicos sin usuario, contraseña, query ni fragmento, y correspondencia del
host inicial. La fecha límite es absoluta, está acotada por la política del
runtime y no se confía en un valor arbitrario enviado por el cliente. El
coordinador vuelve a resolver y autorizar cada destino antes de conectar;
ninguna IP enviada por el worker se trata como identidad de servicio.

El canal devuelve primero `ready`, correlacionado con `analysisId`, `runId` y
`requestId`, solo después de reservar la sesión. El worker ejecuta el cliente
del bridge y las decisiones de consentimiento sobre el socket existente. Al
terminar todas las fases y sus limpiezas, el coordinador devuelve un único
resultado terminal con hechos saneados. Se rechazan frames tardíos, IDs,
hostname, escenarios o sesiones cruzados.

El transporte usa un socket Unix dedicado con la misma política de propietario,
grupo y modo `0660` del coordinador actual, y un cliente por request. Intercambia
JSON UTF-8 delimitado por LF: una request de máximo 4 KiB, una respuesta `ready`
de máximo 4 KiB y un único resultado terminal de máximo 2 MiB, alineado con el
límite existente `MAX_TRANSPORT_BYTES_PER_SCAN`. No admite una segunda request,
bytes después del LF, ni frames extra antes de cerrar. La request fija el
deadline compartido y el coordinador lo limita a su máximo configurado de 435 s.
Un fallo interno cierra sin resultado terminal y conserva un diagnóstico cerrado
de etapa/código; el worker interpreta EOF antes del resultado como fallo de
captura, nunca como una respuesta vacía exitosa. La única excepción es el
agotamiento reconocido de la cuota bridge: un terminal explícito y acotado
`capture_budget_exceeded`, correlacionado con la solicitud, permite devolver
cobertura incompleta después del cleanup correcto. No convierte otros EOF,
errores de transporte o fallos de cleanup en resultados incompletos.

El cliente bridge usa exactamente `analysisId`, `runId` y `requestId` de esta
solicitud; nunca genera silenciosamente una identidad desconectada. Si la
captura conserva dos contextos separados (rechazo y aceptación/retirada), el
coordinador permite solo esas dos conexiones, en ese orden, con la misma tupla;
valida que cada una ocurra una sola vez y agrega sus checkpoints bajo el mismo
`requestId` solo después de comprobar ambos cierres. No expone IDs de socket
adicionales ni evidencia no allowlisted.

## Ciclo de vida y límites

- Un único deadline limita resolución, navegación, decisiones, sesiones y
  limpieza. Cancelación, expiración o pérdida de lease abortan ambos sockets,
  cierran Chromium y esperan la limpieza.
- El runtime reserva su gracia de cleanup existente de 5 s después del deadline
  de ejecución (`RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS -
  RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS`). Cierre de sesión, cierre del
  servidor y callback del worker quedan acotados por esa gracia. Al vencer,
  se cancela el callback, el socket y la sesión; no se envía ni acepta un
  resultado tardío. Un cleanup que no termina produce diagnóstico
  `capture_cleanup_failed`, deja de aceptar nuevas sesiones capture-only hasta
  reiniciar el coordinator y libera el slot activo. Así una sesión que pudo
  dejar recursos vivos no se solapa con otra; el socket genérico privado sigue
  funcionando.
- El límite agregado efímero es 16 MiB por análisis, compartido por ambas
  ramas y todo el transporte. Al excederlo, se detiene la captura y se devuelve
  cobertura incompleta con causa; no se guarda ningún byte bruto. Se reservan
  dentro de esos 16 MiB hasta 1 KiB wire total para terminales bridge: como
  máximo uno por sentido y 512 bytes por frame, incluidas longitud y tipo. La
  reserva no amplía la cuota ni puede usarse para evidencia. El terminal solo
  lleva IDs correlacionados, rama y causa `capture_budget_exceeded`.
- El terminal de cuota se emite solo tras cerrar navegador, driver y
  observadores. Se conservan únicamente hechos de observaciones ya capturadas;
  los checkpoints ausentes y una rama que no llegó a iniciarse quedan
  `incomplete` con la causa específica y sin eventos fabricados. Al agotarse
  la cuota no se inicia la segunda rama. Si cleanup falla, no se acepta ni se
  envía resultado publicable, aunque se hubiese agotado el presupuesto.
- El resultado se entrega solo tras cerrar driver, navegador, observadores,
  bridge y socket. Fallar el cleanup impide aceptar resultado publicable.
- Un error de protocolo, ausencia de bridge, callback/resultado ausente o fallo
  de correlación produce diagnóstico de etapa/código cerrado; nunca éxito vacío.
- Solo se pasan al worker hechos deterministas saneados definidos por
  `PublicAuditCaptureDeterministicFactsV1`. El HTML, cuerpos, cookies,
  almacenamiento, formularios, URL completa, IP, cabeceras arbitrarias y
  secretos no cruzan este límite.
- La captura respeta los destinos autorizados por el proxy restringido y no
  ofrece herramientas de red al sitio ni a Luna.

## Aislamiento

- El entrypoint público no tiene acceso al Docker socket; el coordinador es el
  único que abre Chromium en el entorno LAB/egress aprobado.
- Esta ruta no importa ni recibe tipos de `ScanJobProcessor`,
  `TransportV1ScanJob`, `ScanExecutor`, `ScanRunInput` o `evaluateVerdict`.
- La ruta legacy mantiene la validación exacta actual. Un request público en el
  socket legacy falla cerrado; la solicitud capture-only en su socket no
  puede llegar al runner legacy.
- No se añade dependencia; se reutilizan sockets, browser bridge y parser de
  consentimiento existentes mediante contratos separados.

## Criterios de aceptación TDD

1. Parsers de request, readiness y resultado terminal rechazan claves extra,
   IDs repetidos/cruzados, URL con query/fragmento, host mismatch, deadline
   vencido, evento tardío y hechos malformados.
2. Prueba integrada ejecuta request capture-only → ready correlacionado →
   rechazo → aceptación/recarga → retirada/recarga → cleanup → resultado
   terminal saneado, con una cuota compartida. Los dos contextos se agregan en
   el orden definido y sus checkpoints conservan cobertura/causas reales.
3. Pruebas de cancelación, vencimiento, lease perdida, desconexión del cliente,
   cleanup fallido o colgado, cierre del servidor con trabajo activo, callback
   de captura colgado, falta de bridge y resultado duplicado confirman fallo sin
   resultado dentro de la gracia máxima de 5 s, liberación del slot y
   diagnóstico seguro. El exceso de cuota reconocido usa el terminal bridge
   reservado, hace cleanup antes de entregar cobertura incompleta y libera el
   slot; no inicia la segunda rama ni inventa eventos. EOF inesperado sigue
   siendo fallo. Un cleanup que agota la gracia impide nuevas sesiones
   capture-only hasta reiniciar el coordinator.
4. Una prueba verifica que la ruta capture-only no invoca el runner legacy ni
   importa/llama a sus evaluadores; prueba separada demuestra que requests y
   comportamiento del worker privado no cambian.
5. Se cubre rechazo en cada etapa, dos conexiones concurrentes, replay, uso de
   token, socket con permisos incorrectos y payload bruto sensible. Ningún
   caso produce resultado aceptable cuando falla correlación o cleanup.
6. La integración con el processor verifica la misma tupla de solicitud y
   entrega el resultado saneado solo una vez. La composición pública real y
   publicación C4 se prueban en el límite correspondiente.
7. Typecheck, lint, build, unitarias, contratos, captura integrada y regresión
   privada pasan localmente sin instalar dependencias nuevas. Documentar el
   uso terminado en `doc/` tras completar el incremento.
8. La prueba de framing cubre request/ready/result con LF y límites de 4 KiB,
   4 KiB y 2 MiB respectivamente; fragmentación por chunks se ensambla con
   límites, y bytes extra, JSON múltiple, payload sobredimensionado o EOF antes
   del resultado cierran la conexión sin entregar un resultado parcial.

## Fuera de alcance

Este contrato no registra aún el proceso público de polling/claim en
`worker-entrypoint.ts` o Docker, no conecta el controller HTTP a
`DevelopmentSecurityApiModule`, no publica informes, no reinterpreta Luna ni
la rúbrica y no cambia retención o certificación. Los consumidores ausentes de
DNS/TLS permanecen incompletos hasta sus incrementos deterministas propios.
