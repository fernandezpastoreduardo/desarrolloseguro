# Motor V2 de auditoría: piezas en curso

Este documento explica qué hace cada pieza nueva del motor V2 de análisis
públicos, cuáles están conectadas al procesador de producción, por qué algunas
siguen apagadas y cómo ejecutar sus pruebas. Describe el estado de `origin/main`
a fecha de 2026-12-21 (commit `04e6a91c`). Si el código cambia, este estado
queda desactualizado.

Para los límites operativos, la privacidad de las evidencias y las banderas,
ver [Operación y privacidad del motor V2](public-audit-v2-operations-and-privacy.md).
El catálogo de rastreadores tiene su propio documento:
[Catálogo de rastreadores](public-audit-v2-tracker-catalog.md).

## Idea general

El motor V2 mide lo que hace una web en su primera carga, antes de que el
visitante elija en el aviso de cookies, y después de rechazar. Con esas
mediciones produce hallazgos. Las piezas de este documento añaden tres cosas:

- Detectar si la web muestra aviso de cookies, y en qué condiciones se puede
  afirmar que no lo muestra.
- Leer la política de cookies publicada por la propia web y compararla con lo
  que se observa.
- Clasificar las cookies que se instalan sin consentimiento y que no están
  exentas, para el hallazgo de ausencia de aviso.

Hoy casi todas estas piezas son módulos que se pueden probar por separado. El
procesador de producción no las usa todavía. La conexión está pendiente y se
hará por fases.

## Estado de cada pieza

| Pieza | Qué hace | Estado en `main` |
| --- | --- | --- |
| Detector de aviso (T1) | Clasifica un snapshot de la página en un estado cerrado: aviso presente, presente sin reconocer, ausente sin truncar o no evaluable por truncado. | Fusionado. Solo lo usa la pieza de dos cargas. **No conectado.** |
| Captura de aviso (T2a) | Extrae del navegador el snapshot que consume el detector. | Fusionado. Solo se invoca si la observación recibe la opción `noticeSnapshot`, que hoy solo pasa la pieza de dos cargas. **No conectado.** |
| Dos cargas (T2b) | Observa dos cargas limpias con navegador nuevo y compara sus lecturas. Apagado por defecto: sin `enabled: true` no abre navegador. | Fusionado. No lo importa ningún flujo de producción. **No conectado.** |
| Captura visual de Luna (LV2) | Toma tres JPEG del viewport de escritorio en instantes fijos de la carga. Apagada por defecto: sin la opción `lunaVisionCapture` no captura nada. | Fusionado. Solo la pasa la pieza de dos cargas. **No conectado.** |
| Transporte y contrato de Luna | Construye la petición y lee la respuesta de Luna. Llama a la API de OpenAI (`/v1/responses`). | Fusionado. Nada lo importa. **No conectado.** Al conectarlo, las capturas saldrían del worker hacia un tercero. |
| Combinador de ausencia | Combina el resultado visual de Luna con las evidencias deterministas y calcula el estado de ausencia y los topes de puntuación. | Fusionado. Lo usan el hallazgo T4 y su validador. **No conectado** al informe. |
| Clasificador de cookies no exentas | Cuenta las cookies de la primera carga que el catálogo reconoce como analíticas o publicitarias. No devuelve nombres, valores ni dominios. | Fusionado. Lo usan la pieza de dos cargas y sus comprobaciones. **No conectado** al informe de producción. |
| Catálogo de rastreadores | Dice si un host o una cookie pertenece a un proveedor conocido. | Fusionado y **activo** en el procesador con navegador (anotación de hosts y cookies). |
| Lector y localizador de la política (CP1 a CP2) | Localiza una página de política de cookies del sitio, la lee y extrae nombres de cookie declarados con categoría cerrada. Tiene límites de red y protección SSRF. | Fusionado. Sin conexión a flujos de producción. |
| Lectura pasiva de la política (CP3) | Une el localizador con el lector. Apagada por defecto. | Fusionado. Nada lo importa. **No conectado** (la spec lo dice expresamente). |
| Cruce política/observado (CP4) | Compara las cookies declaradas en la política con las observadas en la primera carga limpia. | Fusionado. Solo lo usan sus pruebas y fixtures. **No conectado.** |
| Textos de la política (CP5) | Textos aprobados para el informe. | **No está en `main`.** Existe en la rama `feat/cookie-policy-texts-cp5`, con dos commits que aún no están fusionados. |
| Agregador «no aplica» (NA1) | Decide la etapa de consentimiento «no aplica» a partir de las dos cargas ya reducidas. Función pura. | Fusionado. Nada lo importa. **No conectado.** |
| Detector de controles (NA2a) | Detecta controles de aceptar, rechazar y configurar. | **No está en `main`.** Existe en la rama `feat/consent-controls-na2`, con un commit que aún no está fusionado. |
| Hallazgo de ausencia sin aviso (T4) | Genera el hallazgo `no_notice_unexempt_cookies_before_choice`, con gravedad grave y referencia a la LSSI art. 22.2 (dictamen #10). | Fusionado. Su validador no tiene importadores. **No conectado** al informe. |

Resumen: lo único que llega hoy al informe de producción desde esta lista es el
**catálogo de rastreadores** (y el procesador con navegador que lo usa). El resto
es código probado pero aislado.

## Banderas

Las piezas que hacen observaciones de navegador (dos cargas, captura de aviso,
captura visual de Luna, lectura de política) están detrás de una opción de
llamada apagada por defecto. Las funciones puras (detector, combinador, cruce,
agregador NA1, hallazgo T4) no tienen bandera porque no hacen nada por sí
mismas. Las banderas de entorno que ya existían controlan el procesador con
navegador y la lectura y solicitud en la API. Un valor distinto de `true` o
`false` aborta el arranque. La lista completa y su significado están en la guía
de operación.

**Atención:** en `compose.production.yaml`, varias de estas banderas tienen
`true` como valor por defecto cuando el entorno no las define. Esto contradice
el apagado del código. Lo que rige en producción depende de las variables reales
del entorno, que no se pueden comprobar desde el repositorio. Antes de dar por
cierto que el motor está apagado, hay que confirmar esos valores.

## Mapa de módulos

Todas las rutas son relativas a `apps/desarrollo-seguro/`.

- `worker/src/public-audit-v2-browser-*.ts`, `public-audit-v2-processor-registry.ts`:
  procesador con navegador, coordinación con el proceso de captura y registro
  del procesador en el consumidor.
- `worker/src/public-audit-v2-notice-*.ts`: detector de aviso (T1), captura del
  snapshot (T2a), dos cargas (T2b) y vocabulario de avisos.
- `worker/src/public-audit-luna-vision-*-v1.ts`: captura visual (LV2), petición
  y lectura de la respuesta de Luna.
- `worker/src/public-audit-v2-absence-*.ts`, `public-audit-v2-no-notice-*.ts`:
  combinador de ausencia, evidencias y topes, hallazgo T4 y su validador.
- `worker/src/public-audit-v2-cookie-policy-*.ts`: localizador, lector,
  comprobaciones de URL y dirección, lectura pasiva y cruce (CP1 a CP4).
- `worker/src/public-audit-non-exempt-cookies-classifier.ts`,
  `public-audit-non-exempt-cookie-categories.ts`: clasificación de cookies no
  exentas.
- `worker/src/privacy-tracker-*.ts`, `public-audit-v2-tracker-recognition-annotator.ts`:
  catálogo de rastreadores y anotación de hosts y cookies.
- `worker/src/public-audit-v2-consent-stage*.ts`: agregador «no aplica» (NA1).
- `core/src/public-audit-luna-vision-*-v1.ts`: contratos, límites y formatos de
  Luna compartidos por worker y API.
- `api/src/public-audit-read-v2/`, `api/src/public-audit-admission-v2/`: lectura
  y solicitud de análisis V2, con sus banderas.

## Cómo ejecutar sus pruebas

Las pruebas viven junto al código, en archivos `*.spec.ts`.

- Todo el worker: `cd apps/desarrollo-seguro/worker && pnpm test`. Ejecuta
  `vitest run src scripts` y las comprobaciones de laboratorio.
- Una pieza concreta: desde la misma carpeta, `pnpm exec vitest run src/<archivo>.spec.ts`.
- Pruebas con Chromium real (`*.chromium.integration.spec.ts`): necesitan el
  navegador de Playwright instalado. Ver [guía de desarrollo](development.md).
- Pruebas de PostgreSQL (`*.postgres.spec.ts`): se ejecutan con
  `pnpm test:postgres` y el procedimiento de `pnpm ci:verify postgres`, en un
  clúster aislado.
- Núcleo compartido: `pnpm --filter @desarrolloseguro/core test`.

Las piezas de este documento se prueban con fixtures sintéticos y funciones
puras. Para comprobar un sitio real hace falta el procesador completo, que hoy
no las incluye.

## Límites conocidos

- Reconocer un host o un nombre de cookie no prueba que se transmitieran datos
  ni a quién. Solo indica que figura en el catálogo.
- Ninguna pieza nueva cambia la puntuación ni el informe público hasta que se
  conecte de forma explícita y con su spec aprobada.
- Las comprobaciones de URL y dirección de la lectura de políticas evitan
  destinos no públicos, pero no sustituyen a la revisión de seguridad del
  despliegue.

## Pendiente de conectar

Por orden aproximado de dependencias, según las specs de cada pieza:

1. Textos CP5 y detector NA2a: fusionar sus ramas.
2. Pasar la captura de aviso y las dos cargas al procesador de producción, con su bandera.
3. Conectar el clasificador de cookies no exentas y el agregador NA1 al consentimiento.
4. Conectar el hallazgo T4 y el combinador de ausencia al informe.
5. Conectar la lectura pasiva y el cruce de la política de cookies.
6. Conectar Luna, con clave de pago, salida de red y decisión de privacidad sobre el envío de capturas.

Las decisiones de retención y privacidad de las evidencias aún no están
implementadas. Ver la guía de operación.
