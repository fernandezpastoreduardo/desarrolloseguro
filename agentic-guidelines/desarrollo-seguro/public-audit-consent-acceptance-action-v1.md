# Acción controlada para aceptar consentimiento público v1

## Alcance

Implementar el ejecutor de un único click explícito `accept_all` sobre un
control visible que una interpretación saneada haya ligado al snapshot
`before_consent`. El módulo no interpreta la interfaz, no autoriza la decisión
por sí mismo y no verifica que el sitio haya guardado o aplicado el
consentimiento.

## Contrato de acción

- Entrada: página de Chromium de la misma sesión, captura completa actual,
  selección estructurada `accept_all` con rol, etiqueta e índice del nodo,
  recaptura determinista de la UI y `AbortSignal`.
- Aceptar solo roles `button` o `link`; rechazar intención distinta, captura
  incompleta, fase diferente, nodo obsoleto o mismatch exacto de rol/texto.
- Recapturar antes de actuar y exigir que el mismo nodo siga único, visible,
  habilitado y coincidente con rol, etiqueta e índice. Ejecutar un solo click
  accesible con nombre exacto y timeout de 5 s; no usar selectores libres,
  `evaluate`, JavaScript de modelo ni URL.
- Compartir la validación y el click accesible con la acción de rechazo,
  preservando el contrato de rechazo y sus estados de resultado.
- Devolver `applied` solo para indicar que el click terminó. `not_applied` y
  `uncertain` llevan causa allowlisted. Ningún estado representa aceptación
  persistente ni evidencia legal.
- No enviar formularios, datos de persona, altas, pagos, mensajes, borrados ni
  acciones fuera del CMP. No incluir contenido de página ni excepciones en
  errores o resultados.
- Sin dependencias nuevas, persistencia, cola, API, UI ni cambios privados.

## Aceptación TDD

1. Una prueba nueva falla antes de implementar el ejecutor.
2. Solo una selección `accept_all` exacta y confirmada por el caller puede
   producir un click; captura antigua, estado obsoleto, mismatch, duplicidad,
   control oculto/deshabilitado y cancelación fallan cerrados.
3. El resultado `applied` indica ejecución del click únicamente y nunca estado
   guardado. Un fallo o timeout posterior al intento es `uncertain`.
4. Pruebas focalizadas, contratos/integración Worker afectados, typecheck,
   lint, build y documentación humana terminada pasan antes de cerrar.

## Límites

Este módulo no descubre el control ni interpreta la intención. No captura la
fase `accepted`, no recarga la página y no verifica cookies, almacenamiento,
tráfico ni persistencia del consentimiento. La retirada requiere su propio
flujo especificado y observado.
