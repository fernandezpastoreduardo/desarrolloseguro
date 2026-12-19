# Textos de causa en el informe público (V1 y V2)

## Problema

La vista del informe muestra «Causa técnica registrada.» para toda causa que no esté en `CAUSE_LABELS`
([`public-audit-report-copy.ts`](../../apps/desarrollo-seguro/web/src/public-audit-v2/report/public-audit-report-copy.ts)).
Los informes V2 publican las causas de captura `capture_observation_incomplete`, `capture_timeout`,
`capture_protocol_failed` y `capture_budget_exceeded` (y `assessment_incomplete` en diagnósticos), de modo que un informe
incompleto no explica qué ocurrió. Se comprobó el 2026-12-17 con el informe de un análisis real.

## Alcance

Solo copy y sus pruebas en la vista compartida. No cambia el esquema del informe, el contrato de la API, los códigos
publicados ni la lógica de captura. V1 y V2 comparten el texto, así que no debe nombrar versiones del producto.

## Textos acordados

| Código | Texto |
| --- | --- |
| `capture_observation_incomplete` | La observación de esta etapa no se completó: hay pasos que todavía no se han podido observar. |
| `capture_timeout` | La página no cargó dentro del tiempo disponible. |
| `capture_protocol_failed` | El navegador de captura no pudo abrir o recorrer la página. |
| `capture_budget_exceeded` | La observación superó los límites de peticiones o de tamaño y se detuvo. |
| `assessment_incomplete` | La evaluación no pudo completarse con la evidencia disponible. |

`getCauseLabel` sigue devolviendo «Causa técnica registrada.» para un código desconocido.

## Criterios de aceptación

1. Para cada código de la tabla, `getCauseLabel` devuelve su texto exacto.
2. Un informe V2 con causa `capture_observation_incomplete` muestra ese texto en la cronología y en «Observaciones no completadas».
3. Un código desconocido conserva el texto genérico.
4. Sin cambios en esquema, API ni en otras pantallas; la suite del portal sigue en verde.
