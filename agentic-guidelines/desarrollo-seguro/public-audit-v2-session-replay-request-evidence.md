# Comunicaciones con Microsoft Clarity antes de elegir (regla del dictamen 49)

Fuente: [`legal-dictamen-49-2026-12-25.md`](legal-dictamen-49-2026-12-25.md). Alcance: solo Clarity.

## Estado por tramos

| Tramo | Contenido | Estado |
| --- | --- | --- |
| 1 | Anotación `documentedEndpoint`, texto de reserva en el informe, texto de la política | implementado |
| 2 | Intento bloqueado conservado, decodificación del cuerpo y categorías | implementado |
| 3 | Control P5, versión nueva de metodología, bloque del informe y literal acreditado | implementado |
| 4 | Evidencia cifrada, purga y exclusión de copias | implementado |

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

Literal del dictamen 52 (vigente; sustituye al provisional del intento y al C1; `{datos}` son las categorías leídas):

> Antes de cualquier interacción, la página generó una petición dirigida a Microsoft Clarity que contenía {datos}. El análisis bloqueó la comunicación antes de su entrega. Este resultado acredita un intento de transmisión, pero no confirma la recepción efectiva por el tercero en esta observación.

Nunca «se observó una comunicación» si solo hubo intento.

Matiz del dictamen 50: el -50 es una vez por hecho o control diferenciado (no por destinatario ni parámetro);
almacenamiento y transmisión pueden concurrir sin duplicar el mismo hecho; el informe destaca hallazgos y los hechos
observados van plegados sin contador.

Límites: un envío que Clarity haga con `sendBeacon` al cerrar la página, o después de la ventana de observación, no se
ve. No se ha verificado contra un sitio real.

Laboratorio (`public-audit-v2-clarity-capture.chromium.integration.spec.ts`, Chromium en contenedor sin red, 2026-12-25):
el cuerpo del envío abortado llega legible por `fetch` (bytes, `Blob`, `keepalive`), `XMLHttpRequest` (bytes, `Blob`,
texto) y `sendBeacon` (bytes, `Blob`, texto). Ninguna petición sale hacia el proxy.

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


## Tramo 3: control P5 y «Metodología V4»

### Versión

Los informes nuevos usan `rubricVersion` `public-audit-rubric-v5`, nombre «Metodología V4» y `policyVersion`
`public-audit-score-v4`. Son la nota única de [`public-audit-v2-single-score.md`](public-audit-v2-single-score.md) con un
control más: **P5** (Privacidad), después de P4; 18 controles (con L4). Pesos, dimensiones, cobertura, redondeo y topes
no cambian. Un informe `public-audit-rubric-v4` («Metodología V3»: 17 controles con L4, o 16 anteriores a L4 con
`public-audit-score-v3`) se lee y se valida como antes: no se recalcula, no admite P5 ni `clarityBeforeChoice`. Como
`public-audit-score-v4` lo comparten la V5 y la V4 con L4, la rúbrica es la que las distingue.

### Datos publicados

Campo opcional `clarityBeforeChoice`, solo en informes v5: `{ version: 1, loads: [...] }` con una entrada por cada carga
limpia de la etapa de consentimiento que se pudo observar (una o dos): `{ requestObserved, categories }`.
`categories` es `null` si no hubo ningún envío abortado; si no, los nombres de categoría leídos (sin valores; `[]` si no se
identificó ninguno). Se omite si
ninguna carga vio una petición a Clarity.

### Estado de P5

«Petición a Clarity» = fila antes de elegir de un tercero reconocido como Microsoft Clarity completada, o con
`documentedEndpoint` (intento bloqueado), o una carga con `requestObserved`.

| Caso | P5 | Resta | Texto |
| --- | --- | --- | --- |
| Sin petición a Clarity | no aplica | 0 | ninguno |
| Dos cargas limpias, cada una con las cinco categorías | fallado | 50 | literal del intento y preceptos |
| Envío abortado sin llegar a lo anterior (una carga, discordantes, faltan categorías o cuerpo ilegible) | no evaluado | 0 | literal del intento con lo leído, sin preceptos |
| Solo peticiones completadas a Clarity | no evaluado | 0 | literal de reserva |
| Observación esencial fallida | no evaluado | 0 | como el resto de controles |

Con cuerpo ilegible, `{datos}` es «datos que el análisis no pudo determinar» (redacción propia, por revisar).

El lector reproduce el estado y la resta de P5 desde `evidence` y `clarityBeforeChoice`; cualquier diferencia rechaza el
informe. La resta es única por hecho, solo en Privacidad, sin tope global. No hay fila de evidencia compartida con P1–P4:
P5 resta por envíos `POST` bloqueados antes de elegir, y las reglas de P1 a P4 solo consumen peticiones completadas o
posteriores al rechazo. Por tanto se acumulan sin contar dos veces y no hace falta excluir filas. El almacenamiento
previo (L1) y la persistencia tras rechazar (L2) siguen acumulando.

### Presentación

Bloque «Tratamiento previo a la elección» (no es un hallazgo de sanción ni lleva cuantías). Con P5 fallado muestra el
literal del intento y:

> Preceptos potencialmente aplicables: art. 22.2 LSSI; arts. 5.1.a, b y c y 6 RGPD; arts. 12 y 13 RGPD si la
> información previa es insuficiente. Autoridad competente: AEPD.

Con P5 no evaluado, el texto de la tabla anterior. Los informes anteriores conservan el aviso de reserva en la sección de
estado del navegador, como en el tramo 1.

No se crea una entrada en el catálogo de fuentes ni una consecuencia legal: el dictamen admite presentarlo como
«tratamiento previo a la elección».

### Pendiente del abogado

- «datos que el análisis no pudo determinar» (cuerpo ilegible).
- El nombre «Metodología V4».

## Tramo 4: evidencia cifrada (dictamen 49, §4)

### Qué se registra

Solo si la etapa de consentimiento pide la evidencia (el worker tiene la clave) y solo por cada `POST` a
`clarity.ms/collect` abortado **antes de elegir** en una carga limpia, con un máximo de 3 por carga:

| Dato del dictamen | Campo |
| --- | --- |
| URL y método | origen y ruta del destino, sin consulta ni fragmento; `POST` |
| Fecha y hora | `requestedAt` |
| Momento respecto al aviso | ms desde el inicio de la navegación, instante en que la sonda vio el aviso y relación: `before_notice_visible`, `after_notice_visible` o `notice_not_measured` |
| Nombres de campos | claves del cuerpo, posiciones del sobre y dimensiones presentes (vocabulario cerrado) |
| Identificadores | usuario y sesión: primeros 16 caracteres hexadecimales de su SHA-256 |
| Hash del cuerpo | SHA-256 y tamaño de los bytes observados |
| Muestra delimitada | URL de la página sin consulta, título (120), agente de usuario (200) y hasta 20 tipos de evento |
| Versiones | navegador, Clarity, análisis (`public-audit-clarity-evidence-v1`) |
| Prueba de no interacción | recuento de eventos de entrada de confianza (puntero, teclado, rueda, toque) en los marcos de la página al cerrar la lectura previa a elegir; `null` si no se pudo leer |

Nunca el cuerpo completo, ni el contenido de la página, ni valores de identificadores.

### Cifrado y almacenamiento

- AES-256-GCM con una subclave HKDF-SHA-256 (contexto `ds/public-audit/clarity-evidence/v1`) de la clave de la evidencia
  visual. Sin secreto nuevo. Sin clave no se pide la evidencia: el análisis y P5 no cambian.
- El texto cifrado se ata (AAD) a la referencia, la ejecución, la carga, el orden, el hash del cuerpo y el resultado.
- Migración 111 (106 a 110 las usa otra rama; el migrador aplica por nombre registrado y admite el hueco): `ds_public_audit_clarity_evidence` (referencia, ejecución, informe, carga, orden, fecha, hash,
  resultado de P5) y `ds_public_audit_clarity_evidence_detail` (IV, etiqueta y texto cifrado). Se guardan en la misma
  transacción que el informe, que debe llevar `clarityBeforeChoice`.
- Lectura solo de administración, sin ruta HTTP: `public-audit-clarity-evidence-access` (`list`, `read`, `delete`, con
  `--actor` y `--reason`); cada acceso queda en una tabla inmutable antes de entregar nada.

### Plazos y copias

- El detalle cifrado se borra a los 90 días. Referencia, fecha, hash y resultado se conservan durante el plazo del
  informe (dictamen 52; sustituye a los 12 meses del dictamen 49): se borran cuando el informe ya no existe y no queda
  detalle. Una conservación activa de esa referencia impide ambos borrados.
- `delete` (oposición) borra el detalle y el resumen.
- Las copias excluyen los datos de la tabla de detalle. El resumen (sin valores) sí se copia.

Base jurídica (política, dictamen 52): interés legítimo (art. 6.1.f RGPD). Falta documentar la ponderación para estos
registros.

## Notas para los tramos 3 y 4 (leídas en el código, 2026-12-25)

- **Dos cargas limpias.** Las filas de navegador antes de elegir salen de una sola observación; no basta mirar las
  ramas `reject` y `accept_withdraw` de la medición. La segunda carga existe en
  `public-audit-v2-notice-two-loads.ts`, pero hoy solo publica datos del aviso: hay que sacar de ella el intento de
  Clarity y sus categorías, igual que `trackingOrder`.
- **Nota.** La versión nueva necesita conservar la lectura de `public-audit-rubric-v4` (16 o 17 controles). Además del
  cálculo, la tocan el lector del informe (`public-audit-published-report-v2.ts`), el servicio de lectura de la API
  (`public-audit-v2-read.service.ts`) y la nota provisional HTTP, que comparan la versión literal.
- **Hallazgo.** Un hallazgo jurídico acreditado exige hoy consecuencia legal y fuente del catálogo; los preceptos del
  RGPD necesitan sus entradas de fuente verificadas y una consecuencia sin cuantías.
- **Evidencia.** El tramo 4 añade tabla y migración: sus pruebas de persistencia necesitan Docker.
