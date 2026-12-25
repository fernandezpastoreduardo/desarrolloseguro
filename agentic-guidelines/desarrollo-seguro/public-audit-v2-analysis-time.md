# V2: tiempo del análisis, trabajo que sobra (mac/tiempos, lote 12)

Estado: especificación (2026-12-25). Idea 1 y 3 aprobadas por el desarrollador; la 2, la 4 y la 5 descartadas por ahora; las esperas fijas (asentamiento del consentimiento, ventana de reposo, cola de 5 s del rendimiento) no se tocan.

## Medición de partida

Pila real, dos pasadas, tres dominios (petición a informe publicado): desarrolloseguro.org 66 y 82 s, cubbe.es 103 y 109 s, heraldo.es 166 y 155 s. Las etapas son peticiones al coordinador, que atiende una a la vez; entre ellas no se pierde tiempo. La petición de red (`runtime`) tardaba 13 a 30 s aunque sus sondas terminan en 0,4 a 0,6 s: el resto es una observación de privacidad del navegador de la V1.

## Idea 1: la etapa de red de la V2 no ejecuta la observación de privacidad de la V1

- `runner.execute` del coordinador, tras el ejecutor de sondas, llama a `session.observePrivacy`: un navegador con su red y su proxy que carga el sitio varias veces (`privacy-browser-observer.ts`: flujo inicial en la línea 403, visita al enlace de política, flujo «accept» con clic en «aceptar» y recarga en las líneas 527 a 556, flujo «reject» igual, descubrimiento de controles de proveedor en `privacy-vendor-controls-observer.ts` 106 y 177). La V2 llama a ese `execute` con `targetUrl: null` y solo consume `checks` (DS-DNS-01, DS-TLS-01, DS-HTTP-01, DS-HDR-01), `transportHsts` y `transportHeadersV2`. La fusión `mergePrivacyBrowserChecks` solo toca DS-PRIV-05, DS-PRIV-06 y DS-QUAL-02.
- Nueva marca explícita en la petición al coordinador: `skipPrivacyObservation: true` (opcional, solo `true`). La pone únicamente `RuntimeCoordinatorExecutor.executeWithNetworkProgress`, que es la vía de la etapa de red de la V2. Sin la marca (V1 `/app/`, auditoría privada, captura pública) el comportamiento no cambia: se observa la privacidad como antes.
- Con la marca, el coordinador no llama a `observePrivacy`: no se crean la red, el proxy ni el contenedor del navegador de privacidad y el sitio no recibe esas cargas ni los clics de aceptar y rechazar. El resultado es el mismo que cuando la observación falla: sin evaluación de privacidad.
- Aceptación: (a) con y sin observación de privacidad, los checks DS-DNS-01, DS-TLS-01, DS-HTTP-01 y DS-HDR-01, `transportHsts` y `transportHeadersV2` son idénticos (prueba); (b) sin la marca se llama a `observePrivacy` (prueba que fija el comportamiento V1); (c) el analizador de la petición acepta la marca solo como `true`; (d) la petición de red de la V2 la lleva y la de la V1 no; (e) en la pila real el informe es igual y el análisis tarda entre 13 y 23 s menos.

## Idea 3: limpieza del runtime completa aunque falle un borrado (implementada)

Implementación: `runtime-cleanup-stages.ts` (`runRuntimeCleanupStages`) la usan `close()` de la sesión del coordinador y la limpieza de cada petición de navegador V2. Un borrado que devuelve `false` o lanza no impide los demás.

- `close()` de la sesión del coordinador ya intenta cada recurso en orden (ejecutor, proxy y navegador de privacidad, red de privacidad, intermediario, volumen) y falla al final si algo no se pudo borrar. Se exige y se prueba: si un borrado falla, los siguientes se intentan igualmente; los borrados de contenedores independientes (ejecutor, proxy y navegador) se lanzan a la vez y la red se borra cuando terminan; el error final sigue siendo `runtime_cleanup_failed` y no se pierde ningún recurso por un fallo anterior.
- Aceptación: prueba de fallo parcial (falla un contenedor, la red y el volumen a la vez: se intentan todos y el fallo se informa), y la limpieza dura menos que la suma de los borrados de contenedor.

## Fuera de alcance

Paralelizar cargas, preparar la red de la siguiente petición durante la anterior, y cualquier cambio en las lecturas de cookies, el asentamiento de 5 s del consentimiento o la ventana del rendimiento.
