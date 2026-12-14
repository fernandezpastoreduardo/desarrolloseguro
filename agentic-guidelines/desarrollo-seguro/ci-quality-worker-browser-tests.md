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
