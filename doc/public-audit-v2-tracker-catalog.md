# Catálogo de rastreadores (motor V2)

## Qué es

Un catálogo interno que dice si un hostname o una cookie pertenece a un proveedor de seguimiento conocido. Tiene dos partes:

- **Curación propia** (`src/privacy-tracker-curated-v1.ts`): 31 entradas. 17 proveedores frecuentes en sitios españoles (Google Analytics, Google Tag Manager, Google Ads, Meta Pixel, TikTok Pixel, LinkedIn Insight, Microsoft Clarity, Matomo Cloud, HubSpot, Pinterest, Criteo, Taboola, Outbrain, Adobe Analytics, Yandex Metrica, Hotjar y X Pixel) y 4 de redes sociales añadidos el 2026-12-21 (LinkedIn, TikTok, YouTube y ShareThis, categoría `social`), más las de Pinterest y las 8 añadidas el 2026-12-25 (Amazon Ads, JW Player, Permutive, Marfeel, Comscore, SENSIC, Metricool y Cloudflare Web Analytics). Cada entrada tiene categoría, hostnames, cookies documentadas, la URL oficial de referencia y su fecha de comprobación (`sourceVerifiedAt`). Además, cuando la fuente lo declara, indica el proveedor tal como lo nombra (`referenceProvider`), la finalidad (`referencePurpose`) y la duración de referencia (`referenceDuration`). Estos datos describen lo que dice la fuente y no se confunden con lo observado en la sesión: el clasificador no los rellena. Meta Pixel se reconoce por `connect.facebook.net` y `facebook.net`; `www.facebook.com` no está en la lista. Matomo Cloud se reconoce por `matomo.cloud` y no tiene nombres de cookie de primera parte, porque la versión autoalojada usa los mismos nombres y atribuiría cookies de sitios ajenos.
- **Semilla** (`src/privacy-tracker-seed-v1-data.ts`): 143.866 dominios de seguimiento sin clasificar por proveedor.

La curación tiene prioridad sobre la semilla.

## De dónde sale la semilla

Lista `tracking.txt` de The Block List Project, `https://github.com/blocklistproject/Lists`, descargada el 16 de diciembre de 2026. El fichero generado incluye su cabecera de origen.

SHA-256 fijado del fichero verificado: `f1de1c81739ce2480b1dea890e9be6a1212008b19318b585102cc64e7013b0f1`.

Licencia: Unlicense según el LICENSE del repositorio (`blocklistproject/Lists`). La cabecera del fichero descargado indica `License: MIT`. Se conserva ese aviso de origen en la cabecera del módulo generado y no cambia el comportamiento del catálogo. No hay atribución en la interfaz.

## Cómo regenerar la semilla

No hay red en el script. La descarga se hace a mano y el fichero se pasa como argumento, desde `apps/desarrollo-seguro/worker`. El script comprueba el SHA-256 de los bytes recibidos contra el valor fijado y rechaza cualquier fichero distinto con `sha256_mismatch`, sin regenerar nada:

```sh
curl -fsSL -o /ruta/segura/tracking.txt https://raw.githubusercontent.com/blocklistproject/Lists/master/tracking.txt
node scripts/generate-privacy-tracker-seed.mjs /ruta/segura/tracking.txt
```

El script imprime los contadores de descarte (IP, `localhost`, puertos o rutas, líneas malformadas, duplicados) y reescribe `src/privacy-tracker-seed-v1-data.ts`. No edites ese fichero a mano.

## Límites

- Reconocer un host o un nombre de cookie no prueba que se transmitieran datos ni a quién. Solo indica que figura en el catálogo o en una lista de seguimiento.
- `classifyTrackerHost` devuelve el `providerId` estable del proveedor curado, además de su categoría y del dominio coincidente. El nombre visible puede repetirse entre entradas, por eso no se usa como identificador.
- Una cookie se reconoce solo si su nombre coincide con uno de los nombres curados (distingue mayúsculas) y además su dominio pertenece al proveedor, o es una cookie de primera parte con uno de los nombres que el proveedor declara como propios. Los proveedores sin nombres verificados en su documentación oficial no tienen cookies registradas.
- La semilla clasifica dominios sin proveedor identificado, por lo que no permite atribuir una finalidad concreta.
- Nombres de cookie verificados en documentación oficial (2026-12-16): Meta `_fbp` (propia del sitio), TikTok `_ttp`, `ttcsid_*`, `ttclid` (propias del sitio; `_ttp` con finalidad publicitaria y 13 meses según la ayuda del píxel, comprobación 2026-12-21) y Clarity `_clck`/`_clsk` (propias del sitio, confirmado en la página oficial). Google Analytics `_ga` y `_ga_<container-id>` (patrón `_ga_*`) se reconocen como propias del sitio: la ayuda oficial de GA4 ([Cookie usage on websites](https://support.google.com/analytics/answer/11397207)) declara que sus etiquetas usan cookies de primera parte. Las cookies adicionales de la vinculación con Google Ads no se nombran en esa página y no se registran; `_gid`, `_gat` y `_fbc` tampoco.
- Hotjar se reconoce por sus hosts (`hotjar.com`, `hotjar.io`, según su guía oficial de CSP) y por las cookies de su código de seguimiento (`_hjSessionUser_*`, `_hjSession_*` y las demás `_hj*` documentadas), que su documentación declara de primera parte.
- El píxel de X se reconoce por los hosts que su guía oficial de conversiones declara (`ads-twitter.com`, `ads-api.twitter.com`, `analytics.twitter.com`). Los embeds (`platform.twitter.com`) y el acortador `t.co` no cuentan como píxel. No tiene cookies registradas: X no publica el nombre de la cookie propia que usa.
- Redes sociales (verificado el 2026-12-21, solo lectura de documentación oficial):
  - LinkedIn: `bcookie`, `bscookie` y `lidc` en `linkedin.com`, según su tabla oficial de cookies. No se registran `lang` (preferencia), `li_sugr`, `UserMatchHistory`, `AnalyticsSyncHistory` ni `ln_or` (publicidad o analítica de LinkedIn).
  - TikTok: `ttwid` en `tiktok.com`, según su política oficial de cookies. `ttp` figura en esa política, pero ninguna fuente consultada la identifica expresamente como cookie: está en `pendingVerificationCookieNames` y no clasifica hasta verificarla. Equivalencia `ttp` = `_ttp`: no permitida. `sid_tt`, `default_lang`, `locale` y `security_verification_ticket` no se registran por ser funcionales o de seguridad. `fbp` es una cookie de Meta ya cubierta en su entrada. El nombre `ttp` difiere del `_ttp` del píxel de TikTok, que la política oficial no documenta.
  - YouTube: `VISITOR_INFO1_LIVE`, `__Secure-YENID` y `__Secure-ROLLOUT_TOKEN` en `youtube.com`, según la página oficial de Google que las asocia a YouTube, con finalidad analítica o de personalización. No se registran `PREF`, `YSC`, `__Secure-YEC`, `AEC` ni `__Secure-YNID` por su finalidad declarada funcional, de seguridad o de servicio, ni `NID` ni `CONSENT`, que esa página no vincula a YouTube. No se declara `youtube-nocookie.com`, que no figura en la documentación consultada.
  - ShareThis: `_stid` y `_stidv` en `sharethis.com`, según su aviso de privacidad oficial. `__stid` no aparece en esa fuente y no se registra.
  - Pinterest (2026-12-21, `pinterest-tag`, página oficial "Parámetros de etiquetas y cookies de Pinterest"): `_pin_unauth` es de primera parte (se reconoce en el sitio auditado) y `_pinterest_ct_ua` es su copia de tercera parte (se reconoce solo en el dominio `ct.pinterest.com`). Duración de referencia: un año. La página no atribuye el dominio de la copia de tercera parte, así que una cookie en `.pinterest.com` no se reconoce hasta verificarlo. La categoría es publicidad.
  - Pinterest `_epik` y `_derived_epik` (2026-12-23, decisión del desarrollador; página oficial de parámetros y cookies, en la versión en español): primera parte del sitio auditado, categoría publicidad y duración de referencia de un año. Se reconocen solo en el dominio del sitio auditado, nunca en dominios de Pinterest. «Un año» es la referencia documental general de la fuente, no la caducidad individual de estas cookies; la caducidad real sale de la cookie observada.
  - Descartados por no verificar nombres en fuente oficial: Meta (`fr`, `datr`, `sb`, `c_user`, `wd`, `presence`: la documentación de cookies y de plugins consultada no los lista), X (`guest_id`, `personalization_id`, `twid`, `ct0`, `kdt`, `auth_token`: la política oficial no los nombra; la página de ayuda devolvió 403), Pinterest `_pinterest_sess` (sesión), `_routing_id` (enrutado funcional) y `_pinterest_ct_rt` (sesión) no se registran por finalidad funcional; No se conserva el valor de ninguna de ellas, y `_auth` y `_b` no constan en la fuente y AddThis (sin documentación oficial accesible; el servicio aparece como discontinuado en fuentes de terceros).

## Finalidades con fuente oficial (2026-12-25)

Una entrada lleva finalidad solo si una fuente oficial del proveedor la describe y el dominio se le puede atribuir de forma comprobable (su documentación o el registro del dominio). La finalidad documentada del proveedor vale para cualquier dominio comprobadamente suyo. Publicidad: Google Ads (`doubleclick.net`, `googleadservices.com`, `googlesyndication.com`), Permutive (`edge.permutive.app`) y Amazon Ads (`amazon-adsystem.com`). Analítica: Marfeel (`mrf.io`, `newsroom.bi`), JW Player (`jwpltx.com`), Comscore (`scorecardresearch.com` y `.net`), SENSIC (`sensic.net`), Metricool (`tracker.metricool.com`) y Cloudflare Web Analytics (`cloudflareinsights.com`).

Sin finalidad atribuible: Prometeo y los envíos `ccm` a `google.com` o `google.es`. Las fuentes y literales están en [la especificación](../agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-catalog.md), sección 10.

## Atribución publicable de proveedores

El módulo `src/privacy-tracker-attribution.ts` redacta, de forma pura, el texto que puede publicarse para atribuir una tecnología a un proveedor. No se conecta al informe. El llamador declara qué evidencia tiene y el módulo devuelve el texto admitido por el dictamen n.º 13, 5.c:

| Evidencia declarada | Texto |
|---|---|
| Coincidencia de nombre y dominio en el catálogo | Tecnología asociada a X en el catálogo de referencia. |
| Coincidencia y documentación oficial con finalidad publicitaria | Tecnología documentada por X con finalidad publicitaria. |
| Proveedor técnicamente identificado | Tecnología de X identificada durante la auditoría. |
| Comunicación efectiva con infraestructura identificada | Se ha observado una comunicación con infraestructura identificada de X. |
| Transmisión de datos concretos acreditada | Se ha observado la transmisión de los datos identificados en la evidencia. |

Las tres últimas exigen evidencia técnica explícita que el catálogo no produce. Si la documentación oficial no declara finalidad publicitaria, no hay texto. El módulo también exporta el texto general de la tabla de tecnologías.

Estas asociaciones no acreditan por sí solas que el proveedor interviniera en la sesión, que recibiera información ni la finalidad concreta con que el sitio usa la tecnología.

## Dictamen #13: Pinterest, TikTok y lenguaje de atribución

Decisiones del abogado, sustituyen a las anteriores. Dictamen completo: [`agentic-guidelines/desarrollo-seguro/legal-dictamen-texts-controls-evidence.md`](../agentic-guidelines/desarrollo-seguro/legal-dictamen-texts-controls-evidence.md), apartado 5.

- **Pinterest.** Se incorporan `_pin_unauth` y `_pinterest_ct_ua`. Categoría principal: publicidad, con medición publicitaria como finalidad complementaria. Duración de referencia: un año, según la documentación oficial de Pinterest (parámetros de etiquetas y cookies). La duración observada en el navegador se muestra aparte; si se observan siete días, no se publica un año como duración observada.
- **TikTok.** `_ttp` queda aprobada por su documentación oficial (relación de eventos con campañas publicitarias). `ttp` queda **pendiente**: el dictamen no admite el campo `ttp` de su API de eventos como prueba de una cookie. La política general de cookies de TikTok, en la que aparece `ttp` según la investigación de 2026-12-21, debe enviarse al abogado antes de activar esa entrada. Ambas entradas no son equivalentes.
- **Atribución.** Una coincidencia por nombre y dominio se presenta como «Tecnología asociada a Pinterest en el catálogo de referencia». No demuestra que el proveedor instalara la cookie, recibiera información o interviniera en el tratamiento. La presentación como «proveedor identificado» exige evidencias propias de la sesión.
- **Discrepancia acreditada.** El texto de discrepancia entre información declarada y comportamiento acreditado no se activa por coincidencia de nombre y dominio.
- **Pendiente.** Verificación de la fuente de `ttp`.

## Dictamen #14: catálogo de cookies de publicidad

- **Pinterest.** `_pinterest_ct_ua` se reconoce solo en `ct.pinterest.com`; en `.pinterest.com` u otro dominio no clasifica.
- **`_pin_aem`.** Pinterest la declara cookie de primera parte del sitio, con datos de coincidencia con hash y una duración de un año. Se reconoce solo en el dominio del sitio auditado, nunca en dominios de Pinterest.
- **`_epik` y `_derived_epik`.** Pendientes. Pinterest documenta su finalidad, pero no declara si son de primera o tercera parte ni su duración, así que no se reconocen ni se les asigna proveedor. Detalle y pregunta pendiente en la spec, sección 9.
- **`ttp` de TikTok.** Sigue sin reconocerse; `_ttp` no se extiende a `ttp`. `_ttp` se reconoce también como tercera parte en `.tiktok.com` (dictamen n.º 22, 3), mediante el campo de dominios de cookie, sin cambiar la clasificación de `tiktok.com` como red social.

## Dictamen #15: estado de `ttp`

El dictamen n.º 15 (2026-12-22) confirma que `ttp` queda inerte hasta que se verifique documentalmente, de forma independiente, que TikTok la identifica como cookie. `_ttp` no cambia. Dictamen completo: [`legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md`](../agentic-guidelines/desarrollo-seguro/legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md), apartado A.1.
