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

## En cola: bloque visible y consulta sin espera creciente

Petición directa del usuario (2026-12-25).

- **Orden.** Con el trabajo «en cola», «Esperando turno» va antes que los pasos, también en el DOM, a todo el ancho y en escritorio y móvil. El número de análisis por delante va justo bajo el título. En un móvil de 390×844 y en uno de 320×568 el título y el número se ven sin desplazarse (en cola se oculta la barra decorativa de dirección en móvil). En el resto de estados, el orden anterior. `use-follow-active-stage` no desplaza la página en cola: no hay etapa activa y solo se mueve si esta cambia.
- **Ritmo.** En cola se consulta cada 5 s, sin espera creciente (`delayForState`). Con errores seguidos la espera vuelve a crecer. El plazo de 10 minutos no se consume en cola: se renueva con cada respuesta «en cola» y cuenta desde que arranca el análisis.
- **Pestaña en segundo plano.** Al volver a verla (`visibilitychange`) se consulta en el acto.
- **Número.** `use-held-job` solo retiene la etapa, nunca `queueAhead`; el número mostrado es el de la última respuesta.
- **Lectores de pantalla.** La región `aria-live` añade «Hay N análisis por delante.» o «Eres el siguiente.»; el texto solo cambia cuando cambia el número.
- **Transición.** Al pasar a análisis la rejilla vuelve a dos columnas con un fundido breve (sin movimiento con `prefers-reduced-motion`). Solo al venir de la cola (`data-after-queue`): quien entra con el análisis ya en marcha no ve fundido, así que tras la última fase solo se mueve la barra (P-4).
- **Límite de la API.** La lectura del trabajo pasa por `PublicScanRateLimitGuard`: 60 peticiones por minuto por origen y 120 por dominio. A 5 s una pestaña usa 12 por minuto: más de 5 pestañas en cola desde el mismo origen (por ejemplo una oficina tras una misma IP) pueden recibir 429; el cliente lo trata como fallo transitorio y reintenta.
- **Criterios de aceptación.** Pruebas con reloj simulado (3→2→1→0→en marcha; 15 minutos en cola sin parar; consulta al volver a la pestaña) y Playwright móvil (`e2e/public-audit-v2-queue.spec.ts`) sin recargar.
