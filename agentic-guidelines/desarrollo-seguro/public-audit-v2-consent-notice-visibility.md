# Aviso de consentimiento visible al entrar (medición)

Estado: lectores desplegables (core, persistencia, API, web); productor detrás de `DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED`
(apagada en código; `true` por defecto en `compose.production.yaml` desde 2026-12-25, decisión del coordinador; la lee el ejecutor del navegador, por eso la declara el coordinador de runtime y no el worker). Origen: dictamen 37 §1 (el tope 50 de «cookies antes de
elegir» exige comprobar antes que no existía un mecanismo visible o elección previa válida y que es reproducible).

## Alcance de esta tarea

Solo **medir** y llevar el dato al informe. No cambia qué se acredita, qué resta ni qué topa: esa regla está preguntada al
abogado y no se toca. Sin el dato, el informe es idéntico al actual.

## Contrato `consentNotice` (versión 1, opcional, aditivo)

Campo de `PublicAuditPublishedReportV2`, forma exacta (sin textos, URL ni nombres de cookies):

| Campo | Valores |
|---|---|
| `version` | `1` |
| `visible` | `yes`, `no`, `undetermined` |
| `appearedAfterMs` | entero 0..3 600 000 desde el inicio de la navegación; `null` salvo con `yes` |
| `observedMs` | ventana observada, mismas unidades |
| `visibleWithoutScrolling` | booleano con `yes`; `null` en el resto |
| `options` | subconjunto ordenado de `accept`, `reject`, `configure`, `pay`; vacío salvo con `yes` |
| `trackingOrder` | `no_tracking_cookies`, `tracking_after_notice`, `tracking_before_notice`, `tracking_without_notice`, `undetermined` |
| `loadsAgree` | `false` solo con `undetermined` por discordancia entre las dos cargas |

Lector: `core/src/public-audit-published-consent-notice-v2.ts`; lo leen los parsers público, publicado y almacenado. Persistencia
y API lo transportan sin cambios.

## Medición (productor, bandera apagada)

En cada una de las dos cargas iniciales, sin interactuar, el ejecutor instala antes de navegar un observador (todos los
marcos, incluido shadow DOM abierto) que registra el primer instante en que un contenedor de consentimiento es visible
(catálogo de contenedores de CMP, diálogos con «cookie(s)») según la medición de visibilidad existente (caja en el viewport,
opacidad, visibilidad, no cubierto), y las opciones que ofrece (vocabulario del detector de controles). Registra también el
primer instante en que se vio cada cookie. El worker clasifica las cookies con el reconocedor de seguimiento y calcula el orden.

Un aviso casero sin esas marcas cuenta si reúne a la vez las tres señales del catálogo compartido
(`public-audit-v2-notice-signals.ts`, el mismo que usa la etapa de consentimiento): posición fija, pegada o superpuesta;
texto sobre cookies o privacidad sin campos que rellenar; y al menos un botón.

Reglas de consolidación de las dos cargas: `visible` solo vale `yes` o `no` si ambas coinciden; si discrepan, `undetermined` con
`loadsAgree: false`. Con `yes`, el instante es el mayor de los dos y las opciones, la intersección. Una carga con fallo de lectura
da `undetermined`.

**Ausencia solo con carga completa y verificada (2026-12-25).** Si en una carga no se ve el aviso y la salida del proxy no
está verificada (`egressUnverified`) o `pageLoad` no es `complete`, esa carga es «no se sabe», nunca «sin aviso»; basta una
de las dos. El resultado es `undetermined`: no se acredita lo previo a elegir por falta de aviso, no se aplica el tope 39
aunque haya imágenes y no se guarda imagen como prueba de ausencia. Un aviso visto sigue siendo `yes`. La decisión está en
un único punto, `readLoad`.

Lo mismo vale para las cookies: en una carga así, no haber visto ninguna de seguimiento no es `no_tracking_cookies` sino
`undetermined`; la que sí se vio se conserva con su orden. Si las cargas difieren y alguna no está completa, solo cuenta lo
observado (con dos órdenes vistos, el de la completa): el «no hay» de la completa nunca se impone. Dos cargas completas que
discrepan siguen `undetermined`. `L1` queda no evaluado, nunca «superado», cuando no hay señal de cookies no exentas
(`null`) y el orden no es `no_tracking_cookies`.

Lo mismo vale para la primera capa (control `L4`): con `rejection: "none"`, si alguna carga no está completa y verificada,
`readComplete` es `false` y `L4` queda no evaluado (`first_layer_not_read`), sin restar. Un rechazo visto sí cuenta.

**`rejection: "none"` exige todos los controles clasificados** (2026-12-25). Solo se afirma que no hay rechazo si cada control del aviso es uno que consta que no rechaza: aceptar, configurar, informar, cerrar, pagar, un enlace informativo de la lista cerrada (políticas, «más información», socios), el aspa o el idioma. Cualquier otro («Disagree», «No, gracias», «No consentir», «Desactivar todas», «Guardar selección», «aquí») deja la capa en `unclear`: `L4` no se evalúa y no resta. La misma condición exige `TR-B1` para darse por detectada. La lista de rechazos que se pulsan no cambia.

## Texto en la web (provisional, pendiente del abogado)

Frase llana en el bloque «Qué pasó antes y después de elegir»: «Al entrar se veía un aviso con las opciones …», «No vimos ningún
aviso en N segundos.», más una frase de orden de las cookies. Registrado en `textos-a-comprobar-por-el-abogado.md` (CN-1 a CN-8).

## Criterios de aceptación

1. Informe sin `consentNotice`: idéntico; la web no pinta nada.
2. Forma inválida o incoherente: error del parser (`invalid_public_audit_published_consent_notice_v2`).
3. Con la bandera apagada el productor no instala observador ni añade campo.
4. Contraste con la verdad de referencia (`mac-veracidad`) en los 7 dominios autorizados.

## Coherencia con los demás detectores (decisión del coordinador, 2026-12-25)

La sonda y el rechazo (reject-search, localizador V2, banco CMPLAB) comparten catálogo de contenedores de CMP, vocabulario de
controles y criterio de visibilidad. Para que no puedan contradecirse en un informe: sin aviso visible para la sonda, el
resultado es `undetermined` (nunca «no vimos ningún aviso») si (a) el detector de controles de la etapa localizó aceptar,
rechazar o configurar con contexto, (b) el paso de rechazo localizó un control, o (c) había un elemento fijo o superpuesto con
texto de cookies o privacidad y un control que no se supo clasificar (`unclassifiedOverlay`). Con aviso visible, las opciones
son la unión de la sonda y del detector. La sonda lee también shadow DOM cerrado (guarda la raíz que devuelve `attachShadow`).
Prueba: `public-audit-v2-notice-probe-bank.chromium.integration.spec.ts` recorre las variantes del banco de CMPLAB.
La forma publicada (`consentNotice` v1) no cambia.
