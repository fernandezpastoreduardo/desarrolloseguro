# accept_withdraw «no ejecutada en esta versión» (CUB2, alcance A)

Estado: en curso. Esta especificación fija el contrato de la causa y sus límites; la parte de informe y diagnósticos está
pendiente de una decisión (ver «Pendiente»).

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

## Pendiente (decisión de producto)

No se ha cambiado todavía:

1. Si la etapa `capture` debe quedar completa cuando solo faltan `accepted`/`after_withdrawal` no ejecutadas. Hoy la
   etapa sigue incompleta también por la fase `rejected`, cuyas fuentes de red no se miden tras el rechazo (diseño
   actual). Sin esa decisión no se puede prometer «informe completo» ni «nota» sin cambios.
2. Cómo aparece en los diagnósticos: hoy cualquier etapa incompleta produce `stage_failed` y cada control sin observar
   produce `coverage_gap`. Un estado propio requiere decidir el código de diagnóstico.

Hasta resolver 1 y 2, la causa cambia el texto de la observación en la web, pero no el estado del informe.
