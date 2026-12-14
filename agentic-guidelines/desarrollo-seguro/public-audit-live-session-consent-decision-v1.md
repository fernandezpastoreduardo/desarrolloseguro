# Decisión de rechazo desde la sesión viva de captura pública v1

## Alcance

Adaptar una captura validada `before_consent` del protocolo Chromium duplex a
la inspección visual Luna y a la política determinista de autorización de un
único rechazo. La inspección reutiliza exactamente el screenshot y el árbol
accesible recibidos de esa sesión; no abre otra página, no navega de nuevo y no
ejecuta acciones. El resultado se podrá usar como callback
`chooseRejection` del runtime de sesión, pero este incremento no lo conecta a
la cola productiva ni modifica la composición del Worker.

## Contrato

- Entrada: respuesta inicial Luna ya validada para `runInput`, catálogo de
  fuentes, snapshot `before_consent` validado por el protocolo de sesión y
  `AbortSignal`.
- Verificar que `snapshot.requestId === runInput.runId`, que fase/UI sean
  `before_consent`, y convertir únicamente la captura saneada a la forma
  efímera existente. Decodificar el PNG solo en memoria; no registrar,
  persistir ni devolver sus bytes.
- Si la navegación no se completó, devolver su causa allowlisted como captura
  incompleta y no llamar a Luna visual.
- Reutilizar `createPublicAuditLunaConsentUiInspectionV1` para validar la
  petición restringida y ejecutar a lo sumo una inferencia visual. El callback
  de captura entrega la captura ya recibida y no hace I/O ni segunda captura.
- Reutilizar `authorizePublicAuditConsentRejectionV1` sobre esa misma
  interpretación y captura. Devolver una selección tipada únicamente si hay
  banner visible y exactamente una opción `reject_all` o `reject_optional`
  confirmada y correlacionada a rol, texto e índice del snapshot.
- Si no hay solicitud, la petición es otra herramienta, la captura es
  incompleta, Luna no puede interpretar, hay cancelación o la política no
  autoriza, devolver un estado/código categórico sin selección.
- No ejecutar clicks, no marcar el rechazo como respetado, no crear hallazgos,
  no producir nota, y no incluir screenshots, árbol, texto del proveedor ni
  errores libres en el resultado.
- No añadir dependencias ni modificar la ruta privada, composición productiva,
  persistencia, API o UI.

## Aceptación TDD

1. Una prueba nueva falla antes de implementar el adaptador.
2. La solicitud visual usa exactamente una vez el snapshot existente; no
   inicia navegación ni captura adicional y solo una inferencia puede producir
   una selección.
3. La selección autorizada coincide exactamente con el nodo del snapshot. Sin
   solicitud, solicitud no soportada, navegación/captura incompleta, interpretación
   inválida/ambigua, incertidumbre, señal abortada o snapshot de otro run no
   hay selección.
4. El resultado no contiene PNG, texto libre de excepción ni captura.
5. Pruebas focalizadas, contratos/integración worker afectados, typecheck,
   lint, build y documentación humana terminada pasan antes de cerrar el
   incremento. Sin push/deploy en este cambio.

## Límites

El adaptador no crea el `PublicAuditRunV1`, no ejecuta el análisis inicial,
fuentes ni comprobaciones de red, no demuestra que el rechazo se haya
respetado y no integra sesión, persistencia, API o informe de producción.
