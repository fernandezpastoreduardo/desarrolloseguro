# Sondeo del estado de un análisis V2 con espera creciente

## Contexto

La vista de progreso (`/app/v2/?audit-job=…`) pedía el estado del trabajo cada 5 s, hasta 120 veces: decenas
de `GET` idénticos mientras nada cambia. Ítem «Sondeo de estado» de `wanna-bes.md`.

## Alcance

Solo la web: `use-public-audit-v2-job.ts` y `public-audit-v2-job-tracking.ts`. No cambian la API, el worker, la
vista ni los textos visibles. El sondeo de V1 (`public-scan-portal`) no se toca.

## Reglas

1. **Consulta inmediata** al montar (una recarga reanuda) y al pulsar «Seguir comprobando».
2. **Espera creciente** mientras el trabajo está `queued` o `running`: 5 s, 10 s, 20 s y, desde ahí, 30 s.
3. **Vuelta a 5 s al cambiar de etapa** (cambia `state` o `progress.stage`; un cambio de `code` dentro de la misma
   etapa no cuenta). Motivo: un cambio indica que el motor está avanzando y el siguiente puede llegar pronto; sin
   reinicio, los pasos cortos se verían con hasta 30 s de retraso. El coste está acotado: hay un número fijo de
   etapas y el avance no retrocede.
4. Un **error transitorio** no reinicia la espera: cuenta como una consulta sin cambios.
5. **Estado terminal** (`complete`, `incomplete`, `failed`) o **error permanente** (`unavailable`,
   `invalid_response`, `invalid_input`): no se programa ninguna consulta más.
6. **Presupuesto en tiempo total, no en número de consultas:** 10 minutos (los 120 × 5 s anteriores) desde el
   montaje o la reanudación. La última espera se recorta para que haya una consulta al cumplirse el plazo; tras
   su respuesta, el seguimiento pasa a «detenido». Una pestaña suspendida que despierte fuera de plazo hace esa
   única consulta y se detiene.
7. **Sin solapes ni temporizadores huérfanos:** la siguiente consulta se programa solo cuando la anterior ha
   respondido (la espera se cuenta desde la respuesta), hay como mucho un temporizador y se cancela al desmontar.
8. La memoria vive solo en la página montada; no se guarda nada en el navegador.

## Criterios de aceptación

- Sin cambios de etapa, las consultas salen en 0, 5, 15, 35 s y después cada 30 s hasta 575 s, más una última a los
  600 s: 23 en total, y ninguna después.
- Al cambiar de etapa, la siguiente consulta sale 5 s después.
- Tras un estado terminal o un error permanente no hay más consultas ni temporizadores.
- Desmontar no deja temporizadores; una respuesta que llegue después no programa nada.
- Con una consulta pendiente no se lanza otra.
- «Seguir comprobando» consulta al momento y abre un plazo nuevo de 10 minutos con la espera desde 5 s.
