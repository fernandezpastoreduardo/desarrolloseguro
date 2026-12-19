# Hechos de navegador antes de elegir en el consentimiento (V2)

Desde la primera entrega de la E4, el motor V2 mide qué guarda el navegador **antes** de que el visitante elija nada en el banner de consentimiento. La medición es pasiva: el auditor carga la página con un perfil limpio, observa y registra. No pulsa ningún botón, no acepta ni rechaza, no recarga y no escribe en el perfil.

Estado: contrato de core implementado y probado, con reconocimiento de rastreador en cada hecho. El informe público V2 lo muestra en su sección propia «Cookies, almacenamiento y terceros antes de elegir», descrita en [`public-audit-v2-browser-state-view.md`](public-audit-v2-browser-state-view.md). El hallazgo legal derivado de estos datos se presenta en esa misma vista, dentro de los hallazgos.

Este dato **llega a los informes de producción** desde el 2026-12-17: el procesador que incorpora la observación del navegador está registrado en el worker con `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=true` por defecto en Compose (ver [procesador determinista](public-audit-v2-deterministic-processor.md)). La medición sin cookies, en cambio, tiene su propia bandera (desde el 2026-12-18 activa en producción; ver [observación del navegador](public-audit-v2-browser-observation.md)).

## Qué se mide

Solo en el estado inicial de cada rama de análisis (antes del consentimiento):

| Dato | Qué registra | Ejemplo de lo que sí se guarda |
| --- | --- | --- |
| Cookies | Nombre, dominio, si son `Secure`, `HttpOnly`, `SameSite`, de sesión, quién las escribió (el formato admite respuesta HTTP, script o desconocido; hoy el observador registra siempre «desconocido»), si son propias del dominio auditado y, si coinciden con una cookie de un proveedor curado, su proveedor y categoría | `session_pref`, dominio `example.org`, `Secure: sí` |
| Almacenamiento web | Tipo (`localStorage`, `sessionStorage`, IndexedDB), clave, origen y, si corresponde, proveedor y categoría del rastreador | tipo `local_storage`, clave `theme`, origen `example.org` |
| Peticiones a terceros | Dominio externo, tipo de recurso, código de respuesta, resultado, si la URL contiene un parámetro con nombre típico de identificador y, si corresponde, proveedor y categoría del rastreador | `cdn.example.net`, script, 200, `identificador: no` |

## Reconocimiento de rastreadores

Cada dato puede llevar una anotación de reconocimiento:

- `curated`: el dominio pertenece a un proveedor identificado (con `providerId`) y a una categoría concreta (`analytics`, `advertising`, `heatmap` o `social`).
- `seed`: el dominio está en la lista semilla sin proveedor identificado; su categoría es `unclassified_tracker`.
- Sin anotación (`null`): no reconocido.

El catálogo completo vive en el worker. Core solo comprueba que la anotación tenga la forma y la coherencia correctas.

## Qué nunca se guarda

- Valores de cookies ni de almacenamiento.
- URLs de peticiones de terceros, ni sus rutas, ni sus parámetros o valores. Solo se registra si existe un parámetro de identificador (`uid`, `cid`, `gclid`, `fbclid`…; `id`, `vid` y `cd` no bastan por sí solos), sin decir cuál ni qué valor tiene.
- Cuerpos de respuesta ni cabeceras con contenido.
- La versión interna del catálogo de rastreadores no aparece en el informe público; solo proveedor, categoría y origen.

## Qué se publica

Nombres de cookie y claves de almacenamiento sí se publican: son la evidencia del hallazgo y no son datos personales, porque el sistema nunca guarda valores. Lo que no se publica son valores, URLs ni la versión del catálogo.

Cuando la medición sin cookies está activa, el informe añade antes de elegir el estado de esa medición y, por proveedor con transmisión medida, su identificador y la prueba observada (`identificador transmitido a un proveedor (medido)`). Es evidencia categórica; si la medición está completa, cada proveedor puede aparecer además como hallazgo legal acreditado (prueba «almacenado») o como candidato no acreditado (prueba «repetido») (ver [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md#transmisión-de-un-identificador-antes-de-elegir)). No se publica ningún valor ni huella. Detalle en [`public-audit-v2-browser-observation.md`](public-audit-v2-browser-observation.md#seguimiento-sin-cookies).

## Límites

- Máximo 400 cookies, 400 claves de almacenamiento y 400 peticiones de terceros por rama. Si una captura supera un límite, el conjunto entero se rechaza y no se recorta.
- Los nombres de cookie y las claves de almacenamiento tienen como máximo 128 caracteres.
- Las cookies se identifican por nombre y dominio. Dos cookies con el mismo nombre en rutas distintas del mismo dominio se cuentan una sola vez: se conserva la primera. Lo mismo ocurre con las claves de almacenamiento repetidas en el mismo tipo, clave y origen. Las repeticiones no aparecen en el informe; solo cuentan como descartadas.

## Cómo interpretar un resultado

- Una lista vacía significa **no observado**, no "no existe". Nunca se afirma que el navegador no guarda nada solo porque una lista esté vacía.
- Si la portada no terminó de cargarse (`browserLoadComplete` vale `false` en la fase), las listas son lo observado hasta el cierre de la observación. Una petición de tercero que seguía abierta aparece como `pending`. El detalle de qué cuenta como carga completa está en [`public-audit-v2-browser-observation.md`](public-audit-v2-browser-observation.md#carga-completa-de-la-portada).
- "Propia" o "tercero" se decide comparando el dominio exacto con el dominio auditado. Un subdominio propio, como `www.example.org` frente a `example.org`, cuenta como tercero. Esta regla es una limitación conocida, no una conclusión legal.

## Opciones de interés legítimo

Con la bandera `DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED` activa (hoy **apagada** por defecto y en producción), el análisis lee el panel visible de las opciones de interés legítimo antes de elegir y tras rechazar. La lectura solo usa el panel que se ve, sin catálogo de proveedores ni datos TCF. No pulsa nada ni recarga la página.

Qué aparece en el informe público: solo el hecho inicial, con su texto aprobado, cuando al menos una opción está activa antes de elegir. Va en el bloque «Opciones de interés legítimo activas tras rechazar el consentimiento» y no nombra proveedores ni finalidades. La lectura tras rechazar se mide, pero no se publica todavía, porque no hay texto aprobado para esa fase. Con la bandera apagada, el informe no cambia.

- Un control de oposición («Me opongo») se interpreta al revés: activado significa oposición ejercida y el interés legítimo queda inactivo; desactivado, interés legítimo activo.
- Si el panel no se puede leer, no hay opciones LI visibles o un estado es ilegible, el resultado es **no evaluable** con su motivo. Nunca se muestra como inactivo.
- El texto publicado del hecho inicial dice «por defecto», así que solo se publica si la observación se hizo en un navegador limpio. Cada observación abre su propio contexto, así que siempre lo es.
- Abrir el panel de preferencias no cuenta como rechazo: sus peticiones se registran aparte.
- Ningún texto de este hecho nombra proveedores, finalidades ni cifras. Detalle técnico: `agentic-guidelines/desarrollo-seguro/public-audit-v2-legitimate-interest-options.md`.
- Si la lectura no se puede hacer (panel ausente, frame que falla, plazo agotado), el resultado es «no evaluable» y la observación principal sigue igual.

## Rendimiento de la portada (piloto)

Con la bandera `DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED` activa (en producción por `:-true`, piloto), el análisis mide la carga de la portada en dos perfiles, móvil y escritorio, cada uno en su propio navegador limpio. Se mide la carga inicial sin pulsar ningún control, así que el banner se muestra tal cual carga.

- Móvil: conexión lenta simulada (RTT 150 ms, 1 638 kbps de bajada, 750 kbps de subida) y CPU a un cuarto. Escritorio: sin limitación.
- Métricas: FCP, LCP, TBT, CLS, TTFB y peso transferido por la red. La ventana de medición llega hasta 5 s después de `load`.
- El informe publica una fila por perfil con su estado: `measured` (con valores y una puntuación de 0 a 100 con los umbrales de la V1), `not_measured_budget` (se agotó el presupuesto del perfil) o `not_measured_failed` (la medición no pudo completarse). Una fila no medida no aporta valores ni puntuación; nunca se reutiliza una medición anterior.
- Cada fila lleva su referencia de evidencia, con la fase «antes de elegir» y solo el perfil y el estado. No se publican URLs, cabeceras, cuerpos, capturas ni trazas.
- La etapa es independiente de la observación del consentimiento: si falla, el resto del informe sigue igual. Con la bandera apagada, el informe no tiene el campo `performanceMeasurements` ni filas de evidencia de rendimiento.
- Esta versión no cambia la nota global ni las dimensiones del informe; la presentación de estas filas en la web llega con el rediseño.

## Relación con otras partes

- Observación del navegador que produce estos hechos, incluida la señal de carga completa: [`public-audit-v2-browser-observation.md`](public-audit-v2-browser-observation.md).
- Especificación técnica para agentes: `agentic-guidelines/desarrollo-seguro/public-audit-v2-browser-before-choice-facts.md`.
- Estos datos no tienen ningún control `DS-*` asociado. Solo alimentan el hallazgo legal de cookies de seguimiento antes de elegir, descrito en [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md).
