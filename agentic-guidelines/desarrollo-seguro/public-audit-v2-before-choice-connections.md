# Conexiones anteriores a la elección (dictámenes 50 y 51, decisiones del usuario de 2026-12-25)

## Alcance

Toda petición que la portada hace o intenta antes de elegir en las cargas limpias de la etapa de consentimiento queda
clasificada. Incluye las bloqueadas por la puerta (POST, beacon) y las dirigidas al host propio. No cambia la lista
`thirdPartyRequests` ni sus consumidores: es un dato aparte, opcional y aditivo, y los informes guardados se leen igual.

## Captura (tramo 1)

El contenido (consulta, cuerpo, cabecera `Cookie`, host) se lee solo en memoria. Sale por fila: host, propio o de
tercero, método, tipo de recurso, resultado, clases de identificador, clases de dato, estado de lectura del contenido y
número de peticiones iguales. Nunca sale un valor, una ruta, una URL ni el nombre de un parámetro.

- Cuerpo: gzip, deflate o brotli; `multipart/form-data`; `urlencoded` (también una línea por evento); JSON y JSON por
  líneas. Límites: 1 MiB recibido y 5 MiB descomprimido. Lo que no se pueda leer queda `not_decoded`, nunca «sin datos».
- Identificador: solo el que señala al visitante (usuario, sesión, dispositivo, clic publicitario), por nombre de campo
  con valor de 8 caracteres o más, o porque el valor enviado es el de una cookie o clave guardada en el navegador
  (`stored_value`). El que solo identifica la web no cuenta. Una etiqueta del host con forma de identificador
  (`hostname`) solo cuenta si el host no se repite en la otra carga limpia.
- Máximo 200 filas por carga; si se supera, `truncated: true` y nada se concluye por ausencia.

## Clasificación (por contenido, no por tipo de servicio)

| Orden | Condición | Clase | Motivo |
| --- | --- | --- | --- |
| 1 | Identificador y finalidad demostrada (tercero) o medición acreditada (tercero o propio) | `finding_a` | |
| 2 | Tercero, con identificador y sin finalidad demostrada | `observed_fact` | `purpose_undetermined` |
| 3 | Host propio, con identificador y sin medición acreditada | `observed_fact` | `own_host_identifier` |
| 4 | Contenido presente que no se pudo leer | `observed_fact` | `content_not_decoded` |
| 5 | Datos añadidos leídos, sin identificador reconocido | `observed_fact` | `data_without_identifier` |
| 6 | Sin consulta, cuerpo ni cookie | `resource_without_added_data` | |

**Medición acreditada** (decisión del usuario y de la central, 2026-12-25): la petición es un envío de la API de
seguimiento de Matomo (`idsite`, `rec=1` e identificador de visitante; fuente oficial:
https://developer.matomo.org/api-reference/tracking-api) o lleva el
valor de una cookie que el catálogo documenta por nombre como de analítica o publicidad. Así la herramienta propia o
reenviada por el host propio cuenta igual que la de un tercero. Un identificador suelto, de sesión, carrito, acceso o
seguridad no la acredita; una medición sin identificador no es hallazgo. El envío de navegador de GA4 (`v=2`, `tid`,
`cid`) **no** está reconocido por protocolo: Google no publica esa forma (su Measurement Protocol de GA4 usa
`/mp/collect`); hoy cuenta solo por el valor de la cookie `_ga`.

La finalidad solo puede venir del catálogo con fuente oficial atribuible al dominio, nunca de la ruta, y solo se hereda
en dominios de medición o publicidad: `jwpsrv.com`, `jwpcdn.com`, `jwplayer.com`, `jwplatform.com`, `google.com` y
`googletagmanager.com` no la heredan salvo que lo enviado lleve un identificador de usuario, dispositivo o clic.
Microsoft Clarity tiene su propio control (P5) y no vuelve a contar aquí. Una petición bloqueada, fallida o sin
respuesta es un intento. El bloqueado usa el literal del dictamen 52.

Matomo sin identificador de ninguna clase es medición anónima: se muestra como hecho y no resta (pendiente la cifra en
Transparencia).

## Controles

Dentro de la «Metodología V4» (`public-audit-rubric-v5`, 20 controles):

- **P6** (Privacidad, -50 una vez): `finding_a` del mismo proveedor (o host) en las dos cargas limpias. Con una se muestra
  sin restar.
- **P7** (Privacidad, -50 una vez): cookie persistente de un proveedor de analítica o publicidad reconocida por nombre,
  guardada antes de elegir en las dos cargas; o reCAPTCHA cargado en las dos en una vista sin nada que proteger.
- **reCAPTCHA** (decisión del usuario): excepción por vista. Se buscan formularios y campos, dentro y fuera de `<form>`,
  en todos los marcos y ya inyectados al terminar la carga. Sin nada que proteger es incumplimiento, haya o no cookie
  persistente; con formulario presente se muestra como hecho; si algún marco no se puede leer, no resta. No se recorre
  la web ni se abren ventanas.
- **Almacenamiento:** además de las cookies, P7 lee las claves de `localStorage` de cada marco reconocidas por nombre,
  sin sacar valores. `sessionStorage` no es persistente y no cuenta.
- **Peticiones de reCAPTCHA:** las de sus rutas `/recaptcha/` no son nunca `finding_a` (P6); se valoran por la regla de
  reCAPTCHA (P7).
- **Sin doble resta:** si P1 ya puntúa al mismo proveedor, P6 y P7 fallan con 0; si P7 descansa en el mismo proveedor que
  P6, resta solo P6.

## Sin evidencia guardada no se resta

P5, P6 y P7 solo restan si el registro cifrado se guarda con el informe (lo publicado lleva `evidence: "stored"`). Sin
clave o si falla el cifrado, el control queda `not_evaluated` con la observación `evidence_not_stored`, que permite
comprobarlo tras el despliegue, y el informe lo redacta como hecho sin resta. Si falla el guardado en la base, la
transacción entera falla y no hay informe. El registro de P6 y P7 usa las tablas de la migración 111 con la columna
`control` (migración 112): mismo acceso, registro de consultas, detalle 90 días y resumen mientras exista el informe.
Guarda categorías por carga, ni valores ni cuerpos.

## Correcciones de la revisión previa a V4 (2026-12-25; regla: ante la duda no se resta)

- **Identificador del sitio no es del visitante.** Un valor que se repite en las dos cargas limpias (contextos nuevos) no
  identifica al visitante: se descarta, sea cual sea su nombre (`client_id` de Google Sign-In, `cid` de Maps). En
  `accounts.google.com` y Maps no se cuentan `client_id`/`cid` ni se hereda finalidad.
- **`stored_value`** exige además forma de identificador (UUID, hexadecimal o cifras largas, identificador con letras y
  cifras). `accepted`, una resolución, un idioma o una URL no cuentan.
- **Cabecera `Cookie` en el host propio:** la envía el navegador solo; no es un envío nuevo y no se lee. En terceros sí.
- **Sin doble resta en Privacidad:** el envío que lleva el valor de una cookie de medición queda ligado a su proveedor:
  P6 no resta si P1 ya puntúa a ese proveedor y P7 no resta por la misma cookie. P5 no resta si P1 ya puntúa a Clarity.
  L1 y L3 son de Cumplimiento legal: se mantienen (dimensiones distintas).
- **reCAPTCHA (decisión del usuario, 2026-12-26):** solo se mira si hay formulario en la vista actual. Los botones o enlaces
  de contacto, búsqueda o acceso no impiden restar (el formulario que abran es el que debe cargar reCAPTCHA). Con un campo
  visible no resta; con un formulario o campo oculto o transparente, o un marco ilegible, no resta ni se afirma que no
  hubiera formulario. Sigue exigiendo las dos cargas, la evidencia guardada y el identificador (dictamen 53, punto 5).
- **Texto del envío completado:** solo menciona datos de navegación o del dispositivo si se observaron.
- **Evidencia P6/P7:** nombres de campo, cookie o clave (nunca valores), momento desde la navegación y hora. Van solo al
  registro cifrado; lo publicado no los lleva. Las huellas para comparar las dos cargas viven solo en memoria.
- **Muestra de Clarity:** correos y tokens del título y de la ruta se recortan antes de guardar.
- **reCAPTCHA (dictamen 53, punto 5; sustituye «con o sin cookie»):** resta si en las dos cargas no hay nada que proteger y
  además guarda (cookie `_GRECAPTCHA` persistente o clave `_grecaptcha`) o envía un identificador.
- **Medición anónima (dictamen 53, punto 9):** su literal solo con las cuatro condiciones: propia, sin identificadores,
  sin cookies de Matomo y sin envío a terceros.
- **Valores dentro de JSON guardado:** cuentan sueltos (p. ej. el `userId` de `___nrbi` en `sessionStorage` enviado).

## Correcciones de la segunda revisión (2026-12-26)

Ante la duda no se resta ni se afirma una ausencia.

- **reCAPTCHA, texto.** Si en alguna carga hay un identificador (cookie persistente, almacenado o enviado), no se publica «No se observó que guardara ni enviara un identificador»; se dice que se observó y que no se pudo confirmar en las dos cargas que no hubiera nada que proteger.
- **Sin cookies y no persistente** (decisión del usuario, 2026-12-26: la resta se mantiene y el informe lo explica). La fila lleva `cookieless` si no había cookies del proveedor ni cabecera `Cookie`, y `notPersisted` si el identificador de visitante enviado no estaba en las cookies ni en el almacenamiento leídos. Ausentes, no se afirma nada (proveedor no identificado, almacenamiento ilegible, informes anteriores). La web lo dice solo si consta en las dos cargas (texto provisional P6-1). No cambia ninguna nota.
- **Identificador que no cambia.** Si ningún valor de una petición varía entre las dos cargas limpias, la fila lleva `unvarying` y no es hallazgo: es un hecho observado y P6 queda «no evaluado», no «no aplica». Los identificadores de aplicación (Google Sign-In, Maps) siguen sin contar.
- **reCAPTCHA, ausencia de formulario.** «Nada que proteger» exige que ningún marco legible tenga formularios ni campos
  (visibles u ocultos, salvo `type=hidden` y el de reCAPTCHA) y que no haya marcos ilegibles.
- **Dos cookies en una petición propia.** La fila anota todos los proveedores cuyo valor viaja (`measurementProvider` y `otherMeasurementProviders`): ninguno vuelve a restar como guardado. P6 solo deja de restar si P1 ya puntúa a todos.
- **Proveedor del catálogo sin finalidad no necesaria.** No se le llama «no identificado por nuestro catálogo».
- **Muestra de Clarity.** No se guarda el título. De la ruta solo se conservan segmentos de una lista cerrada de palabras genéricas; el resto es `recortado`.

## Carga sin comprobar por el proxy de egreso

Con conexiones que el proxy rechazó, o sin sus estadísticas, la carga lleva `unverified: true` y se publica aunque no se viera nada. Lo observado sigue valiendo, también para restar. No se afirma ninguna ausencia:

- P5, P6 y P7 no quedan «no aplica»: quedan «no evaluado».
- reCAPTCHA sin formularios ni campos a la vista pasa a `unknown`: no resta por «nada que proteger».
- Las filas no llevan `cookieless` ni `notPersisted`.

La misma marca cubre otros dos casos, sin tocar las filas vistas:

- **Carga fallida o etapa sin las dos cargas (`observation_failed`).** Se publica una carga vacía y marcada en su posición.
- **Lista truncada (más de 200 filas).** La carga lleva `truncated` y `unverified`.

