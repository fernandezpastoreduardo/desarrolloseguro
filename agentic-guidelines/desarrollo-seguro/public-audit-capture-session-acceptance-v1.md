# Fase aceptada en la sesión viva de captura pública v1

## Alcance

Extender la sesión aislada existente para que, tras el snapshot inicial, el
caller pueda cerrar sin acción, ejecutar un rechazo ya soportado o ejecutar
un único control `accept_all` confirmado y ligado al mismo snapshot. En la
ruta aceptada se conserva la misma página, contexto Chromium, proxy y
observador CDP; después del click se etiqueta el tráfico como `accepted` y se
devuelve un segundo snapshot saneado.

## Contrato

- El comando `accept` contiene solo versión, requestId, turnId, snapshotId,
  fase `before_consent` y selección `{ intent: accept_all, role, label,
  nodeIndex }`; el parser rechaza claves extra y correlación incorrecta.
- El Worker callback decide usando el snapshot validado; si la UI o navegación
  no están completas, no se envía acción y la causa queda explícita.
- Chromium vuelve a capturar y revalida el mismo nodo visible, único y
  habilitado antes de un click accesible exacto. No hay `evaluate`, URL,
  selector libre, formulario ni dato de persona.
- Solo tras completar el click se cambia la fase CDP a `accepted` y se captura
  snapshot `accepted` con `turnId: 2` e ID nuevo. Un error posterior al intento
  devuelve `uncertain` sin snapshot aceptado.
- `applied` significa que el click terminó; no acredita preferencia persistida,
  consentimiento informado ni validez legal. La recarga posterior es un
  comando separado y se especifica en
  `public-audit-capture-session-acceptance-reload-v1.md`.
- La rama `reject` mantiene mensajes, acciones y resultados existentes sin
  cambios funcionales. No se toca worker composition, cola, persistencia, API,
  UI ni auditoría privada.

## Aceptación TDD

1. Los parsers aceptan `accept` correlacionado y snapshots `accepted` solo en
   turno 2; rechazan fase/turno/selection inválidos, mensajes fuera de orden,
   claves extra y estados contradictorios.
2. Pruebas del runner y del runtime verifican `start → before_consent → accept
   → accepted snapshot → close`; cobertura incompleta, callback nulo,
   cancelación, click incierto, resultado malformado y cleanup fallido no
   devuelven un snapshot aceptado publicable.
3. Chromium mantiene mismo contexto, página, proxy y observador; la prueba
   fixture verifica que peticiones posteriores se etiquetan `accepted` y que
   el click se revalida exactamente una vez.
4. Las pruebas del rechazo continúan pasando sin cambios en su contrato.
   Suite Worker/LAB, typecheck, lint, build y Sonar local pasan; documentar en
   `doc/`. No push/deploy.

## Límites

Este incremento no verifica cookies ni storage tras aceptar, no observa
`after_withdrawal` y no marca `consentStates.accepted` como persistido. La
recarga y posterior comprobación de retirada se definen en los contratos
separados correspondientes.
