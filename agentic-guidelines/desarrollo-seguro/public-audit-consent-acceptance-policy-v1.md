# Política determinista de autorización de aceptación pública v1

## Alcance

Autorizar, a partir de una interpretación visual Luna ya validada contra la
captura `before_consent`, como máximo un control explícito `accept_all`. La
interpretación sigue siendo no confiable; esta política no ejecuta el click ni
afirma aceptación persistida.

## Reglas

- Banner visible y certeza global `confirmed` obligatorios.
- Debe existir exactamente un control `accept_all`; su propia certeza debe ser
  `confirmed` y su rol debe ser `button` o `link`.
- Parser estructural vuelve a comprobar índice, rol y etiqueta exacta contra la
  captura. Controles de rechazo/granular no cuentan como aceptación.
- Cero, varios, candidato, incierto, rol no accionable o banner no confirmado
  devuelven un código categórico y ninguna selección.
- No se calcula evidencia legal, nota o estado de consentimiento. La selección
  solo puede alimentar el click seguro de aceptación del mismo run.

## Aceptación TDD

1. Una prueba nueva falla antes de implementar la política.
2. Solo una opción `accept_all` confirmada y correlacionada se autoriza; no
   solicitud, duplicidad, incertidumbre, etiqueta/índice/rol desajustados o
   captura de otro estado fallan cerrados.
3. La suite core/Worker afectada, typecheck, lint y Sonar local pasan; sin
   dependencias, cola, persistencia, API o cambios privados.
