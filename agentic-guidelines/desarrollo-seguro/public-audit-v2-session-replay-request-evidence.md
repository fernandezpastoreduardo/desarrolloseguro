# Comunicaciones con Microsoft Clarity antes de elegir (regla del dictamen 49)

Fuente: [`legal-dictamen-49-2026-12-25.md`](legal-dictamen-49-2026-12-25.md). Alcance: solo Clarity.

## Estado por tramos

| Tramo | Contenido | Estado |
| --- | --- | --- |
| 1 | Anotación `documentedEndpoint`, texto de reserva en el informe, texto de la política | implementado |
| 2 | Captura y decodificación del cuerpo, categorías observadas y dos cargas | pendiente |
| 3 | Control P5, versión nueva de metodología, hallazgo y literal acreditado | pendiente |
| 4 | Evidencia cifrada, purga y exclusión de copias | pendiente |

## Tramo 1 (implementado)

- La petición a `clarity.ms` (o subdominio) con ruta `/collect` se anota como `documentedEndpoint: "clarity_collect"`,
  sin guardar URL, ruta ni consulta. La clave es opcional: los informes anteriores siguen abriendo.
- La sección «antes de elegir» muestra el texto de reserva si hay antes de elegir una petición completada reconocida
  como Microsoft Clarity, con o sin cookies. Una petición fallida o bloqueada no cuenta.

## Bloqueo pendiente de decisión: el auditor no deja salir el envío

La puerta de peticiones de la observación solo permite GET y HEAD (`privacy-browser-request-gate.ts`,
`public-audit-v2-browser-observation.md` 5a). El envío de Clarity es un POST: se aborta (`method_blocked`) y
`ThirdPartyRequestTracker.markBlocked` retira la fila. En consecuencia:

- En el análisis real no hay ninguna fila de `/collect`; `documentedEndpoint` solo se anota si el envío se completa,
  cosa que hoy no ocurre. El texto de reserva sí se muestra, por la carga completada del script (GET).
- «Se observó el envío a Microsoft Clarity» (literal acreditado) no sería cierto: los datos no llegan a Microsoft.

Opciones, sin elegir:

- A. Permitir el POST a `clarity.ms` (el auditor transmite a Microsoft como un visitante). El literal vale tal cual;
  cambia la garantía de solo lectura del auditor.
- B. Mantener el bloqueo, leer el cuerpo de la petición abortada y describir el intento de envío. Requiere que el
  dictamen apruebe otro literal y confirme que un intento acredita y resta.

Los tramos 2 (cableado), 3 y 4 esperan esta decisión; la decodificación del cuerpo es común a las dos.

## Decisiones de la central (2026-12-25)

1. De P1 a P4 solo se excluyen las filas o evidencias que P5 ya resta. El almacenamiento previo y la persistencia tras
   rechazar siguen acumulando.
2. Versión de metodología nueva. Sin Clarity, P5 es «no aplica»; con petición a Clarity y captura o descifrado
   fallidos, «no evaluado» y reserva. Los informes antiguos conservan su rúbrica.
3. Si falta una categoría: sin resta y texto de reserva.
4. Sin secreto nuevo: subclave HKDF, con contexto propio, de la clave de la evidencia visual; lectura solo de
   administración, nunca pública; purga a los 90 días y excluida de las copias. Si no fuera viable, se avisa antes de
   crear una clave.

## Formato del cuerpo (microsoft/clarity, comprobado el 2026-12-25)

- Claves del objeto: `e` (sobre), `a` (analítica) y `p` (reproducción)
  ([`data.d.ts`](https://github.com/microsoft/clarity/blob/master/packages/clarity-js/types/data.d.ts)).
- Sobre `e`, en orden ([`envelope.ts`](https://github.com/microsoft/clarity/blob/master/packages/clarity-js/src/data/envelope.ts)):
  versión, secuencia, inicio, duración, proyecto, **usuario**, **sesión**, número de página, envío, fin, plataforma y URL.
- Tipos de evento: `Metric` 0, `Dimension` 1, `Discover` 5 (estructura de la página).
- Dimensiones: `UserAgent` 0, `Url` 1, `PageTitle` 3, `Language` 9, `Platform` 22. Métricas: ancho y alto de pantalla
  14 y 15.

