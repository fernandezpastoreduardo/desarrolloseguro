# Tests de navegador del worker en CI

## Alcance

El job `quality-gates` ejecuta la suite completa, que incluye pruebas del worker
con Chromium y sockets Unix temporales. Ubuntu debe disponer de Chromium antes de
ejecutar `pnpm ci:verify quality`; las pruebas deben crear sus directorios bajo
`os.tmpdir()` para funcionar en macOS y Linux. No se modifica la lógica de
producción del motor ni la aplicación `/app`.

## Criterios de aceptación

1. El job instala el Chromium compatible con la versión de Playwright fijada por
   el lockfile antes de lanzar la suite completa.
2. Las pruebas que crean sockets usan un directorio temporal del sistema, sin
   rutas específicas de macOS o Linux.
3. La suite completa de calidad, incluidos los tests de navegador del worker,
   pasa en local y en el job de CI.
4. El job independiente `e2e` y sus gates no cambian.

## Excepción: cambio de red del equipo (2026-12-25)

Chromium anula las peticiones en vuelo con `net::ERR_NETWORK_CHANGED`, también
las de `127.0.0.1`, cuando cambian las direcciones de red del equipo (por
ejemplo, al arrancar o parar un contenedor). No es un defecto de la prueba ni
del producto.

Como excepción aceptada a la regla de no reintentar, un escenario de Chromium
real puede repetirse entero, hasta 3 intentos en total y solo ante
`net::ERR_NETWORK_CHANGED`, con el helper común
`apps/desarrollo-seguro/worker/src/public-audit-host-network-change-fixtures.ts`.

1. Cualquier otro error falla al primer intento. La excepción no se amplía a
   otros errores ni sube tiempos de espera.
2. Cada repetición se escribe en stderr
   (`fixture_host_network_changed: intento <n> ...`); agotados los intentos, la
   prueba falla con `fixture_host_network_unstable`.
3. Cada intento crea de nuevo servidor, navegador y dobles.
4. Si el código probado traduce el fallo de red a un código propio, la prueba
   usa `repeatOnReportedHostNetworkChange`: repite solo si el propio código
   declaró la causa interna `network_changed` (`onNetworkFailure`, o las causas
   `navigation_*network_changed` de la observación V2). Sin esa causa declarada,
   el fallo sale tal cual al primer intento.
