# Rendimiento en los análisis V2

Esta página explica qué mide la etapa de rendimiento de `/app/v2/`, con qué perfiles, cómo se calcula su puntuación, cómo se activa o desactiva y cómo leer y diagnosticar sus resultados.

Es una medición de laboratorio propia. No sustituye a Lighthouse ni a la experiencia real de los visitantes: Lighthouse solo se usa como puerta de calidad en el CI sobre las páginas del propio proyecto, no sobre los sitios que se analizan. Para el detalle técnico de la especificación, ver [`agentic-guidelines/desarrollo-seguro/public-audit-v2-performance-lab.md`](../agentic-guidelines/desarrollo-seguro/public-audit-v2-performance-lab.md).

## Estado

La etapa está implementada y desplegada como piloto. En producción la bandera está encendida por defecto (ver [Activar y desactivar](#activar-y-desactivar)).

## Qué se mide

Se mide la carga inicial de la portada del sitio analizado, sin interacción. La etapa no pulsa aceptar, rechazar ni guardar, y no mide nada después de un rechazo. El banner de cookies se mide tal como aparece al cargar la página.

Métricas:

| Métrica | Qué es |
|---|---|
| FCP (*First Contentful Paint*) | Momento en que aparece el primer contenido visible, en milisegundos desde el inicio de la navegación. |
| LCP (*Largest Contentful Paint*) | Momento en que se pinta el mayor elemento de contenido dentro de la ventana de medición. |
| TBT (*Total Blocking Time*) | Suma del tiempo que el hilo principal queda bloqueado por tareas largas (más de 50 ms) entre el FCP y el cierre de la ventana. |
| CLS (*Cumulative Layout Shift*) | Suma de los desplazamientos visibles del diseño que no vienen de una interacción del usuario. |
| TTFB (*Time To First Byte*) | Tiempo hasta la primera respuesta del documento. |
| Peso transferido | Bytes recibidos por el navegador (cabeceras y cuerpo) de todas las peticiones terminadas. |

El **Speed Index no se mide**: queda fuera de la primera versión.

El TBT se calcula sin TTI, porque la API del navegador no lo expone; la ventana termina a los 5 s tras `load`.

## Perfiles

Cada perfil se mide en su propio contexto de navegador limpio, en serie (primero móvil, después escritorio):

| Perfil | Etiqueta publicada | Viewport | Red | CPU |
|---|---|---|---|---|
| Móvil | `mobile_slow_4g_cpu4x` | 412 × 823 | RTT 150 ms, bajada 1 638,4 kbps, subida 750 kbps | Ritmo ×4 más lento (CPU a un cuarto) |
| Escritorio | `none` | 1350 × 940 | Sin limitación | Sin limitación |

Los valores de limitación son los de referencia de Lighthouse. La medición propia aplica la limitación real del navegador, así que sus valores no coinciden exactamente con los que daría Lighthouse.

La ventana de medición va desde la navegación hasta 5 s después de `load`. Pasado ese punto no entra ninguna entrada en las métricas de tiempo, aunque las peticiones posteriores sí cuentan para el peso y el presupuesto.

## Límites y presupuestos

Cada perfil tiene su propio presupuesto:

| Límite | Por perfil | Agregado de la etapa (los dos perfiles) |
|---|---|---|
| Peticiones | 500 | 1 000 |
| Bytes recibidos | 24 MiB | 48 MiB |
| Tiempo | 100 s en móvil y 65 s en escritorio, desde el inicio del perfil | Sin tiempo propio (los dos perfiles caben en los 245 s del navegador) |

Si un perfil agota el presupuesto, ese perfil queda como `not_measured_budget`; el otro perfil conserva su medición. Si el tiempo se agota y ya se habían observado FCP, LCP y CLS, el resultado es `measured_partial` (ver [Medición parcial](#medición-parcial)); si no, `not_measured_failed` con el motivo de tiempo.

Los valores anteriores son los que el código usa hoy. Hay una revisión pendiente para ampliarlos, porque las cargas de confirmación de accesibilidad también consumen este presupuesto. Hasta que se decida, no se cambian.

Las peticiones de la etapa pasan por la misma puerta que el resto de V2: solo GET y HEAD, solo http y https en los puertos 80 y 443, y sin direcciones IP literales. El navegador sale únicamente por el proxy de egreso.

## Cómo se calcula la puntuación

La puntuación de rendimiento va de 0 a 100 por perfil. Usa los umbrales y pesos de la versión `scan-performance-v1`, la misma que la V1 (`apps/desarrollo-seguro/core/src/scan-performance-score.ts`), y se aplica igual en móvil y escritorio.

| Métrica | Peso | Valor de 100 puntos | Valor de 0 puntos |
|---|---|---|---|
| FCP | 15 | ≤ 1 800 ms | ≥ 3 000 ms |
| LCP | 25 | ≤ 2 500 ms | ≥ 4 000 ms |
| CLS | 20 | ≤ 0,1 | ≥ 0,25 |
| TBT | 20 | ≤ 200 ms | ≥ 600 ms |
| TTFB | 15 | ≤ 800 ms | ≥ 1 800 ms |
| Peso transferido | 5 | ≤ 1,6 MB | ≥ 4 MB |

Entre los dos valores, la subpuntuación de cada métrica baja en línea recta. La puntuación del perfil es la suma de cada subpuntuación multiplicada por su peso (sobre 100), redondeada al entero más cercano.

Si falta cualquier métrica, o alguna no es un número válido, **no se calcula puntuación**. La puntuación nunca se completa con valores por defecto ni con las métricas restantes.

**Importante:** la nota global del informe **todavía no incluye el rendimiento**. La puntuación se publica por perfil, pero no cambia la nota final ni las dimensiones del informe. Su integración en la nota está pendiente de la especificación de puntuación por dimensiones.

## Qué significa «no medido»

Cada perfil publica una fila con uno de estos estados:

| Estado | Significado | Valores | Puntuación |
|---|---|---|---|
| `measured` | La medición se completó y todas las métricas tienen valor. | Todas las métricas. | Entera, de 0 a 100. |
| `measured_partial` | Se cortó por tiempo con FCP, LCP y CLS ya observados. | Lo observado hasta el corte; TBT, TTFB y peso pueden ser `null`. | `null` |
| `not_measured_budget` | Se agotó el presupuesto de peticiones o de bytes del perfil. | Todos `null`. | `null` |
| `not_measured_failed` | La medición no se pudo completar: fallo de navegación, de captura, de cierre, tiempo agotado o métricas incompletas. | Todos `null`. | `null` |

Una medición incompleta nunca se publica como `measured`, y nunca se reutiliza una medición anterior del mismo sitio. Un estado `not_measured_*` no penaliza la nota.

### Medición parcial

Si el perfil llega a su tiempo límite, se publica lo observado hasta ese momento sin inventar ni extrapolar nada:

- FCP y TTFB son definitivos.
- LCP (el mayor candidato visto hasta el corte), CLS, TBT y peso son cotas inferiores: el valor final es igual o mayor. La web les antepone «al menos».
- No lleva puntuación, la dimensión de rendimiento queda sin evaluar y no se pinta la comparativa entre móvil y escritorio. La web marca el perfil como «Incompleto».

No se corta antes porque las cifras parezcan estables: una página puede pintar su contenido principal muy tarde. Los informes anteriores no cambian.

Hay otro caso: si el informe no tiene el campo `performanceMeasurements`, la etapa no se ejecutó. Eso ocurre cuando la bandera está apagada o en informes anteriores a la etapa.

## Activar y desactivar

La bandera es `DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED` y solo la lee el servicio **worker**. Admite `true` o `false`; cualquier otro valor impide arrancar el worker.

- Por defecto, en el código, vale `false`.
- En `compose.production.yaml` el servicio worker la declara como `${DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED:-true}`, por decisión del desarrollador para el piloto. Sin variable definida en el entorno de Compose, vale `true`.
- Solo tiene efecto si `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED` vale `true`. Con el navegador V2 apagado, no se ejecuta nada de rendimiento.
- Para desactivarla, define `DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED=false` en el entorno desde el que se ejecuta Compose y vuelve a crear el servicio worker, porque la bandera se lee al arrancar. Con `false`, el informe no cambia: no se abre ningún contexto de rendimiento y no aparece el campo.

Otras banderas del navegador V2 (rechazo, medición sin cookies, opciones de interés legítimo) son independientes de esta.

## Cómo leer el resultado en la API

Los informes V2 se leen en:

```
GET /api/desarrollo-seguro/v1/public-audit-v2/reports/{reportId}
```

La respuesta lleva `Cache-Control: no-store`. Si el análisis tuvo la etapa, incluye `performanceMeasurements`: un array de exactamente dos filas, una por perfil, sin repetidos. Cada fila tiene estos campos:

- `profile`: `mobile` o `desktop`.
- `throttling`: `mobile_slow_4g_cpu4x` o `none`.
- `status`: `measured`, `measured_partial`, `not_measured_budget` o `not_measured_failed`.
- `observedAt`: instante de la medición.
- `scoringVersion`: siempre `scan-performance-v1`.
- `metrics`: `fcpMs`, `lcpMs`, `tbtMs`, `cls`, `ttfbMs` y `transferBytes`; cada una es un número o `null`.
- `score`: entero de 0 a 100, o `null`.
- `evidenceRef`: identificador de una entrada de evidencia del mismo informe, de tipo `performance_measurement`, con el perfil y el estado. Esa entrada no contiene URLs ni valores de la página.

Ejemplo de la forma de una fila medida (valores ilustrativos):

```json
{
  "profile": "mobile",
  "throttling": "mobile_slow_4g_cpu4x",
  "status": "measured",
  "observedAt": "2026-12-20T10:00:00.000Z",
  "scoringVersion": "scan-performance-v1",
  "metrics": { "fcpMs": 1800, "lcpMs": 2500, "tbtMs": 200, "cls": 0.1, "ttfbMs": 800, "transferBytes": 1600000 },
  "score": 100,
  "evidenceRef": "00000000-0000-4000-8000-000000000000"
}
```

Las filas no medidas tienen todas las métricas y la puntuación a `null`; las parciales, `score` a `null`.

En la interfaz de `/app/v2/`, el bloque de rendimiento aparece como evidencia con su perfil y su estado. Su presentación completa llega con el rediseño de la página de informe.

## Operación y diagnóstico

- **Línea de diagnóstico del worker.** La línea `public_audit_v2_diagnostic` ([ver CI/CD](ci-cd.md)) **no incluye códigos de rendimiento**: solo cubre el bucle del consumidor V2.
- **Fallos de la etapa.** Cualquier fallo del navegador, del colector o de la etapa se convierte en filas `not_measured_failed` y el informe se publica sin esas cifras. El motivo queda en el registro del coordinador de ejecución, una línea `public_audit_v2_performance_profile` por perfil fallido o parcial, con códigos cerrados: `code`, `failureCode`, `errorClass`, `captureIssue`, `missingMetrics`, `budgetDimension`, peticiones y bytes recibidos, tiempo y límite del perfil (100 s en móvil, 65 s en escritorio). Si la etapa entera falla antes de llegar al coordinador o devuelve filas no válidas, el worker escribe `public_audit_v2_performance_stage_failed` con `code` (`measure_failed` o `rows_invalid`), la clase del error y el trabajo. Ninguna línea incluye dominio, URL ni valores de la página.
- **Qué sí se puede consultar.** El `status` de cada fila en la API indica si la medición se completó, se agotó o falló. Las trazas del coordinador de ejecución registran cada petición con `request_accepted`, `runner_started`, `runner_completed` o `runner_failed` (ver [CI/CD](ci-cd.md)); la etapa de rendimiento se pide al coordinador como una ejecución aparte, así que le aplican esas mismas trazas (no se ha verificado un código específico para ella).
- **Procedimiento habitual.** Si un informe no muestra rendimiento: (1) comprueba que el informe tiene `performanceMeasurements`; si no lo tiene, la bandera estaba apagada o el informe es anterior; (2) si lo tiene y las filas son `not_measured_failed`, revisa las trazas del coordinador de ejecución en el mismo intervalo; (3) si las filas son `not_measured_budget`, la página agotó el presupuesto del perfil, y eso es un resultado válido, no un error.
- **Límites conocidos.** La medición es de una sola carga por perfil, sin interacción, y el resultado depende de la red y de la carga del servidor en el momento del análisis. Los valores no son comparables directamente con los de Lighthouse.
