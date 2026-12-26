# Observación de navegador antes de elegir (V2)

Módulo del worker que abre la portada de un sitio en un navegador nuevo y registra qué queda almacenado y qué peticiones de terceros se producen **antes de que el visitante haga ninguna elección** sobre cookies.

## Qué observa

- Cookies: nombre, dominio, atributos `Secure`, `HttpOnly` y `SameSite`, y si son de sesión.
- Almacenamiento: nombres de claves de `localStorage`, `sessionStorage` y bases de `IndexedDB`, con el hostname del origen.
- Peticiones a otros hostnames: hostname, tipo de recurso, código de respuesta, resultado (completada, fallida o pendiente) y si la URL incluye un parámetro típico de identificador (`uid`, `gclid`, `fbclid`, etc.).
- Si la carga de la portada terminó (`pageLoad`) y cuántas peticiones seguían abiertas al cerrar (`pendingRequestCount`). Ver [Carga completa de la portada](#carga-completa-de-la-portada).

## Qué no hace

- Antes de elegir, no pulsa, rellena ni interactúa con ningún elemento de la página. La única pulsación es el clic en el control de rechazo de la observación posterior al rechazo (ver «Nota del paso 2a»).
- No sigue enlaces.
- No guarda valores de cookies ni de almacenamiento, ni URLs completas, ni valores de parámetros, ni cuerpos de respuesta.
- No sale a internet directamente: el navegador solo puede salir por un proxy de egreso obligatorio (`http://`). Si la dirección del proxy no es válida, la observación no arranca.
- No envía ni observa peticiones que no sean de lectura (GET y HEAD) a http(s) en los puertos 80 y 443. Esas peticiones se bloquean y se cuentan como descartadas; no aparecen como terceros.
- Cada observación usa un perfil nuevo, sin datos de visitas anteriores, y lo cierra al terminar o al abortar.

## Si faltan las estadísticas del proxy

El proxy de egreso informa al terminar de si tuvo que cortar la carga por superar el límite de descarga. Si ese dato no llega, el informe no se descarta: conserva lo que el navegador vio (cookies, peticiones y sus hallazgos) y marca la carga como incompleta, así que no afirma que algo no exista, no decide la etapa de consentimiento y no publica opciones de interés legítimo. El rendimiento y la accesibilidad quedan sin medir. El coordinador registra en su salida de errores en qué paso se perdió el dato (`privacy_proxy_stats_unavailable`).

## Carga completa de la portada

Una observación `observed` indica si la portada terminó de cargarse con el campo `pageLoad`:

- **`complete`**: el evento `load` del documento principal se disparó y después hubo una ventana de **1 000 ms seguidos sin peticiones abiertas** en ningún frame de la portada. Además, el código HTTP final del documento principal es menor que 400.
- **`incomplete`**: no se cumple alguna de esas condiciones. Ver los casos concretos en la tabla de abajo.

Cómo se calcula:

- Una petición está abierta desde que se inicia hasta que termina o falla.
- La ventana de reposo empieza en `load` si no hay peticiones abiertas en ese momento, o al cerrarse la última petición abierta. Cada petición nueva que se abre durante la ventana la reinicia.
- El reposo tiene un plazo de **30 s desde `load`**. Si la ventana no se completa en ese plazo, la carga es `incomplete`.
- El **presupuesto total de la observación** (120 s desde su inicio) manda siempre sobre la navegación y el reposo; la lectura final de cookies y almacenamiento queda fuera del tope. Si se agota durante el reposo, la observación cierra como `incomplete` con los datos reunidos hasta ese momento.
- No se mira el estado del DOM (`document.readyState`) ni lo que se ve en la página. Solo cuentan los eventos de red y de carga.

Campos del resultado:

| Campo | Valor en `observed` | Valor en `failed` |
| --- | --- | --- |
| `pageLoad` | `complete` o `incomplete` | `null` |
| `pendingRequestCount` | Número de peticiones abiertas al cerrar la observación. Vale `0` cuando `pageLoad` es `complete`. Es solo un recuento: no incluye URLs, hosts ni nombres de recurso. | `null` |

### Qué pasa en cada caso

| Situación | Resultado |
| --- | --- |
| `load` y reposo completados, código HTTP menor que 400 | `observed`, `pageLoad: complete`, `pendingRequestCount: 0` |
| `load` disparado, pero una petición sigue abierta más allá de los 30 s del reposo | `observed`, `pageLoad: incomplete`, `pendingRequestCount` mayor que 0 |
| El documento principal responde con 4xx o 5xx | `observed`, `pageLoad: incomplete`, aunque la red se calme. Cuenta como carga incompleta. |
| Respuesta HTTP recibida, pero `load` no llega dentro del presupuesto total | `observed`, `pageLoad: incomplete`, con las peticiones abiertas en ese momento. No es un fallo. |
| Sin respuesta HTTP y el presupuesto se agota antes de la respuesta (por ejemplo, un servidor que no envía cabeceras) | `failed`, código `navigation_timeout` |
| Sin respuesta HTTP por un error inmediato de red (conexión rechazada, nombre no resuelto, proxy inalcanzable) | `failed`, código `navigation_failed` |
| La navegación termina sin objeto de respuesta | `failed`, código `navigation_no_response` |

En los tres casos de `failed` sin respuesta HTTP, `pageLoad` y `pendingRequestCount` valen `null`.

### Qué ve el informe público

Nada cambia en esta fase. Una observación con `pageLoad: incomplete` produce el mismo informe que hoy:

- Cookies, almacenamiento y terceros se publican tal como se observaron hasta el cierre. No se descartan ni se rellenan. Las peticiones que siguen abiertas aparecen en las peticiones de terceros con resultado `pending`.
- Los fallos sin respuesta HTTP se traducen a las causas públicas: `navigation_timeout` y `navigation_no_response` dan `capture_timeout`; `navigation_failed` y `browser_launch_failed` dan `capture_protocol_failed`. Un timeout durante el arranque del navegador antes publicaba `capture_timeout` y ahora publica `capture_protocol_failed`.
- El informe no muestra si la carga fue completa ni el número de peticiones abiertas. Mostrar esa señal en el informe público queda aplazado.

### Qué queda solo en el diagnóstico interno

La etapa `observe` registra en el diagnóstico interno:

- `pageLoad` y `pendingRequestCount`, sin URLs.
- En un fallo sin respuesta HTTP, la causa interna de navegación (lista cerrada abajo).

Causas internas de navegación sin respuesta:

- `setup_timeout`: plazo agotado durante el arranque del navegador (fallo `browser_launch_failed`).
- `navigation_no_response`: la navegación terminó sin objeto de respuesta.
- `navigation_timeout_without_headers`: plazo de navegación agotado sin cabeceras.
- `navigation_deadline_exceeded`: el presupuesto total cortó la navegación.
- `navigation_dns_failed`, `navigation_proxy_failed`, `navigation_connection_failed`: errores de red reconocidos por el mensaje de Playwright. El mensaje no se guarda.
- `navigation_other_error`: cualquier otro error de navegación.

Estos códigos nunca aparecen en el informe público ni contienen URLs, hosts, cookies, almacenamiento ni texto crudo del error del navegador.

### Limitaciones de la señal de carga

- **Peticiones que no terminan.** Long-polling, WebSockets, `EventSource` y balizas de analítica pueden mantener peticiones abiertas. Esas portadas no llegan a reposo, agotan el plazo de 30 s y quedan como `incomplete`. Es el comportamiento esperado, pero puede ser frecuente en portadas reales.
- **Peticiones lanzadas tarde.** Solo se miden las peticiones que ocurren dentro de la ventana de reposo. Una petición que JavaScript lanza después no se detecta. Por tanto `complete` no garantiza que la portada no vaya a cargar nada más.
- **Trabajo sin red.** Renderizado, temporizadores y animaciones no producen eventos de red. Una página que tarda en pintar sin pedir nada puede aparecer como completa.
- **Redirecciones.** Cada salto es una petición nueva y reinicia la ventana. La ventana se mide sobre el host final.
- **Sin muestreo de DOM.** Ninguna señal lee el contenido de la página.

## Límites

Si una lista supera 400 elementos, la observación termina como fallida con el código `request_budget_exceeded`. No se entrega una lista recortada. Lo mismo ocurre con más de 1000 peticiones o más de 64 MiB recibidos. El tiempo total máximo es de 120 segundos. Si se agota antes de recibir respuesta HTTP, el resultado es `navigation_timeout`; si se agota con respuesta HTTP, la observación cierra como `observed` con `pageLoad: incomplete`. Estos límites coinciden con los de la V1.

## Resultado

La observación devuelve `observed` con sus listas, `pageLoad` y `pendingRequestCount`, o `failed` con un código:

| Código | Significado |
| --- | --- |
| `invalid_target` | La dirección no es http(s) o su host no se puede normalizar. No se abre ningún navegador. |
| `invalid_proxy` | El proxy de egreso no es una dirección `http://` válida. No se abre ningún navegador. |
| `browser_launch_failed` | No se pudo lanzar el navegador o crear el contexto o la página. Incluye el caso en que el arranque agota el presupuesto total de la observación. |
| `navigation_timeout` | El servidor no envió respuesta HTTP dentro del plazo, o el presupuesto total de 120 segundos se agotó antes de esa respuesta. |
| `navigation_failed` | Error de red inmediato al cargar la portada, como una conexión rechazada, un nombre no resuelto o un proxy inalcanzable. |
| `navigation_no_response` | El navegador terminó la carga sin ninguna respuesta de la portada. |
| `observation_read_failed` | Falló la lectura de cookies o del estado tras la carga. |
| `request_budget_exceeded` | Se superó algún límite de 400 elementos, 1000 peticiones o 64 MiB recibidos. |
| `observation_aborted` | La señal de cancelación llegó en cualquier etapa. |

Nunca lanza excepciones hacia quien la llama.

## Diagnóstico interno cuando el navegador no llega al informe

El informe público no cambia: si la observación no llega a él, la etapa de captura publica su causa cerrada de siempre (`capture_timeout`, `capture_protocol_failed`, `capture_budget_exceeded` o `capture_observation_incomplete`).

Además, el procesador conserva un diagnóstico interno con una lista cerrada de códigos: los de fallo de navegador de la tabla anterior, la causa interna de navegación de la sección de carga completa, los de transporte con el coordinador (`coordinator_unreachable`, `coordinator_socket_untrusted`, `coordinator_request_aborted`, `coordinator_response_too_large`), los de contrato (`coordinator_response_invalid`, `contract_violation`, con el código concreto del contrato) y `observation_unexpected_error` para lo que no estaba previsto. El bucle del worker lo emite por su canal interno de diagnóstico y no lo guarda en el informe ni en la base de datos. Desde la etapa de consentimiento, el mismo canal recibe los códigos de carga y de decisión (`consent_storage_read_incomplete`, `consent_policy_failed`, `consent_observation_truncated`, `consent_stage_*`), y los fallos de Chromium (`chromium_target_closed`, `chromium_timeout`, `chromium_network_error`) en lugar de `runtime_failed`. Su detalle operativo está en [`ci-cd.md`](ci-cd.md). Nunca contiene URLs, valores ni texto libre. En producción aparece en el registro del worker como línea `public_audit_v2_diagnostic`, en la operación descrita en [`ci-cd.md`](ci-cd.md).

Cuando el coordinador responde algo que no es JSON válido, el diagnóstico añade `responseShape` solo con `coordinator_response_invalid`: bytes UTF-8 de la respuesta final, número de líneas, número de líneas no JSON, posición y código (`charCode`) del primer carácter que el parser rechaza, y si estaba vacía (`empty`). Una respuesta con solo líneas de progreso, sin respuesta final, produce `coordinator_response_progress_only`. Los números son los únicos datos de la respuesta que salen; nunca su contenido. Los eventos de limpieza Docker que agotan sus reintentos indican la operación cerrada (`operation`: `container_rm`, `network_rm`, `volume_rm` o `docker_command`) y su `timeoutMs` configurado, sin comando ni argumentos.

Cada petición V2 lleva un `jobId` opcional (el identificador del trabajo del worker, un UUID). Sin él, la petición se procesa igual, por compatibilidad con peticiones anteriores; con un valor mal formado se rechaza con `job_id_invalid` sin ejecutar Docker. El coordinador escribe además, en su registro de error (stderr), una línea `public_audit_v2_coordinator_request` por petición: `requestId`, `jobId` si existe, `exitCode` del navegador, duración de la red, del navegador y de la limpieza en milisegundos, bytes de salida y de error, el límite de salida, el código de cómo terminó la salida (`ok`, `run_failure`, `runtime_error` o el código de contrato) y `outcome`. No contiene URL ni contenido.

## Limitaciones

- Frames que no exponen su almacenamiento se descartan y cuentan en `discardedEntries`.
- Los duplicados de cookies (nombre y dominio) y de almacenamiento (tipo, clave y origen) se conservan una vez, la primera. Las repeticiones cuentan en `discardedEntries`.
- Si la portada redirige a otro host, las peticiones a ese host final no cuentan como de terceros. Sus cookies no se atribuyen como primera parte. Esto solo produce falsos negativos, nunca acusaciones.
- Las ventanas emergentes abiertas por la portada se cierran. El contexto no admite descargas y bloquea service workers.
- El tiempo de lanzamiento del navegador cuenta dentro del mismo tiempo total. Si se cancela durante el lanzamiento, el navegador que se devuelva se cierra.
- Las peticiones bloqueadas no se describen como hechos. Por eso una portada que depende de balizas POST puede mostrar menos terceros de los que intenta cargar.
- La señal de carga completa tiene las limitaciones de la sección anterior.

## Estado

Módulo aislado con pruebas unitarias y pruebas con Chromium real. Las pruebas reales usan una regla sintética de finalidad no exenta (solo para pruebas; la tabla de producción está vacía) y cubren también Google Analytics por `http://`, que Chromium convierte en `https://` por HSTS; el laboratorio sirve esa petición desde un servidor HTTPS de prueba con certificado efímero, que solo acepta el navegador de prueba. El procesador con navegador está implementado y registrado en el worker detrás de un flag de configuración. Desde el 2026-12-17 ese flag está activado en producción (`DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true` por defecto en Compose), así que su salida aparece en los informes V2 de producción.

Para el contrato técnico y las reglas de implementación, véase `agentic-guidelines/desarrollo-seguro/public-audit-v2-browser-observation.md` y `agentic-guidelines/desarrollo-seguro/public-audit-v2-browser-load-complete.md`.

Nota del paso 2a (rechazo del consentimiento): con `DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED=true` el worker pide al navegador la observación posterior al rechazo (`afterReject`). La bandera está activada en producción desde 2026-12-18 (en código sigue `false` por defecto). Con ella activa, el bloque posterior al rechazo se valida, se anota y publica como fase «tras rechazar» solo si el localizador determinista encuentra un control de rechazo claro; si no, el informe no publica esa fase (`control_not_found`). Con `false` el informe vuelve a ser el anterior. Véase `agentic-guidelines/desarrollo-seguro/public-audit-v2-consent-reject-observation.md`.

Cómo encuentra el control de rechazo (sin IA, sin coincidencias parciales):

- Por **nombre**: un botón o enlace cuyo texto coincide exactamente con una de las frases de rechazo previstas en seis idiomas (español, inglés, francés, alemán, italiano y portugués), ignorando mayúsculas, acentos y puntuación final. Por ejemplo «Rechazar todo», «Refuser tout» o «Alle ablehnen».
- Por **identificador de la herramienta de consentimiento**: si el texto no coincide, se mira el identificador técnico del botón de los dos gestores de consentimiento conocidos (OneTrust y Cookiebot). Solo se usa para encontrar el botón; nunca aparece en el informe.
- Los contenedores de aviso de OneTrust (`onetrust-banner-sdk`, `onetrust-consent-sdk`) e iubenda (`iubenda-cs-banner`) también identifican el CMP cuando aparecen en la página, para reconocer el aviso. No se usan para buscar el botón de rechazo. El contenedor de Cookiebot (`CybotCookiebotDialog`) también identifica el CMP; su cita proviene de la documentación oficial de estilos de Cookiebot, leída por el desarrollador (2026-12-23). El envoltorio de botones (`CybotCookiebotDialogBodyButtonsWrapper`) se incorporó por observación de un despliegue real, no por documentación oficial. Los botones de Cookiebot «Permitir todas», «Personalizar» y «Permitir la selección» también se observaron en ese despliegue real y se reconocen como identificadores del CMP Cookiebot; no se usan para buscar el botón de rechazo ni se tratan como rechazo.
- Si el control encontrado no es único (por ejemplo, dos botones de rechazo distintos), el informe no publica la fase «tras rechazar».
- Si la página tiene un botón de rechazo sin texto reconocible y sin un identificador conocido, no se encuentra y el informe no publica esa fase.
- Un control de rechazo que es un `DIV` o `SPAN` (sin rol de botón, como en bigmat.es) también cuenta si su texto es exactamente uno de la
  misma lista, está dentro de un contenedor de cookies visible y mide al menos 24 × 24 px. Se hace clic en él con el ratón. Un texto suelto
  fuera de un banner de cookies no cuenta.
- La lectura del árbol de accesibilidad para este paso solo recoge botones y enlaces (hasta 512) y no toma captura de pantalla. Así, un banner
  que aparece tras cientos de otros elementos de la página sigue siendo localizable. Si la página tiene más de 512 botones o enlaces, la lectura
  se considera incompleta, no se hace clic y el informe no publica esa fase. El motivo queda solo en el registro técnico del worker.

## Seguimiento sin cookies

Con la bandera `DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED` **activa**, la observación previa a la elección mide si un proveedor de seguimiento del catálogo curado recibe un identificador del visitante que no depende de las cookies. La bandera está **activada** en producción desde el 2026-12-18. Con la bandera apagada el campo `cookielessIdentifier` no aparece y el informe no cambia. Con ella activa, el análisis añade hasta ~45 s (30 s de la prueba «repetido» antes de elegir y 15 s de la prueba tras rechazar), con presupuesto aislado del principal.

Con la bandera activa se hacen dos pruebas sobre cada proveedor:

- **Prueba «almacenado»:** la página se recarga y una petición válida de esa recarga a un proveedor lleva un identificador igual a un valor de al menos 8 caracteres que **ya estaba guardado en `localStorage`, `sessionStorage` o cookies del sitio antes de la recarga**. Se leen como máximo 64 valores de 8 a 512 caracteres. Si la lectura previa falla, la prueba queda sin resultado y se indica como fallo; si la recarga no cabe en el tiempo, queda como presupuesto agotado.
- **Prueba «repetido»:** tras la carga, la página se recarga en el mismo navegador y la URL final se carga en un contexto limpio (sin cookies ni almacenamiento). Un identificador que aparece en la carga y en la recarga, pero no en el contexto limpio, acredita el proveedor.

Ambas pruebas comparten la misma recarga y el mismo límite de 30 segundos. Un valor que la propia recarga escribe no cuenta como almacenado previo, aunque la recarga lo envíe.

Las pruebas auxiliares tienen su propio presupuesto, separado del de la observación:

- Cada carga auxiliar (la recarga de «almacenado» y «repetido», el contexto limpio de «repetido» y la recarga de «almacenado» tras rechazar) tiene su propio cupo de 500 peticiones y 24 MiB recibidos. Una carga real puede hacer unas 225–300 peticiones, así que cada carga tiene cupo para ella y las dos pruebas no se consumen entre sí. Esas peticiones no cuentan para los límites de la observación principal (1000 peticiones y 64 MiB), y tampoco sus bytes. Además, la suma de todas las cargas auxiliares de una observación tiene un tope agregado de 1000 peticiones y 48 MiB recibidos. Al superarlo, la carga en curso sale como `budget` y las siguientes no se ejecutan: no leen almacenamiento ni recargan la página. Lo ya medido se conserva y el contador de la observación principal no cambia.
- Ninguna prueba auxiliar termina después de los 100 segundos desde el inicio de la observación. Si ya no queda tiempo, la prueba no se ejecuta.
- Si una carga supera su cupo, solo esa prueba queda sin medir (`budget`). Lo ya medido se conserva: si «almacenado» se completó y el contexto limpio de «repetido» se agota, «almacenado» sigue publicada. La carga principal, sus peticiones de terceros y el resto de la medición también se conservan y la observación no falla.

Solo cuenta una petición con respuesta real del servidor (2xx o 3xx). No cuentan las peticiones fallidas, bloqueadas o pendientes, ni las redirecciones internas del navegador por HSTS.

El resultado es, por proveedor, solo el nombre del proveedor y la prueba que lo acredita: «almacenado», «repetido» o ambas. Además, el resultado indica qué pruebas se completaron. Un estado indica si la medición está completa:

| Estado | Significado |
| --- | --- |
| `measured` | Las dos pruebas se completaron. |
| `not_measured_budget` | Alguna prueba no cabe en su tiempo o en su cupo, o no queda tiempo en el tope de 100 segundos. Lo completado se conserva: si «almacenado» se completó, sus proveedores siguen acreditados y el informe dice que «repetido» no pudo completarse. |
| `not_measured_failed` | Alguna prueba falló o la carga no se completó. Lo completado por la otra prueba se conserva. |
| `not_measured_disabled` | Bandera apagada (no se publica en el resultado). |

Solo cuentan los identificadores de **finalidad no exenta** según la tabla versionada `identifier-purpose-rules-v2`. Hoy esa tabla está **vacía**: el dictamen del abogado de 2026-12-24 retiró como reglas activas `/g/collect` y `/collect` con `cid` de Google Analytics. Un identificador de cualquier proveedor, incluido Google Analytics, se **mide** pero no entra en las pruebas: la medición deja un diagnóstico interno sin valores (`purpose_undetermined`) y no aparece en el informe. Ampliar la tabla requiere una fuente oficial del proveedor.

Las peticiones a Google Analytics con `cid` en `/collect` se registran como «Tecnología de analítica no identificada de forma concluyente.» sin atribuir el proveedor ni la finalidad, y no generan hallazgo, tope ni penalización. Una petición a `/g/collect` con `cid` queda indeterminada. La petición a `/mp/collect` (Measurement Protocol) está documentada pero **inactiva**: sus condiciones no se pueden cumplir hoy (sobre todo la observación anterior a cualquier elección). Una petición de Google Analytics no atribuye por sí sola el hallazgo «seguimiento de Google Analytics».

**Informes publicados antes del 2026-12-24:** no se recalculan. Siguen la metodología anterior, que contaba `/g/collect` y `/collect` con `cid` como finalidad no exenta. La corrección proporcional la decide el desarrollador según el dictamen.

**En el informe público** (solo con la bandera activa) aparecen filas en la lista de evidencia, antes de elegir: la medición, con su estado (completa, o incompleta por presupuesto o por fallo), y una fila por proveedor acreditado, con la prueba que lo acredita. Si «almacenado» se completó pero «repetido» no, la línea de medición dice «la prueba de repetición no pudo completarse». Solo se publican el nombre del proveedor y la prueba, nunca valores, huellas ni URLs. Estas filas, por sí solas, **no generan hallazgos**: una medición completa no equivale a una infracción. Si «almacenado» se completó (con la medición completa o con «repetido» no medida) y un proveedor del catálogo recibe un valor del navegador cuya prueba incluye «almacenado», el informe añade un **hallazgo legal acreditado** por proveedor (LSSI art. 22.2, la misma base que la instalación de cookies antes de elegir). Si la prueba es solo «repetido», añade un **candidato** no acreditado. Ambos se describen en [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md#transmisión-de-un-identificador-antes-de-elegir). El acreditado cuenta en el resumen y en la nota como los demás hallazgos legales acreditados; el candidato no. Detalle técnico en [`agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md).

## Qué ve quien lee el informe cuando la carga no termina a tiempo

Si la portada no termina de cargar dentro del plazo, la cronología de «Cómo se hizo» lo dice en la fila de captura, que aparece como «Incompleta» y no como «Completada»: «No se pudo completar la observación de la carga de la página dentro del tiempo previsto para el análisis.» La nota y el resto del informe no cambian. No se muestra cuando la portada responde con un error HTTP ni cuando faltan las estadísticas del proxy. Los informes anteriores no lo llevan.
