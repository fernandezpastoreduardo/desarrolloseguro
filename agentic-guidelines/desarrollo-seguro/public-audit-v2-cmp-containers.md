# Contenedores de CMP con fuente oficial (catálogo V2)

Estado: **especificación (implementación en `chore/wb-cmp-containers`)**. Fecha: 2026-12-22. Origen: ítem aplazado de `wanna-bes.md` «Etapa de consentimiento: fuentes oficiales de contenedores de CMP» y decisión Q13 de [`public-audit-v2-mvp-integration.md`](public-audit-v2-mvp-integration.md), sección 9.

## 1. Alcance

Ampliar el catálogo propio de firmas de CMP (`worker/src/public-audit-v2-cmp-signature-catalog.ts`) con **contenedores** de avisos (el elemento que envuelve el banner o el diálogo del CMP) cuyo identificador DOM esté documentado por el propio proveedor. Proveedores: OneTrust, Cookiebot e iubenda (y los del catálogo ya presentes).

No incluye: derivar `consentContainer` en la captura (sigue pendiente de la tarea 2, Q13), cambiar el criterio «información sobre cookies», publicar textos, tocar `/app/` V1 ni la auditoría privada.

## 2. Reglas

- R1. Solo entra un identificador cuya fuente sea una **página oficial del proveedor** (dominio del proveedor o su centro de ayuda oficial), verificada leyendo la página.
- R2. Cada contenedor declara: `domId`, `source` (URL https), `quote` (cita literal de la página que contiene el identificador, sin parafrasear) y `verifiedOn` (fecha ISO `AAAA-MM-DD`).
- R3. Una cita que solo proviene de un extracto de buscador, o de una página que responde 403 a la lectura, **no** es verificada. No se añade.
- R4. Un identificador de contenedor no implica por sí mismo que el CMP sea «con aviso»: sigue el mismo criterio de reconocimiento (`recognizedCmpIds`) que los controles del catálogo.
- R5. Ampliar el catálogo sube `CMP_SIGNATURE_CATALOG_VERSION`.
- R6. El catálogo no añade ni retira controles en esta tarea; los controles existentes se mantienen tal como están en la spec de observación de rechazo. (Excepción acotada de 2026-12-23, sección 5: tres controles observados de Cookiebot, sin rol asignado.)

## 3. Comportamiento

- `findCmpIdsByDomId(id)` devuelve el id del CMP si `id` coincide con un control **o** con un contenedor (sin distinguir mayúsculas).
- La lista de identificadores que usa la captura del snapshot incluye también los contenedores.
- Con el catálogo ampliado, un aviso que contenga un contenedor documentado produce `notice_present_recognized` en el detector (comportamiento ya existente para los controles).

## 4. Contenedores verificados (2026-12-22)

| Proveedor | Identificador | Fuente oficial | Cita literal verificada |
|---|---|---|---|
| OneTrust | `onetrust-banner-sdk` | [Configuring the Banner and Preference Center for Paywall Compatibility](https://docs.onetrust.com/en/consent--preferences/cookie-consent/interactive-advertising-bureau-iab/configuring-the-banner-and-preference-center-for-paywall-compatibility) | «#onetrust-banner-sdk» en el bloque «Banner Custom CSS» (paso 2, Styling) |
| OneTrust | `onetrust-consent-sdk` | Misma página | «#onetrust-consent-sdk» en el bloque «Banner Custom CSS» (paso 2) |
| iubenda | `iubenda-cs-banner` | [How to Configure Your Privacy Controls and Cookie Solution (Advanced Guide)](https://www.iubenda.com/en/help/1205-how-to-configure-your-cookie-solution-advanced-guide-2/), sección 5.1 «Banner settings» | «#iubenda-cs-banner + *» y «the HTML code of the banner is injected into the site as the first element of the BODY» |
| Cookiebot | `CybotCookiebotDialog` | [Overriding styles for the cookie banner with an external stylesheet](https://support.cookiebot.com/hc/en-us/articles/360003922714-Overriding-styles-for-the-cookie-banner-with-an-external-stylesheet) (`verifiedOn` 2026-12-23) | «#CybotCookiebotDialog input:checked+.CybotCookiebotDialogBodyLevelButtonSlider { background-color: #1032CF; }» (bloque CSS del artículo). La página también dice «Nearly every element on a Cookiebot banner has a unique ID or a CSS class.» |
| Cookiebot | `CybotCookiebotDialogBodyButtonsWrapper` | Observado en un despliegue real (`sourceType` `observed_real_deployment`, 2026-12-23) | «<div id="CybotCookiebotDialogBodyButtonsWrapper">» |
| Didomi | `didomi-popup` | Observado en un despliegue real (`sourceType` `observed_real_deployment`, 2026-12-25; aviso de una portada de prensa española con un agente de usuario sin la marca de navegador headless) | «<div id="didomi-popup" class="didomi-popup-backdrop didomi-notice-popup didomi-popup__backdrop">». Sus botones tienen nombre accesible «Etiqueta: descripción» («Aceptar todas: Aceptar nuestro procesamiento de datos y cerrar»); el detector clasifica por la etiqueta anterior a «: ». |

Controles observados de Cookiebot (campo `observedControls` del catálogo; decisión del desarrollador, 2026-12-23; mismo origen observado que el envoltorio, sin documentación oficial, sin rol asignado y fuera del vocabulario de rechazo). El campo `quote` guarda el texto literal del botón tal como se observó:

| Identificador | Texto literal (`quote`) | `sourceType` | `verifiedOn` |
|---|---|---|---|
| `CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll` | Permitir todas | `observed_real_deployment` | 2026-12-23 |
| `CybotCookiebotDialogBodyLevelButtonCustomize` | Personalizar | `observed_real_deployment` | 2026-12-23 |
| `CybotCookiebotDialogBodyLevelButtonLevelOptinAllowallSelection` | Permitir la selección | `observed_real_deployment` | 2026-12-23 |

Reconocen el CMP Cookiebot (`findCmpIdsByDomId`) y entran en la lista de captura del snapshot, pero no cambian el criterio de rechazo ni añaden nada al vocabulario de rechazo.

Nota de verificación: la lectura de la página de Cookiebot la hizo el desarrollador en su navegador (la URL responde 403 a la lectura automática del agente) y pegó el texto para el catálogo. No es una lectura del agente. Las citas se tomaron de ese texto pegado.

Excepción acotada a Cookiebot (decisión del desarrollador, 2026-12-23): el envoltorio de botones se acepta como contenedor observado en un despliegue real. No es documentación oficial. El HTML estaba traducido automáticamente por el navegador; el sitio original es probablemente inglés. La cita conserva solo el atributo id literal. Este contenedor no cambia el criterio de reconocimiento. El control `CybotCookiebotDialogBodyButtonDecline` queda verificado por esta misma vía de observación.

## 5. Pendiente y excluido

- **OneTrust `onetrust-pc-sdk`** (centro de preferencias) y el botón de rechazo ya cubierto: no añadidos en esta tarea; la página del centro de preferencias no describe el identificador más allá de bloques de CSS.

## 6. Criterios de aceptación

- AC1. Test de módulo: `findCmpIdsByDomId` reconoce `onetrust-banner-sdk`, `onetrust-consent-sdk`, `iubenda-cs-banner` y `CybotCookiebotDialog` (sin distinguir mayúsculas) y devuelve `onetrust` / `iubenda` / `cookiebot`.
- AC2. Test de módulo: no reconoce `CybotCookiebotDialogBody`, `iubenda-cs-container` ni `onetrust-pc-sdk` (no documentados en fuentes verificadas).
- AC3. Test de catálogo: cada contenedor tiene `source` https, `quote` no vacía que contiene su `domId` y `verifiedOn` con formato de fecha.
- AC4. El control `onetrust-reject-all-handler` y `CybotCookiebotDialogBodyButtonDecline` se siguen reconociendo.
- AC6. Test de catálogo y detector: los tres controles observados de Cookiebot se reconocen como `cookiebot` y se registran con texto literal, `observed_real_deployment` y `verifiedOn`; un banner con el botón «Permitir todas» produce `notice_present_recognized`.
- AC5. Regresión MVP: el criterio «información sobre cookies» y la regla de ausencia de aviso no cambian en los tests existentes del detector de aviso, dos cargas y captura del snapshot, salvo la versión del catálogo.
