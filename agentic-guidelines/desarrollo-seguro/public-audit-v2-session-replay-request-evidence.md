# Comunicaciones con Microsoft Clarity antes de elegir (regla del dictamen 49)

Fuente: [`legal-dictamen-49-2026-12-25.md`](legal-dictamen-49-2026-12-25.md). Alcance: solo Clarity.

## Estado por tramos

| Tramo | Contenido | Estado |
| --- | --- | --- |
| 1 | Anotación `documentedEndpoint`, texto de reserva en el informe, texto de la política | implementado |
| 2 | Intento bloqueado conservado, decodificación del cuerpo y categorías | implementado |
| 3 | Control P5, versión nueva de metodología, hallazgo y literal acreditado | pendiente |
| 4 | Evidencia cifrada, purga y exclusión de copias | pendiente |

## Tramo 1 (implementado)

- La petición a `clarity.ms` (o subdominio) con ruta `/collect` se anota como `documentedEndpoint: "clarity_collect"`,
  sin guardar URL, ruta ni consulta. La clave es opcional: los informes anteriores siguen abriendo.
- La sección «antes de elegir» muestra el texto de reserva si hay antes de elegir una petición completada reconocida
  como Microsoft Clarity, con o sin cookies. Una petición fallida o bloqueada no cuenta.

## El envío se bloquea y el intento cuenta (decisión del usuario, 2026-12-25; confirmada por la central)

«El hecho de que lo bloqueemos no quita el intento de acción ilícita.» El auditor sigue siendo de solo lectura: el
POST se aborta. La fila se conserva como `outcome: "blocked"` con `documentedEndpoint` y, si el cuerpo se pudo leer,
`attemptedCategories` (`page_url`, `page_title`, `browser_device`, `page_content`, `user_session_ids`). Nunca se
publica ni se guarda en la medición ningún valor. Nunca se dice que los datos «se enviaron».

Literal acreditado **provisional** (pendiente de revisión del abogado):

> Antes de cualquier interacción con la web o con su aviso de consentimiento, la página intentó enviar a Microsoft Clarity la URL y el título de la página, datos del navegador y del dispositivo, contenido o estructura de la página e identificadores de usuario y sesión. El análisis bloqueó el envío. Este intento se produjo antes de que el usuario realizara una elección.

Matiz del dictamen 50: el -50 es una vez por hecho o control diferenciado (no por destinatario ni parámetro);
almacenamiento y transmisión pueden concurrir sin duplicar el mismo hecho; el informe destaca hallazgos y los hechos
observados van plegados sin contador.

Límites: un envío que Clarity haga con `sendBeacon` al cerrar la página, o después de la ventana de observación, no se
ve. No se ha verificado contra un sitio real.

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


## Notas para los tramos 3 y 4 (leídas en el código, 2026-12-25)

- **Dos cargas limpias.** Las filas de navegador antes de elegir salen de una sola observación; no basta mirar las
  ramas `reject` y `accept_withdraw` de la medición. La segunda carga existe en
  `public-audit-v2-notice-two-loads.ts`, pero hoy solo publica datos del aviso: hay que sacar de ella el intento de
  Clarity y sus categorías, igual que `trackingOrder`.
- **Nota.** La versión nueva necesita conservar la lectura de `public-audit-rubric-v4` (16 controles). Además del
  cálculo, la tocan el lector del informe (`public-audit-published-report-v2.ts`), el servicio de lectura de la API
  (`public-audit-v2-read.service.ts`) y la nota provisional HTTP, que comparan la versión literal.
- **Hallazgo.** Un hallazgo jurídico acreditado exige hoy consecuencia legal y fuente del catálogo; los preceptos del
  RGPD necesitan sus entradas de fuente verificadas y una consecuencia sin cuantías.
- **Evidencia.** El tramo 4 añade tabla y migración: sus pruebas de persistencia necesitan Docker.
