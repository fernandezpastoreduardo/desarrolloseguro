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
