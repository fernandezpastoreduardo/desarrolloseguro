# Trabajo V2 sin avance: fallo temprano y vista de error (W5)

Decisión provisional del desarrollador (2026-12-24, ítem «Error interno del análisis V2» de `wanna-bes.md`): un trabajo V2
que pasa 5 minutos sin avanzar de fase se considera fallido; la pantalla lo explica en lenguaje llano y ofrece reintentar
a mano. No cambia las categorías de fallo ni su detección (`public-audit-v2-failure-categories.md`).

## 1. Por qué no basta con mirar la fase pública

La fase `consent` se abre durante la primera observación y no se cierra hasta terminar las dos cargas de la etapa de
consentimiento, la lectura de la política y la medición de rendimiento. El procesador entero tiene un máximo de 435 s
(`RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS`), así que esa fase puede durar más de 5 minutos en un trabajo sano.

Por eso, para el worker vivo, «avanzar» es cualquiera de:

- un evento de progreso válido (fase abierta o cerrada);
- el final, bien o mal, de una observación de navegador o de una medición de rendimiento (`onActivity`).

El latido del lease no cuenta: solo demuestra que el proceso vive. Cada paso silencioso es una sola petición al
coordinador, con límite de 245 s para el navegador (más la preparación y limpieza de Docker), por debajo de los 300 s.

## 2. Worker vivo

- `PUBLIC_AUDIT_V2_STALL_TIMEOUT_MS = 300 000`. El plazo empieza al ejecutar el procesador y se reinicia con cada avance.
- Si vence: se aborta el procesador, se espera su limpieza y se cierra con `fail` bajo el lease, igual que el plazo global
  (`capture_failed`, categoría `timeout_global`, causa `processor_deadline`). Diagnóstico interno:
  `public_processor_stalled`.
- El plazo global de 435 s no cambia.

## 3. Lease caducado (worker caído o publicación incierta)

Migración 102. Columnas `furthest_stage` y `stage_advanced_at`, mantenidas por un disparador: la marca solo cambia al
alcanzar una fase posterior a todas las anteriores, también entre intentos.

`ds_recover_expired_public_audits` termina el trabajo como `failed` / `lease_expired` (conservando la fase) si ya lleva 3
intentos **o** si la última fase nueva es de hace más de 5 minutos. Si no, lo devuelve a la cola como antes. Un trabajo con
lease vigente nunca se toca; un trabajo en curso al migrar (sin marca) se recupera como antes.

Límites: aquí solo se ve la fase pública, así que un despliegue o caída en mitad de una fase larga hace fallar el trabajo
en vez de reintentarlo; y la recuperación corre dentro del worker, así que sin ningún worker vivo nada cambia de estado
hasta que vuelve uno.

## 4. Vista de error

Encima de la causa aprobada (`public-audit-v2-failure-categories.md`, sección 9.1), la tarjeta del trabajo fallido añade el
texto provisional ERR-1 de `textos-a-comprobar-por-el-abogado.md`. No atribuye el fallo al sitio ni muestra códigos.
«Reintentar» ya existía (sección 9.3): un solo envío, nunca automático.

## 5. Pruebas

- `public-audit-worker-loop-v2.spec.ts`: fallo a los 300 s sin avance; trabajo de 400 s con avance no se corta.
- `public-audit-v2-browser-processor.spec.ts`: aviso tras cada ejecución del coordinador.
- `public-audit-v2-queue-lease.postgres.spec.ts`: recuperación según la última fase nueva.
- `progress-page.spec.tsx`: texto ERR-1.
