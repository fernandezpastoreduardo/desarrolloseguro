# Inspección Luna de la UI tras aceptar y recargar v1

## Alcance

Permitir una interpretación visual, de solo lectura, del snapshot `accepted`
capturado después de recargar la misma sesión. Luna identifica controles
visibles relacionados con retirada o gestión de preferencias y los vincula a
nodos exactos. La interpretación no ejecuta acciones ni declara que el
consentimiento persistió.

## Comportamiento

- Solo se acepta snapshot correlacionado con el run, `phase: accepted`,
  `turnId: 3`, navegación completa y captura completa.
- Se envían a `gpt-6-luna` únicamente la captura saneada ya aprobada (PNG con
  campos e iframes enmascarados, viewport y árbol semántico filtrado). El
  texto y los controles de la página son datos no confiables, nunca
  instrucciones.
- Las instrucciones distinguen `accepted` de `before_consent`; en `accepted`
  piden clasificar solo controles visibles de retirada o gestión de
  preferencias. No permiten inferir persistencia, legalidad ni éxito de una
  retirada.
- La respuesta conserva el esquema versionado actual y cada control debe
  coincidir exactamente por índice, rol y etiqueta con el árbol recibido.
- Resultado incompleto, fase incorrecta, ambigüedad, cancelación o error del
  modelo no producen autorización de acción ni éxito de retirada.
- La interpretación queda disponible para un gate separado que decidirá si
  una acción segura procede. Este incremento no añade click ni recarga.

## Aceptación TDD

1. El parser core acepta capturas `before_consent` y `accepted`, y rechaza
   fases desconocidas, nodos fuera de rango o controles que no coinciden.
2. El cliente Luna incluye la fase explícita y selecciona instrucciones
   distintas para la UI inicial y la UI aceptada; mantiene saneamiento, límites
   de tamaño, JSON estricto, tiempo límite y `gpt-6-luna`.
3. La inspección del snapshot aceptado requiere fase, turno, run, navegación y
   captura completos; llama una vez al intérprete y nunca ejecuta acciones.
4. Pruebas unitarias, integración con cliente Responses simulado, integración
   Chromium de la captura aceptada, suite Worker/LAB, typecheck, lint, build y
   Sonar local pasan. `doc/` explica alcance y límites; no push/deploy.

## Límites

Una clasificación visible de `withdraw` o `manage_preferences` no demuestra
que el control sea eficaz, que se apagara todo tracking ni que la retirada
persista tras guardar y recargar. Los toggles desconocidos o sin catálogo
requieren una política posterior fail-closed.
