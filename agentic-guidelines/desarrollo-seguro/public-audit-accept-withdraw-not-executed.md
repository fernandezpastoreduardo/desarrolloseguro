# accept_withdraw «no ejecutada en esta versión» (CUB2, alcance A)

Estado: productor y estado en informe y diagnósticos implementados (commits A2 y A3). El alcance queda fuera del básico.

## Hecho que describe

En la canalización V2 la rama `accept_withdraw` no se ejecuta: el bundle de captura línea base
(`public-audit-baseline-capture-bundle-v2.ts`) marca sus fases `accepted` y `after_withdrawal` como no alcanzadas con
`capture_observation_incomplete`. Esa causa dice «no se pudo observar», y no es verdad: la fase no se intenta en esta
versión.

## Contrato

- Causa propia: `accept_withdraw_not_executed_in_version` (`PUBLIC_AUDIT_ACCEPT_WITHDRAW_NOT_EXECUTED_CAUSE_V2` en core).
- Solo es válida en las fases `accepted` y `after_withdrawal` de la rama `accept_withdraw`:
  - en el estado de un checkpoint (`causeCode`) con `status: "incomplete"`, nunca con `complete`;
  - en las causas por fuente de esos checkpoints y en el resumen de fase (`causes`).
- No es una causa de captura: no vale como `captureCauseCode` de la rama ni en la rama de rechazo.
- Los informes y facts antiguos siguen siendo válidos: el parser solo añade una alternativa; nada que antes era válido
  deja de serlo.
- Orden de despliegue: primero los lectores (core: facts, mediciones, validador del informe publicado; worker: cobertura
  de navegación), después el productor (bundle línea base).

## Productor (commit A2)

- El bundle línea base marca las fases `accepted` y `after_withdrawal` con la causa propia en checkpoints, fuentes y
  resumen, y su cobertura de navegación. La fase `rejected` y la causa de captura de la rama no cambian.
- Las observaciones de esas fases (vía el proyector) heredan la causa propia. Las goldens compartidas se actualizan solo
  en esas causas (`test-fixtures/public-audit-v2-browser-aggregate.json`, `worker/src/fixtures/*golden*.json`).
- Web: etiqueta provisional «No se ha ejecutado en esta versión.» (dictamen pendiente, `textos-a-comprobar`, CUB-4).

## Estado en el informe y diagnósticos (commit A3)

Decisión del usuario: alcance pendiente, fuera del básico. Lo que hace el productor:

- La etapa `capture` del run queda `complete` cuando la captura observada (carga inicial y rechazo) está completa y lo
  único que falta es `accept_withdraw` no ejecutada. Si la captura está incompleta por otra causa (p. ej. sin lectura
  tras el rechazo, o con causa de captura del navegador), la etapa sigue incompleta con esa causa.
- Por eso no se generan `stage_failed` de captura ni `coverage_gap` por esta causa, y el estado del informe no cambia
  por ella (la observación esencial depende de las comprobaciones y del consentimiento, como antes).
- Estado propio: la limitación `accept_withdraw_not_executed_in_version` (alcance `run`) en `diagnostics.limitations` y
  en la lista de limitaciones del informe. Texto aprobado B5 (dictamen 40): «Esta comprobación no se ha ejecutado en
  esta versión del informe y no afecta a la nota.»
- El bundle de captura (facts y cobertura de navegación) sigue marcando `captureComplete: false` con su causa.
- Las goldens compartidas cambian solo en estos campos (etapa `capture`, `stage_failed` de captura, limitaciones).

La causa por comprobación («No se ha ejecutado en esta versión.», CUB-4) sigue pendiente de revisión jurídica.

## Recorrido del consentimiento (LOTE4B, 2026-12-25)

Con la limitación `accept_withdraw_not_executed_in_version`, las fases «Tras aceptar» y «Tras retirar» sin observación
muestran el texto del límite, sin el pie que afirma que se pulsó o se retiró y sin la frase de los cuatro momentos.
