# Sello verificable de informe

El API puede emitir un identificador aleatorio de 256 bits para `grumphya.com`, `www.grumphya.com` o `desarrolloseguro.org`, con perfil `domain-v1`, `domain-v2`, `domain-v3` o `domain-v4` (el perfil activo actual es `domain-v4`). Solo guarda su SHA-256. El sello no tiene fecha de caducidad: es válido mientras no se revoque y la certificación del dominio esté activa con un informe certificado fresco. No depende de que se conserve el informe con el que se emitió, así que la purga de informes a los 90 días no lo borra. Al emitirlo se exige una certificación `active` con informe certificado vigente. El token no se fija al UUID de ese primer informe: en cada verificación se comprueba el `certifiedReportId` actual. Una renovación elegible mantiene el mismo sello; una certificación suspendida, un informe vencido, o la revocación lo ocultan. No se emite desde datos de muestra, desde una identidad sin informe certificado vigente o desde un informe bloqueado.

La certificación beta se persiste por dominio (`pending`, `active` o
`suspended`). La emisión requiere una certificación `active`; la verificación
resuelve el informe vigente desde el estado público y comprueba que su ID
coincida con `certified_report_id`. Los informes históricos nunca se presentan
como vigentes. Una suspensión oculta automáticamente el sello y una evaluación
elegible posterior lo reactiva sin cambiar el dominio autorizado ni el snippet
del sitio.

En el portal de informes, la tarjeta de estado de certificación beta solo se
muestra para los clientes actuales `grumphya.com` y `desarrolloseguro.org`.
Las auditorías de otros dominios no presentan estados de certificación.

El scheduler de certificaciones comprueba cada cinco minutos si hay auditorías
que llevan 40 minutos pendientes. Solo las auditorías programadas reutilizan
informes de menos de 40 minutos; las solicitudes manuales mantienen la política
actual de Beta, sin caché ni enfriamiento. Esto deja margen para renovar el
informe antes de su caducidad y evita añadir hasta otra hora de espera.
Tras completarse una auditoría elegible, la verificación del token ya instalado
resuelve el nuevo informe certificado y conserva el sello sin volver a emitir
otro token. Mientras el escaneo está en cola o ejecutándose, o si el informe
vence antes de completarse, el widget lo oculta hasta que exista un informe
fresco; una suspensión real también lo oculta.

`grumphya.com` y `www.grumphya.com` usan la misma identidad solo si un informe
reciente observó una cadena completa de redirección permanente 301/308 entre
ambos nombres y el escáner validó todos sus destinos. El destino observado es
el hostname canónico; no se presupone que gane el dominio raíz. El informe
conserva el hostname solicitado y los campos acotados del salto. El portal
muestra esa evidencia y, si existe, presenta el informe certificado vigente
del destino. Una redirección temporal, un destino ajeno, una cadena inválida o
evidencia vencida no fusionan identidades.

## Emisión

El deploy genera una clave aleatoria local en `/opt/desarrollo-seguro/secrets/development_security_badge_issuer_token` si no existe y la monta solo en el API de Desarrollo Seguro. El archivo es de `root` y modo `0400`; el secreto no se entrega a GitHub, al navegador ni a Grumphya.

Para emitir desde el checkout de Desarrollo Seguro en el VPS, ejecuta el helper como `root` con el UUID de un informe real:

```sh
node scripts/issue-report-badge.mjs <uuid-del-informe-real> [hostname]
```

El helper valida el UUID, lee la clave solo desde el archivo privado y muestra la respuesta pública de emisión. La API guarda solo SHA-256 del token aleatorio; conserva el token y `verifyUrl` de la salida para el embed. No se puede recuperar después. La emisión acepta `grumphya.com`, `www.grumphya.com` o `desarrolloseguro.org` y resuelve la identidad del hostname canónico. Se rechaza si no hay una certificación activa con informe vigente o si el hostname no pertenece al perfil de análisis de dominio. El UUID devuelto identifica el informe vigente al emitir; no debe fijarse en el embed. Para el sello del footer de Desarrollo Seguro, sustituye el atributo `data-token` vacío de las páginas públicas por el token emitido para `desarrolloseguro.org`.

La emisión se autoriza con el secreto que solo conserva el VPS:

```http
POST /api/desarrollo-seguro/v1/badges
Authorization: Bearer <DS_BADGE_ISSUER_TOKEN>
Content-Type: application/json

{"hostname":"grumphya.com","reportId":"<uuid-del-informe-real>"}
```

La respuesta contiene `hostname`, `canonicalHostname`, `reportId`, `token` y `verifyUrl`. Conserva el token devuelto; no se puede recuperar después.

## Verificación desde la página pública y el sitio

`verifyUrl` abre `/desarrollo-seguro/verificar.html`. El token va en el fragmento `#` de la URL, que no se envía al servidor al abrir la página. El verificador lo lee y elimina el fragmento del historial del navegador antes de hacer peticiones. Consulta primero `GET /api/desarrollo-seguro/v1/domains/<hostname>/status` y obtiene `lastReport.certification.certifiedReportId`; después consulta `POST /api/desarrollo-seguro/v1/badges/verify` con `cache: "no-store"`. El token solo va en el cuerpo de la petición de verificación. Si la API confirma el sello, la página muestra el estado de autenticidad y solicita el informe público para presentar dominio, veredicto, certificación beta, puntuación, categorías, fecha, alcance y caducidad. El enlace abre `/app/?report=<reportId>`, el formato que consume el buscador. La página admite sellos de `grumphya.com`, `www.grumphya.com` y `desarrolloseguro.org`, los mismos dominios que el widget y el API. Si la autenticidad falla, no se muestran el resumen ni el enlace al informe, y la ficha usa las denominaciones y el texto del dictamen n.º 15: «Verificación no disponible» ante un fallo de comunicación, «Verificación pendiente» si no hay informe certificado vigente y «Estado del sello no verificable» en el resto. La página usa `noindex`, `nofollow` y `no-referrer`.

La comprobación es un `POST` con el token en el cuerpo JSON, por lo que no aparece en la URL ni en los access logs. La API comprueba que el `reportId` recibido sea el `certifiedReportId` vigente, que la certificación esté activa, que el informe certificado no haya caducado, que el sello no se haya revocado, que la identidad del alias tenga evidencia reciente y que el origen sea el sitio autorizado. Una respuesta fallida incluye un código seguro (`hostname_not_authorized`, `report_not_current`, `badge_expired`, `badge_revoked`, `redirect_not_valid` o `network_failure`); el widget conserva ese código como diagnóstico DOM y mantiene el enlace oculto. El código `badge_expired` indica un token desconocido o mal formado. Los diagnósticos no incluyen tokens.

Para incluirlo en `grumphya.com`, usa el `token` devuelto por la emisión. El widget remoto resuelve el informe actual; `data-report-id` es opcional y no debe quedar codificado en el sitio. El widget solo revela el enlace cuando el estado público es `fresh` o `updating`, la certificación está activa y la verificación del servidor confirma que el informe certificado sigue fresco. Si se copia a otro dominio, el navegador envía el origen de ese dominio y la comprobación falla de forma cerrada:

```html
<a data-ds-verified-badge
   data-token="TOKEN_EMITIDO"
   data-hostname="grumphya.com"
   hidden>Comprobando sello…</a>
<script src="https://desarrolloseguro.org/desarrollo-seguro/badge-widget.js" defer></script>
```

La política CSP del sitio que incrusta debe permitir el script `https://desarrolloseguro.org` y las conexiones `connect-src https://desarrolloseguro.org`.

El servidor entrega `Cross-Origin-Resource-Policy: cross-origin` únicamente
para `/desarrollo-seguro/badge-widget.js`, porque el sitio que lo incrusta
puede aplicar COEP `require-corp`. El resto del sitio mantiene sus cabeceras
actuales. La respuesta del widget usa `Cache-Control: no-store` para que el
navegador cargue siempre su versión vigente.

El widget genera la insignia compacta con el logo aprobado y estilos Sass
incluidos en el propio script. Esos estilos se aplican como hoja construible
(`adoptedStyleSheets`), no como elemento `<style>`, de modo que las páginas de
Desarrollo Seguro no necesitan `'unsafe-inline'` en `style-src`. Si el navegador
no admite hojas construibles, el sello no se muestra (fallo cerrado). El logo SVG se entrega mediante una URL `blob:`
para que pueda mostrarse bajo la CSP de Grumphya, que permite imágenes `blob:`
pero no imágenes externas. La insignia aparece solo después de verificar el
sello; enlaza a la página pública anterior. En el sitio de Desarrollo Seguro,
el helper de verificación se empaqueta dentro de `verificar.js` durante el
build, de modo que la CSP con hashes y SRI controla un solo script de entrada.

El API permite CORS solo desde `https://grumphya.com` y `https://desarrolloseguro.org`. En la página de Desarrollo Seguro, el navegador realiza una petición same-origin; el servidor acepta esa solicitud con `Sec-Fetch-Site: same-origin` cuando el navegador omite `Origin`. Un origen distinto o una respuesta de red fallida no muestra el sello.

## Límite de ritmo

Las rutas `badges` comparten el límite de la API pública: 60 peticiones por minuto y origen, con un techo de 1200 por minuto para todo el proceso. Al superarlo responden 429 con `Retry-After` y el widget oculta el sello. Lo aplica el API; no hay que cambiar Caddy ni el VPS.

## Pasos manuales al desplegar la vigencia sin caducidad

La migración `114_report_badge_without_expiry` la aplica el despliegue. Ningún paso de esta lista es automático:

1. Antes de desplegar, revoca los sellos ya emitidos que no quieras que vuelvan a verse. Los sellos no revocados que habían superado sus 30 días vuelven a ser válidos en cuanto la certificación esté activa y fresca. Si no tienes el token o el `reportId`, no puedes revocarlos antes: revoca el dominio entero nada más desplegar (ver [Revocación](#revocación)) y emite un sello nuevo.
2. Después de desplegar, carga cada sitio con sello y comprueba que la insignia aparece.
3. Si no aparece porque el sello se borró en una purga anterior (la verificación responde `badge_expired`), emite uno nuevo y sustituye el `data-token` del sitio: el de `desarrolloseguro.org` en sus páginas públicas y el de `grumphya.com` en el embed de ese sitio (ese no sin decisión expresa: ver el [aviso](#revocación)). Un sello borrado no se recupera.
4. Conserva el `reportId` de la respuesta de emisión junto al token: la revocación pide ambos, aunque ese informe ya se haya purgado.

Si se vuelve a la versión anterior de la API, los sellos emitidos con esta versión dejan de mostrarse (no tienen `expires_at`); hay que emitirlos de nuevo.

## Revocación

**Aviso para `grumphya.com`:** revocar ese dominio, o cambiar el `data-token` publicado en su web, apaga el sello de Grumphya
y no vuelve a verse hasta editar la web de Grumphya, que no se toca. No lo hagas sin una decisión expresa del responsable.
Esto incluye los pasos de arriba y de abajo que hablan de revocar el dominio o sustituir el `data-token` de ese sitio.

Restaurar una copia de la base no deshace las revocaciones: ver «Sellos revocados» en
[las copias cifradas](copias-cifradas-de-la-base-de-datos.md).

### Todo un dominio (token perdido o filtrado)

El sello no caduca, así que un token que ya no controlas se anula revocando el dominio. No hace falta el token ni el `reportId`. Ejecútalo como `root` desde el checkout de Desarrollo Seguro en el VPS:

```sh
node scripts/revoke-domain-report-badges.mjs grumphya.com
```

Revoca todos los sellos de `grumphya.com` y `www.grumphya.com` (o de `desarrolloseguro.org`) y responde con el número revocado. Después emite uno nuevo y sustituye el `data-token` del sitio; hasta entonces no se muestra ningún sello en ese dominio. Equivale a `POST /api/desarrollo-seguro/v1/badges/domain-revocation` con la credencial del emisor y `{"hostname":"grumphya.com"}`.

### Un solo sello

```http
POST /api/desarrollo-seguro/v1/badges/revocation
Authorization: Bearer <DS_BADGE_ISSUER_TOKEN>
Content-Type: application/json

{"token":"<token-del-sello>","hostname":"grumphya.com","reportId":"<uuid-del-informe-de-emisión>"}
```

El endpoint de verificación comprueba `Origin` o los metadatos same-origin del navegador como defensa para incrustación web. No pretende autenticar clientes HTTP que falsifiquen cabeceras fuera del navegador; el sello no es certificado de seguridad ni sustituye la consulta del informe completo.
