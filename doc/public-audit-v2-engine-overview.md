# Motor V2 de auditoría: piezas en curso

Este documento explica qué hace cada pieza nueva del motor V2 de análisis
públicos, cuáles están conectadas al procesador de producción, por qué algunas
siguen apagadas y cómo ejecutar sus pruebas. Describe el estado de `origin/main`
a fecha de 2026-12-22 (commit `114ed074`). Si el código cambia, este estado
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

Casi todas estas piezas son módulos que se pueden probar por separado. El
procesador de producción usa hoy dos de ellas: el catálogo de rastreadores y la
medición sin cookies (C2a). El resto está pendiente de conectar por fases.

## Estado de cada pieza

| Pieza | Qué hace | Estado en `main` |
| --- | --- | --- |
| Detector de aviso (T1) | Clasifica un snapshot de la página en un estado cerrado: aviso presente, presente sin reconocer, ausente sin truncar o no evaluable por truncado. | Fusionado. Solo lo usa la pieza de dos cargas. **No conectado.** |
| Captura de aviso (T2a) | Extrae del navegador el snapshot que consume el detector. | Fusionado. Solo se invoca si la observación recibe la opción `noticeSnapshot`, que hoy solo pasa la pieza de dos cargas. **No conectado.** |
| Dos cargas (T2b) | Observa dos cargas limpias con navegador nuevo y compara sus lecturas. Apagado por defecto: sin `enabled: true` no abre navegador. | Fusionado. No lo importa ningún flujo de producción. **No conectado.** |
| Captura visual de Luna (LV2) | Toma tres JPEG del viewport de escritorio en instantes fijos de la carga. Apagada por defecto: sin la opción `lunaVisionCapture` no captura nada. | Fusionado. Solo la pasa la pieza de dos cargas. **No conectado.** |
| Transporte y contrato de Luna | Construye la petición y lee la respuesta de Luna. Llama a la API de OpenAI (`/v1/responses`). | Fusionado. Nada lo importa. **No conectado.** Al conectarlo, las capturas saldrían del worker hacia un tercero. |
| Enmascarado, retención y conservación excepcional de evidencias (LV5, LV5b, LV5c) | Enmascara datos personales evidentes en las evidencias de Luna, decide el borrado y la revisión semestral, y registra el levantamiento de la conservación excepcional. | Fusionado como módulos. Ningún flujo de producción los llama ni escribe en almacén alguno. **No conectado.** Ver la guía de operación. |
| Combinador de ausencia | Combina el resultado visual de Luna con las evidencias deterministas y calcula el estado de ausencia y los topes de puntuación. | Fusionado. Lo usan el hallazgo T4 y su validador. **No conectado** al informe. |
| Clasificador de cookies no exentas | Cuenta las cookies de la primera carga que el catálogo reconoce como analíticas o publicitarias. No devuelve nombres, valores ni dominios. | Fusionado. Lo usan la pieza de dos cargas y sus comprobaciones. **No conectado** al informe de producción. |
| Catálogo de rastreadores | Dice si un host o una cookie pertenece a un proveedor conocido. Incluye 21 proveedores curados (con Pinterest y las redes sociales) y una semilla de dominios. | Fusionado y **activo** en el procesador con navegador (anotación de hosts y cookies). |
| Medición sin cookies (C2a) | Mide los identificadores que se transmiten a proveedores antes de elegir y, si está activa la observación tras rechazar, después de rechazar. | Fusionado y **conectado** al procesador con navegador. Requiere `DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED=true` y `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true`; sin el navegador V2 no se ejecuta. |
| Lector y localizador de la política (CP1 a CP2) | Localiza una página de política de cookies del sitio, la lee y extrae nombres de cookie declarados con categoría cerrada. Tiene límites de red y protección SSRF. | Fusionado. Sin conexión a flujos de producción. |
| Lectura pasiva de la política (CP3) | Une el localizador con el lector. Apagada por defecto. | Fusionado. Nada lo importa. **No conectado** (la spec lo dice expresamente). |
| Cruce política/observado (CP4) | Compara las cookies declaradas en la política con las observadas en la primera carga limpia. | Fusionado. Solo lo usan sus pruebas y fixtures. **No conectado.** |
| Textos de la política (CP5, CP5b y CP5c) | Textos aprobados por el abogado y tabla de cookies declaradas para el informe. | Fusionado en `public-audit-v2-cookie-policy-copy*.ts`. El informe de producción no los muestra: solo los usa un módulo de diferencias de catálogo. **No conectado.** |
| Agregador «no aplica» (NA1) | Decide la etapa de consentimiento «no aplica» a partir de las dos cargas ya reducidas. Función pura. | Fusionado. Nada de producción lo importa. **No conectado.** |
| Detector de controles de consentimiento (NA2a, NA2b y NA2c) | Detecta controles de aceptar, rechazar y configurar, con su vocabulario, sus clases y su contexto. | Fusionado (`public-audit-v2-consent-control-*.ts`). Lo usa la lectura de la etapa de consentimiento, que no está conectada. **No conectado.** |
| Adaptador de consentimiento y nota V3 | Traduce la etapa de consentimiento y la ausencia de aviso a estados de la rúbrica V3 (`public-audit-v2-score-v3-*.ts`). | Fusionado. El esquema del informe publicado (`core`) acepta los campos opcionales `consentStage` y `scoreV3`, pero el ensamblador de informes no los rellena. **No conectado.** |
| Hallazgo de ausencia sin aviso (T4) | Genera el hallazgo `no_notice_unexempt_cookies_before_choice`, con gravedad grave y referencia a la LSSI art. 22.2 (dictamen #10). | Fusionado. Su validador no tiene importadores de producción. **No conectado** al informe. |

Resumen: lo que llega hoy al informe de producción desde esta lista es el
**catálogo de rastreadores** y la **medición sin cookies (C2a)**, ambos a través
del procesador con navegador y con su bandera. El resto es código probado pero
aislado, o tiene el esquema preparado sin que nadie produzca sus datos.

## Completitud de la etapa de consentimiento («no aplica»)

- Si un servicio de terceros (por ejemplo, el gestor de consentimiento o una red publicitaria) no responde ni al repetir la carga, la etapa queda «No concluyente», el informe la nombra y termina completo. No se afirma que falte el aviso ni el seguimiento; lo que sí se observó cuenta con normalidad. El texto es provisional.
- Si la etapa queda «no aplica» (sin cookies ni claves de almacenamiento no exentas y sin controles de consentimiento), el paso de rechazo no es necesario: un sitio sin control de rechazo no deja incompleta la observación esencial, y la nota se calcula.
- La lectura de cookies y almacenamiento es completa cuando no se ha descartado ninguna entrada que no se pudiera leer (dominio no válido, frame sin almacenamiento legible, IndexedDB sin nombre). Los duplicados y las peticiones bloqueadas por la puerta de peticiones no cuentan para esa completitud.
- Una clave de almacenamiento local que el catálogo no reconoce (por ejemplo, una preferencia propia del sitio) deja la etapa en «No concluyente» hasta que haya una clasificación acreditada. Así lo fija la spec de «no aplica», sección 3 (D10).

Detalles de implementación: `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-not-applicable.md`, secciones 20 y 21.

## Tiempo del análisis: etapa de red sin observación de privacidad de la V1

La primera petición de cada análisis V2 (la etapa de red) ejecuta las sondas
DNS, TLS, HTTP y cabeceras, que terminan en menos de un segundo. Antes de
esta mejora, el coordinador lanzaba además la observación de privacidad de la
V1 (un navegador con su propia red y proxy que cargaba el sitio varias veces y
pulsaba aceptar y rechazar), cuyo resultado la V2 no usa. Eso costaba entre 13
y 23 s por análisis y hacía peticiones de más al sitio. Ahora la etapa de red
de la V2 pide `skipPrivacyObservation` y el coordinador no la ejecuta. El
análisis de `/app/` y la auditoría privada siguen igual. La especificación y
las pruebas están en `agentic-guidelines/desarrollo-seguro/public-audit-v2-analysis-time.md`.

La limpieza de contenedores, red y volumen de cada petición también es más
rápida: el ejecutor, el navegador y el proxy se borran a la vez, y un borrado
que falla nunca impide intentar los demás (ahorro de 2 a 3 s por análisis).

## Banderas

Las piezas que hacen observaciones de navegador (dos cargas, captura de aviso,
captura visual de Luna, lectura de política) están detrás de una opción de
llamada apagada por defecto. Las funciones puras (detector, combinador, cruce,
agregador NA1, hallazgo T4, textos CP5) no tienen bandera porque no hacen nada
por sí mismas. Las banderas de entorno controlan el procesador con navegador,
la medición sin cookies, la lectura y la solicitud en la API. Un valor distinto
de `true` o `false` aborta el arranque. La lista completa y su significado están
en la guía de operación.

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
- `worker/src/public-audit-v2-cookieless-*.ts`: medición sin cookies (C2a).
- `worker/src/public-audit-v2-notice-*.ts`: detector de aviso (T1), captura del
  snapshot (T2a), dos cargas (T2b) y vocabulario de avisos.
- `worker/src/public-audit-luna-vision-*-v1.ts`: captura visual (LV2), petición
  y lectura de la respuesta de Luna.
- `worker/src/public-audit-luna-evidence-*-v1.ts`, `public-audit-luna-legal-hold-*-v1.ts`:
  enmascarado, retención, borrado y conservación excepcional (LV5).
- `worker/src/public-audit-v2-absence-*.ts`, `public-audit-v2-no-notice-*.ts`:
  combinador de ausencia, evidencias y topes, hallazgo T4 y su validador.
- `worker/src/public-audit-v2-cookie-policy-*.ts`: localizador, lector,
  comprobaciones de URL y dirección, lectura pasiva, cruce (CP1 a CP4) y textos
  (CP5).
- `worker/src/public-audit-non-exempt-cookies-classifier.ts`,
  `public-audit-non-exempt-cookie-categories.ts`: clasificación de cookies no
  exentas.
- `worker/src/privacy-tracker-*.ts`, `public-audit-v2-tracker-recognition-annotator.ts`:
  catálogo de rastreadores y anotación de hosts y cookies.
- `worker/src/public-audit-v2-consent-*.ts`: agregador «no aplica» (NA1),
  detector de controles (NA2a) y lectura de la etapa de consentimiento.
- `worker/src/public-audit-v2-score-v3-*.ts`: adaptador de la nota V3 y pesos.
- `core/src/public-audit-luna-vision-*-v1.ts`: contratos, límites y formatos de
  Luna compartidos por worker y API.
- `core/src/public-audit-published-*-v2.ts`: esquema del informe publicado, con
  los campos opcionales de etapa de consentimiento y nota V3.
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
puras. Para comprobar un sitio real hace falta el procesador completo.

## Límites conocidos

- Reconocer un host o un nombre de cookie no prueba que se transmitieran datos
  ni a quién. Solo indica que figura en el catálogo.
- Ninguna pieza pendiente cambia la puntuación ni el informe público hasta que
  se conecte de forma explícita y con su spec aprobada.
- Las comprobaciones de URL y dirección de la lectura de políticas evitan
  destinos no públicos, pero no sustituyen a la revisión de seguridad del
  despliegue.

## Pendiente de conectar

Por orden aproximado de dependencias, según las specs de cada pieza:

1. Pasar la captura de aviso y las dos cargas al procesador de producción, con su bandera.
2. Conectar el clasificador de cookies no exentas, el agregador NA1 y el detector de controles (NA2) a la etapa de consentimiento del informe.
3. Hacer que el ensamblador de informes rellene `consentStage` y `scoreV3`. Hoy el esquema los acepta, pero ningún flujo los produce.
4. Conectar el hallazgo T4 y el combinador de ausencia al informe.
5. Conectar la lectura pasiva y el cruce de la política de cookies, y mostrar en el informe los textos CP5 correspondientes.
6. Conectar Luna, con clave de pago, salida de red, decisión de privacidad sobre el envío de capturas y la retención de evidencias (LV5) en un flujo de producción.

Las decisiones de retención y privacidad de las evidencias tienen módulos
fusionados, pero no están conectadas a ningún almacén ni proceso. Ver la guía de
operación.
