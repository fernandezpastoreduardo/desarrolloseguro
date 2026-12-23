# Reconocimiento de Microsoft Advertising ID Sync (`microsoft-ads`) en V2

Estado: especificación (2026-12-23). Fuente: dictamen n.º 22, sección 2, y su Anexo (cierre de reservas, 2026-12-23), registrados en la memoria del proyecto.

## Alcance

- Reconocer, como regla de petición, la sincronización de identificadores de Microsoft Advertising observada en la carga del sitio auditado.
- Clasificar la petición en uno de dos niveles: alta confianza o candidata.
- Publicar el literal de hallazgo jurídico que fija el dictamen, sin valores ni URL completa.

Fuera de alcance: penalizar por sí misma, publicar duraciones, reconocer cualquier dominio `bing.com`, conectar la regla al informe o a la captura del navegador (ver «Pendiente»).

## Regla `microsoft-ads`

1. El host debe ser exactamente `c.bing.com` (comparación literal, sin subdominios ni sufijos).
2. La ruta debe ser exactamente `/c.gif`.
3. Debe existir el parámetro `vid` con valor no vacío.
4. Corroboración: si existe además el parámetro `Red3` (con valor no vacío), la confianza es alta. Si solo existe `vid`, la petición es **candidata**.
5. Cualquier otro host (incluido cualquier otro `bing.com`), otra ruta o ausencia de `vid` no se reconoce.
6. La regla no se incorpora a la curación por host (`PRIVACY_TRACKER_CURATED_V1`): reconocer el host solo no basta, porque su uso sin ruta y parámetro no está acreditado.

## Categoría y clasificación

- Categoría: publicidad (`advertising`). Finalidad documentada por el proveedor: sincronización de identificadores, creación de audiencias y remarketing.
- La regla no está exenta de consentimiento en el uso documentado.
- La duración no se determina. No se publica ninguna duración: 390 días es el periodo de conservación declarado de datos UET, nunca duración de `vid` ni de la petición ID Sync; 180 días no tiene respaldo oficial. El modelo actual no admite campos de duración separados para una regla de petición, así que no se añaden.

## Sin penalización autónoma

- El reconocimiento alimenta las reglas existentes (identificador antes de elegir, petición tras el rechazo) sin duplicarlas.
- Una petición reconocida no genera por sí misma un hallazgo ni cuenta como incumplimiento.

## Literal de hallazgo (dictamen 22, sección 2)

«Durante el análisis se observó una petición a un servicio de Microsoft Advertising que incluía un identificador de visitante, antes de que se realizara ninguna elección sobre cookies. Según la documentación oficial del proveedor, este mecanismo se utiliza para la sincronización de identificadores, la creación de audiencias y el remarketing.»

No se publica el valor del identificador ni la URL completa.

## Criterios de aceptación

- Una petición `c.bing.com/c.gif` con `vid` y `Red3` no vacíos se reconoce con confianza alta.
- Con solo `vid` se reconoce como candidata.
- Sin `vid`, con `vid` vacío, con otra ruta, con otro host (`bing.com`, `www.bing.com`, `c.bing.com.evil.test`) o con entradas no válidas (no cadena, URL mal formada) no se reconoce y nunca lanza.
- La categoría es `advertising` y el proveedor `microsoft-ads`.
- El literal publicado es exactamente el del dictamen.
- Ninguna duración aparece en la salida de la regla.

## Pendiente

- Conectar la regla a los hechos de navegador: hoy las peticiones de terceros solo conservan `hostname` y `hasIdentifierParam`, sin ruta ni nombres de parámetro. Requiere ampliar el contrato de captura en core y una especificación previa de esa captura.
- Redacción de la presentación en el informe: depende de la conexión anterior.
