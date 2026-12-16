# Privacidad observable (Solistos v1)

Solistos añade una dimensión independiente de Privacidad a los informes de
análisis de la portada. Busca señales técnicas observables sobre cookies,
almacenamiento del navegador, solicitudes a otros hosts y decisiones de
consentimiento. Una web sin seguimiento conocido puede recibir evidencia
positiva aunque no muestre un banner. Solistos no emite conclusiones de
conformidad legal ni modifica el estado del sello.

La política global `mvp-global-v3` combina Ética y Privacidad al 50 % cuando ambas tienen cobertura suficiente. Si falta Privacidad o no pudo completarse, muestra como provisional la nota disponible de Ética y mantiene el estado «En revisión»; si Ética tampoco tiene nota, no inventa una cifra. Si el informe acredita una infracción legal en cookies o en la comparación documental de proveedores, la nota global queda fijada en 0; las puntuaciones técnicas de Ética y Privacidad se conservan y muestran por separado. Una discrepancia factual sin todos los elementos de una regla legal no activa esta regla. Ética usa `domain-ethics-v5` en informes nuevos `domain-v4`. Para clientes, la valoración de transparencia usa el inventario autenticado; para otros dominios usa la información pública sobre servicios externos. La evaluación pública complementaria y sus límites se explican en [Información pública sobre servicios externos](public-policy-transparency.md). Los informes históricos conservan la rúbrica con la que se generaron.

El resultado se redondea al entero más cercano. Ambas puntuaciones se presentan
también por separado. Si alguna
dimensión carece de cobertura suficiente, el estado global queda «En revisión»
y no se muestra una cifra combinada; las notas parciales y su cobertura siguen
visibles. Los criterios no aplicables no impiden el cálculo. Los informes
históricos sin evaluación `privacy-v1` no reciben una nota global combinada.

## Cómo se realiza el análisis

Cada análisis usa Chromium 1.65.0 en un contenedor efímero y un proxy de salida
dedicado. El navegador se configura en español (`es-ES`) y zona horaria de
Madrid; el informe identifica ese contexto. Solo se visita `/` del host
analizado. Se observan la carga inicial, aceptar, rechazar, la persistencia del
rechazo después de recargar y los controles individuales que coinciden con una
regla local revisada de proveedor.

Las páginas públicas y sus recursos se ejecutan dentro del navegador aislado.
Por ello los hosts contactados pueden recibir la IP pública de salida del
auditor. El proxy bloquea destinos no públicos, métodos no permitidos y
solicitudes fuera de alcance. Solo abre una ventana temporal para escrituras
de preferencias al elegir una opción o cambiar un proveedor. No envía
formularios ni realiza acciones de cuenta.

El presupuesto máximo agregado por análisis es de 120 segundos, 300 solicitudes
HTTP(S), 20 MiB recibidos, 30 controles de proveedor y ocho contextos limpios.
Los flujos usan contextos separados; los controles por proveedor que excedan la
capacidad disponible quedan `unknown`/`partial` y no se penalizan. Se destruyen
los contextos al terminar.

La falta de un rechazo utilizable o de paridad con aceptar es un incumplimiento
confirmado cuando el navegador ha funcionado y ha podido inspeccionar la
interfaz. La opacidad del sitio no se considera un `unknown`. Si un error propio
de Chromium, proxy o runtime impide evaluar criterios, se conservan como
`unknown`, el informe queda «En revisión» y no se publica la cifra global
combinada hasta resolverlo.

El aprovisionamiento de producción concede al rol `ds_worker` permiso de
ejecutar únicamente la función de finalización que persiste conjuntamente el
informe y su evaluación de Privacidad. La función legacy que no guarda esa
evaluación permanece revocada para el worker. La suite PostgreSQL comprueba
ambos permisos con los roles de runtime.

## Cómo leer la nota

La nota `Privacidad` es independiente del sello y aporta el 50 % de la nota
global ordinaria del MVP junto con la puntuación Ética vigente, que aporta el
50 % restante cuando ambas áreas tienen cobertura suficiente. Si falta esa
cobertura en Privacidad, la puntuación de Ética aparece como nota global
provisional y el estado continúa «En revisión»; no se calcula una cifra si
Ética tampoco tiene nota. La excepción jurídica de `mvp-global-v3` fija la nota global en
0 cuando el informe acredita una infracción legal, sin alterar las dos notas
técnicas. Los informes nuevos usan Ética v5; los históricos conservan la versión que tenían.
La nota Privacidad no concede, bloquea ni suspende una certificación. Los
informes históricos `privacy-v1` conservan la fórmula y lectura con las que se
generaron. Los informes nuevos usan `privacy-v3`: muestran la cobertura de sus
cinco criterios y no publican nota si alguno requerido sigue sin resultado. El
criterio de actividad previa se calcula exclusivamente con instantáneas de
cookies; peticiones y almacenamiento no sustituyen esa evidencia. La primera
visita, el cierre de un aviso informativo con «Entendido» y los flujos de
aceptación y rechazo se mantienen separados. «Entendido» no es consentimiento:
si una cookie no exenta atribuida con confianza alta aparece tras ese clic, se
registra como cookie anterior al consentimiento. Una conclusión de ausencia se
limita al flujo medido y requiere capturas completas.
La evidencia de cookies diferencia primera visita, aceptación y rechazo,
incluyendo la carga previa, el estado posterior al clic y la recarga cuando se
capturó. Cada fase muestra el total observado, hasta 15 nombres y dominios de
cookies, las coincidencias catalogadas y cuántas muestras se omitieron. Las
cookies sin coincidencia se muestran como no clasificadas; el informe no deduce
por ello que sean técnicas o infractoras. No se guardan sus valores. La
clasificación de mapas de calor incluye reglas con fuente oficial, sin inferir
venta de datos por la mera presencia de un proveedor.

La política histórica `privacy-v1` era:

| Criterio | Peso |
| --- | ---: |
| Actividad no esencial antes de elegir | 30 |
| Exceso y redundancia contextual | 10 |
| Visibilidad de aceptar y rechazar | 20 |
| Eficacia del rechazo y persistencia | 20 |
| Controles de proveedores | 20 |

En `privacy-v1`, cada hallazgo confirmado descuenta 0,25 (bajo), 0,5 (medio) o 1 (alto) punto
absoluto, hasta el peso del criterio. Coincidencias dudosas y evidencia
incompleta por un fallo o límite del auditor quedan como `unknown` y restan
cero. Los criterios desconocidos se excluyen del denominador; el informe muestra
la cobertura y los no aplicables. La opacidad de una interfaz no queda
`unknown` si el navegador está funcionando y pudo inspeccionarla; no hallar un
rechazo utilizable con paridad es un incumplimiento puntuable.
Si no hay señales conocidas y la observación está completa, la ausencia de
panel no baja la nota.

La regla cuantitativa inicial cuenta solo señales no esenciales activas después
de consentir: exceso si un proveedor tiene más de cinco cookies de un mismo
propósito o si un propósito supera diez cookies entre proveedores. No hay un
límite bruto de proveedores: solo se considera duplicación cuando se observa
que varios proveedores realizan la misma función.

## Evidencia y límites

El informe puede enumerar nombres de cookies y claves, proveedores y hosts
observados; no incluye valores de cookies, almacenamiento, cuerpos, HTML,
capturas, formularios ni credenciales. Distingue intentos bloqueados de
solicitudes completadas. Una coincidencia de nombre por sí sola no confirma el
proveedor: la regla local requiere atribución reproducible por el host/origen.

La API de producción lee solo el identificador del informe y `assessment_json`
de la tabla dedicada a esta evaluación. El worker no recibe permiso de lectura
sobre esa tabla y la fecha interna de persistencia no se expone.

El catálogo local v2 conserva las reglas originales de Google Analytics y
añade señales observables para Google Ads/Conversion Linker, Meta Pixel, TikTok
Pixel, LinkedIn Insight Tag, Matomo Cloud y los CMP Cookiebot, Didomi, iubenda,
OneTrust/CookiePro y Usercentrics. Cada regla conserva la URL, la fecha de
revisión, la licencia declarada, la confianza y los falsos positivos conocidos.
No se consultan catálogos remotos durante cada análisis.

Incluir Matomo significa únicamente reconocer señales del sitio auditado. No
instalamos Matomo ni añadimos SDK, cookies, cuentas, endpoints ni telemetría a
Desarrollo Seguro. Matomo Cloud se reconoce por su host observado (`matomo.cloud`). Las cookies
`_pk_*` del propio sitio no se atribuyen a Matomo: el catálogo no define
nombres de primera parte para Matomo, porque la versión autoalojada usa los
mismos nombres. Las instalaciones On-Premise ocultas tras un proxy propio o
un endpoint renombrado quedan sin atribución, porque no inspeccionamos rutas.
La navegación aislada sigue pudiendo contactar destinos que la página analizada
solicite por sí misma bajo el presupuesto de red publicado; este catálogo no
añade solicitudes. Una señal CMP se enumera como proveedor de consentimiento,
pero no cuenta como seguimiento, exceso ni incumplimiento por su sola presencia.
Una declaración de “interés legítimo” se registra como texto observado, no como
validación jurídica.

El alcance se limita a la portada y a señales catalogadas. No demuestra ausencia
total de seguimiento, conducta en otras rutas, en todas las regiones o en
navegaciones posteriores. Una evaluación `unknown` significa que una limitación
o un fallo del auditor impidió obtener evidencia suficiente. Si el sitio impide
identificar un control mientras la observación funciona, se informa como
incumplimiento puntuable del criterio de paridad en Privacidad.

## Uso operativo

El worker ejecuta Solistos con cada análisis manual y periódico. Las imágenes
de Chromium y del proxy se construyen como `development-security-privacy-browser`
y `development-security-privacy-egress`; el contenedor de Chromium no tiene
socket Docker ni montajes del host. CI ejecuta también un fixture sintético de
consentimiento y control de Google Analytics en Chromium con la red del
contenedor desactivada; ese resultado solo verifica el runtime y nunca se
presenta como evidencia de un dominio. Las pruebas de policy, presupuesto y
runtime se ejecutan con la suite del worker y los workflows de CI. Consulta
[Producción](production.md), [Verificación](verification.md) y la
[especificación operativa para agentes](../agentic-guidelines/desarrollo-seguro/solistos-phase.md)
para el despliegue, puertas y decisiones completas de la versión.
