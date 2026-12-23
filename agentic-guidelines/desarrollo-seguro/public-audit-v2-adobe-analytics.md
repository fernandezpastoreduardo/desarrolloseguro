# Reconocimiento de Adobe Analytics (`adobe-analytics`) en V2

Estado: especificación (2026-12-23). Fuente: dictamen n.º 22, sección 4, registrado en la memoria del proyecto. Lo que el dictamen no fija queda en `textos-a-comprobar-por-el-abogado.md` (sección «Adobe Analytics») y no se implementa.

## Alcance

- Reconocer, como regla de petición, una petición de Adobe Analytics que incluya el identificador de visitante `mid` (Experience Cloud ID, ECID) con valor, en las condiciones de host y ruta de esta spec.
- Publicar el literal de hallazgo que fija el dictamen, sin valores ni URL completa.
- Clasificar la regla como analítica de visitantes (categoría `analytics`).

Fuera de alcance: conectar la regla al informe o a la captura del navegador (ver «Pendiente»); penalizar por sí misma; declarar exenciones; publicar duraciones; reconocer `aid` o `vid` (ver consultas); reconocer dominios propios (ver consultas).

## Regla `adobe-analytics`

1. El host debe ser exactamente `data.adobedc.net` o exactamente `2o7.net` (comparación literal). Los subdominios no se reconocen hasta que el abogado los confirme.
2. La ruta debe empezar por `/b/ss/`.
3. Debe existir el parámetro `mid` con valor no vacío (tras recortar espacios). Es el único identificador reconocido en esta versión.
4. Si se cumplen 1 a 3, la confianza es alta. Cualquier otra combinación no se reconoce.
5. No se reconoce un parámetro `mid` vacío, con otro nombre o con distinta capitalización.

## Categoría y clasificación

- Proveedor: `adobe-analytics`. Categoría: `analytics` (analítica de visitantes).
- Tipo de identificador: `ecid` (Experience Cloud ID, según la documentación de Adobe citada por el dictamen).
- La regla no presume exención de consentimiento: queda sujeta a evaluación. Se expresa como `consentExemption: "not_presumed"`.
- No hay penalización automática: reconocer la petición no genera por sí mismo un hallazgo ni cuenta como incumplimiento. Tampoco se eleva a incumplimiento solo por el ECID (reserva de medición de audiencia de la AEPD, dictamen 22).
- No se publica ninguna duración. Ni la caducidad de cookies ni los periodos de conservación de Adobe se añaden en esta regla.

## Literal de hallazgo (dictamen 22, sección 4)

Texto base:

«Durante el análisis se observó una petición asociada a Adobe Analytics que incluía un identificador de visitante, antes de que se realizara ninguna elección sobre cookies. Según la documentación oficial de Adobe, este identificador permite asociar las mediciones de actividad a un mismo visitante.»

Como el identificador reconocido es `mid`, se añade:

«El identificador observado corresponde al tipo Experience Cloud ID (ECID), documentado por Adobe para la identificación de visitantes.»

No se publica el valor del identificador ni la URL completa.

## Criterios de aceptación

- Una petición `https://data.adobedc.net/b/ss/...?mid=<valor>` y una `https://2o7.net/b/ss/...?mid=<valor>` se reconocen con confianza alta, categoría `analytics`, tipo `ecid`.
- Sin `mid`, con `mid` vacío o solo con espacios, con otro host (incluidos `www.2o7.net`, `x.data.adobedc.net`, `2o7.net.evil.test`, `evil2o7.net`), con otra ruta (`/b/other`) o con entradas no válidas (no cadena, URL mal formada) no se reconoce y nunca lanza.
- `aid` o `vid` sin `mid` no se reconocen.
- `consentExemption` es `not_presumed` y no aparece ninguna duración en la salida.
- El literal publicado es exactamente el base más la frase ECID del dictamen.

## Pendiente

- Conectar la regla a los hechos de navegador: requiere ampliar el contrato de captura (ruta y nombres de parámetro) con una especificación previa.
- Presentación en el informe: depende de la conexión anterior y de la revisión jurídica de la consulta.
- Consultas abiertas en `textos-a-comprobar-por-el-abogado.md`: subdominios de `2o7.net`/`data.adobedc.net`, dominio propio acreditado, identificadores `aid`/`vid`, confirmación del prefijo de ruta.
