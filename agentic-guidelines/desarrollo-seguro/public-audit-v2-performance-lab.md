# V2: laboratorio de rendimiento propio

Estado: **especificación; tareas 2 (contrato de salida, core), 3 (métricas puras, worker), 4 (presupuesto de la etapa, worker), 5 (puntuación versionada, core), 6 (colector de navegador, worker), 7a (orquestación pura, worker, validada con el parser de core) y 7b (cableado detrás de la bandera `DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED`) implementadas; resto sin implementar** (2026-12-19). El resto de piezas se abordan por orden elegido por el agente según la norma 33 de `AGENTS.md`, con tareas pequeñas (norma 17). Las propuestas marcadas como «PROPUESTA, pendiente de aprobación» no son decisiones.

Fuentes: entrevista de requisitos de rendimiento del 2026-12-19 (ocho respuestas, una pregunta por turno, recogidas en «Decisiones del usuario»). La puntuación por dimensiones y la nota final se definen en [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md); esta spec solo entrega el valor de rendimiento (0-100) y su publicación.

Relación con otras guías: es una etapa nueva e independiente del flujo de consentimiento. Sigue el patrón de presupuesto por etapa de [`public-audit-v2-cookieless-identifier-tracking.md`](public-audit-v2-cookieless-identifier-tracking.md) («Presupuesto de las pruebas auxiliares»). No cambia `/app/`, la auditoría privada (`internal-audit-*`, `processor-auditor-*`) ni la V1.

## Alcance y fuera de alcance

Dentro de alcance:

- Una etapa nueva de navegador en V2 con presupuesto propio y cupos por perfil.
- Dos perfiles, móvil y escritorio, cada uno en su propio contexto limpio.
- Métricas: FCP, LCP, TBT, CLS, TTFB y peso transferido.
- Medición propia con la API del navegador (`PerformanceObserver`, long tasks, `layout-shift`, navigation timing).
- Puntuación de rendimiento (0-100) con los umbrales y ponderaciones de `apps/desarrollo-seguro/core/src/scan-performance-score.ts`, versionados.
- Publicación por perfil con el perfil de limitación usado y el estado de la medición.
- Bandera nueva apagada por defecto.
- Contraste con Lighthouse real solo como puerta existente en el CI.

Fuera de alcance:

- **Speed Index.** No se mide hasta decidir cómo medirlo (decisión 1).
- **Lighthouse o `puppeteer-core` en el worker V2.** El worker de producción V2 no depende de `lighthouse` ni de `puppeteer-core`. La V1 sí los usa (`apps/desarrollo-seguro/worker/src/lighthouse-mobile-profile.ts`); salen con la V1 y la V1 no se toca en esta línea.
- **Reutilizar la medición V1** (`performance-browser-observer.ts`). Se usa solo como referencia de diseño.
- **Calibración automática** de la medición propia contra Lighthouse (decisión 8).
- **Interacción.** La etapa no pulsa aceptar, rechazar ni guardar, y no mide tras rechazar.
- **Dimensiones y nota final.** Pertenecen a la spec de puntuación por dimensiones.
- **Cuantías, sanciones o ranking** entre sitios.

## Decisiones del usuario

Respuestas de la entrevista del 2026-12-19, tal cual se registraron.

1. **Métricas: C.** FCP, LCP, TBT, CLS + TTFB + peso transferido (Speed Index fuera hasta decidir cómo medirlo). Contrastar valores propios con Lighthouse real en CI. *(La decisión 8 precisa el alcance de este contraste.)*
2. **Perfiles: A.** Móvil y escritorio, cada uno en su contexto limpio (como V1 y como el umbral de Lighthouse del CI).
3. **Dónde se mide: A.** Etapa nueva e independiente con su propio presupuesto (como las auxiliares de cookies); si falla o agota, el informe sigue sin rendimiento.
4. **Limitación: A.** Real en móvil (referencia 4G lenta + CPU ¼ de Lighthouse) y sin limitación en escritorio; se publica el perfil usado con cada valor.
5. **Peso en puntuación: A con poco peso, salvo que los valores sean excesivamente bajos (entonces pesa más).** Pendiente: qué es «excesivamente bajo» y cuánto sube el peso. *(Se trata en la spec de dimensiones.)*
6. **Umbral de peso mayor: A con umbral 80** (no 50). Peso base pequeño si la puntuación de rendimiento (0-100) es ≥ 80; por debajo de 80 el peso se duplica. Peso base y multiplicador exactos se fijan con datos de dominios reales.
7. **Umbrales de métricas: B.** Reutilizar los de la V1 (`core/src/scan-performance-score.ts`, puros y probados), versionados; contrastar con Lighthouse real en CI y afinar con versión si hay desajustes.
8. **Contraste con Lighthouse real: A.** Solo la puerta de calidad existente en CI (mínimo 96, bloquea push) sobre los objetivos propios del sitio. **Sin calibración automática** de la medición propia; el contraste de la decisión 7 pasa a ser manual y puntual.

Nota técnica: Lighthouse móvil usa simulación (modelo Lantern); la medición propia aplica limitación real del navegador. Las definiciones de las métricas son las mismas, pero los valores no serán idénticos.

## Propuestas (PROPUESTA, pendiente de aprobación)

Ninguna de estas propuestas es una decisión del usuario. Cada una queda como pregunta abierta si no se aprueba.

**P1. Limitación del perfil móvil.** Valores de referencia por defecto de Lighthouse, aplicados con la sesión CDP del propio contexto antes de navegar:

- `Network.emulateNetworkConditions`: RTT 150 ms, descarga 1.638,4 kbps, subida 750 kbps.
- `Emulation.setCPUThrottlingRate`: 4 (CPU a ¼).
- Emulación de dispositivo móvil con viewport 412 × 823.

**P2. Perfil de escritorio.** Sin limitación de red ni de CPU. Viewport 1350 × 940.

**P3. Ventana de medición.** Desde la navegación hasta 5 s después del evento `load`, sin interacción. Al cerrar la ventana se leen los observadores y se cierra el contexto.

**P4. Definiciones de las métricas.**

| Métrica | Fuente en el navegador | Definición propuesta |
|---|---|---|
| FCP | `paint` (`first-contentful-paint`) | Instante de la entrada, en ms desde el inicio de la navegación. |
| LCP | `largest-contentful-paint` | Último candidato registrado antes del cierre de la ventana. |
| CLS | `layout-shift` sin `hadRecentInput` | Suma de ventanas de sesión (gap ≤ 1 s, máximo 5 s por ventana). |
| TBT | `longtask` | Suma de (duración − 50 ms) de cada tarea larga entre FCP y el cierre de la ventana. Ver pregunta 1. |
| TTFB | `PerformanceNavigationTiming` | `responseStart` − `startTime`. |
| Peso transferido | Bytes recibidos por el contexto | Cabeceras y cuerpo de las peticiones terminadas, contados por el cupo de la etapa. Ver pregunta 4. |

**P5. Estados de la medición.** Mismos nombres que `identifier_measurement`: `measured`, `not_measured_budget`, `not_measured_failed`. Una medición sin valores completos no se publica como `measured`. Los estados `not_measured_*` no puntúan ni penalizan la nota (decisión 7 de la spec de dimensiones).

**P5 bis. Medición parcial (`measured_partial`, PERF3, 2026-12-25).** Móvil es carga real (62,4-63,7 s con límite de 65 s), así que en un servidor más lento el perfil se cortaría sin publicar nada. Si el perfil se corta **por tiempo** y ya hay FCP, LCP y CLS, se publica lo observado. Es un estado aditivo: las filas anteriores se leen igual.

Cuándo hay corte: (a) la navegación agota el tiempo del perfil antes de `load`; (b) hay `load` pero no cabe la ventana de 5 s (se espera lo que queda); (c) el tiempo se supera al terminar la captura. En (a) y (b) la página se lee una vez, con un máximo de 5 s; si no responde, o falta FCP, LCP o CLS, la fila sigue siendo `not_measured_failed` (`time_limit`). Un cupo de peticiones o bytes agotado antes del corte sigue siendo `not_measured_budget`. Nunca se cierra antes por estabilidad de las métricas (en talentoypersonas.com el LCP estuvo estable en 10,4 s entre los 12 y los 36 s y acabó en 39,2 s).

| Métrica | En una fila parcial | Significado |
|---|---|---|
| FCP | número, definitivo | La primera pintura ya ocurrió. |
| TTFB | definitivo o `null` | El primer byte ya llegó. |
| LCP | número, **cota inferior** | Mayor candidato visto hasta el corte. El final es igual o mayor. |
| CLS | número, **cota inferior** | Mayor ventana de sesión de los cambios vistos hasta el corte. |
| TBT | **cota inferior** o `null` | Bloqueo de las tareas largas ya terminadas al leer. |
| Peso | **cota inferior** o `null` | Bytes de las peticiones terminadas antes del corte; `null` si falló algún recuento. |

No se inventan, completan ni extrapolan valores. La fila lleva `score: null`: se muestra y no puntúa (la dimensión de rendimiento queda `not_evaluated`, como con un perfil no medido). Los tiempos admiten hasta 110 s en móvil (corte más lectura; 75 s en escritorio). La web muestra el perfil como «Incompleto», antepone «al menos» a las cotas, explica el corte (textos PERF3-1 a PERF3-3, provisionales) y no pinta la comparativa. Diagnóstico interno: `partial_time_limit`.

**P6. Presupuesto de la etapa.** Patrón de `COOKIELESS_AUX_*`, con cupos propios por perfil:

- Por perfil: 500 peticiones y 24 MiB recibidos (el dato medido de una carga real ronda 225 a 300 peticiones).
- Agregado de la etapa: 1.000 peticiones y 48 MiB para los dos perfiles juntos.
- Tiempo límite duro por perfil: **100 s en móvil y 65 s en escritorio** desde el inicio del perfil (PERF-ESTABLE, 2026-12-25; ver «P6 bis»). Antes 65 s para ambos y, antes, 60 s. Cambio aplicado en `nodo/PERF` con medición de laboratorio: en heraldo.es y talentoypersonas.com (móvil, 3 pasadas cada uno) la carga terminaba entre 57,2 y 58,4 s, y la ventana de observación de 5 s no cabía en 60 s, así que el perfil devolvía `time_limit` sin medir. 65 s = 58,4 s + 5 s + ~1,6 s de margen. Pendiente de confirmación del desarrollador.

**P6 bis. Estabilidad del móvil con páginas pesadas (PERF-ESTABLE, 2026-12-25).** Problema en producción: heraldo.es (12,8 MB) daba unas veces medición móvil y otras no. Con la red a 1,6 Mbps, solo descargar 12,8 MB cuesta 62,4 s: `load` llegó a los 61,8 s en las dos pasadas de laboratorio, más 5 s de ventana son 66,8 s frente al límite de 65 s. El resultado dependía de unos segundos de jitter (`measured` 58-59 puntos, o `measured_partial` sin puntuar), y la nota global cambiaba de «Sin nota» a un valor según el momento.

Datos de laboratorio (móvil, mismo perfil, instante en que cada métrica quedó fijada; `~/.claude/ds-tools/out/perf-estable/probe-*.json`):

| Sitio | Peso | `load` | FCP | LCP final | CLS final | TBT final |
|---|---|---|---|---|---|---|
| heraldo.es | 12,8 MB | 61,8 s | 1,4 s (a los 2 s) | 3,3 s (fijo desde los 4 s) | 0,011 (a los 18 s) | 213-373 ms (a los 38 s) |
| talentoypersonas.com | 11,6 MB | 58,7 s | 0,7 s (a los 2 s) | 37,5 s (fijo desde los 38 s) | 0,026 (a los 38 s) | 762-1.043 ms (a los 60 s) |
| cubbe.es | 5,2 MB | 25,7 s | 2,5 s (a los 4 s) | 26,8 s (fijo desde los 28 s) | 0,077 (a los 14 s) | 380 ms (a los 28 s) |
| bigmat.es | 1,7 MB | 8,7 s | 2,0 s (a los 4 s) | 7,2 s (fijo desde los 8 s) | 0,016 (a los 6 s) | 60-100 ms (a los 10 s) |

Dos pasadas por sitio, espaciadas 60 s, sondeadas cada 2 s (por eso los instantes llevan ±2 s). `load` varió menos de 0,3 s entre pasadas: es determinista y lo fija el peso dividido por 1,6 Mbps. Con 65 s de límite, heraldo.es (66,8 s con ventana) quedaba en el filo y las cargas anteriores en producción oscilaron entre 57 y 63 s según los bytes que sirvieran los anuncios. En talentoypersonas.com el TBT sigue cambiando hasta el final de la ventana (60 s) y el LCP se fija a los 38 s: el instante en que cada métrica queda fijada va de 4 s a 60 s según el sitio y no se puede saber de antemano.

Opciones y decisión:

- **a) Cerrar cuando las métricas llevan un intervalo estable: descartada.** Un intervalo estable no prueba que la métrica no vaya a cambiar: en talentoypersonas.com el LCP pasó de 10,4 s a 39,2 s tras 24 s sin cambios (medición PERF3), y en cubbe.es el LCP llegó a los 27 s. Cerrar antes de `load + 5 s` cambia además la definición de la ventana y, con ella, la nota de todos los sitios.
- **c) Puntuar una medición cortada: descartada.** LCP, CLS, TBT y peso solo pueden empeorar con más tiempo, así que una puntuación parcial es una cota superior de la nota real, es decir, la inflaría. Solo sería correcta si todas las métricas que pueden crecer ya estuvieran en su tramo de puntuación cero; en heraldo.es (LCP 3,3 s, CLS 0,01) no lo están. La fila parcial sigue sin puntuar.
- **b) Subir el límite por perfil: adoptada, solo para el móvil.** El límite móvil pasa a 100 s (`mobileMaxElapsedMs`), que admite descargas de hasta unos 19 MB a 1,6 Mbps más la ventana de 5 s; el escritorio (sin limitación de red) conserva 65 s. La fórmula de puntuación y la ventana (`load` + 5 s) no cambian, así que los sitios que ya se medían mantienen su nota.
- **Límite total.** Los dos perfiles se miden en serie en el mismo contenedor del navegador, con un tope de 245 s (`PRIVACY_BROWSER_COMMAND_TIMEOUT_MS`). Peor caso: 100 s + 5 s de lectura del móvil, más 65 s + 5 s de lectura del escritorio y el arranque: unos 180 s, dentro del tope y de los 435 s del coordinador. Memoria: el cupo de 24 MiB por perfil no cambia; con más tiempo el navegador no recibe más datos que ese cupo, y la fila sigue siendo `not_measured_budget` si lo supera.
- Páginas con peticiones que nunca acaban (`load` no llega): se esperan hasta los 100 s y se publican como `measured_partial` si hay FCP, LCP y CLS, como antes pero con más margen.

**Revisión pendiente del presupuesto (2026-12-19).** La spec de accesibilidad ([`public-audit-v2-accessibility.md`](public-audit-v2-accessibility.md)) añade cargas de confirmación dentro de esta etapa: dos por perfil y una tercera si hace falta. Esas cargas no pueden fallar por presupuesto, y el desarrollador autoriza ampliar el presupuesto de la etapa. Con ello la etapa pasa de 2 cargas a 4 (6 en el peor caso). **Los cupos de P6 deben revisarse y ampliarse para cubrir esas cargas.** Los valores de esta spec no se han cambiado; el nuevo presupuesto queda pendiente de decisión.

**Estado de implementación (tarea 4).** Los cupos son configurables: `createPerformanceBudgetLimits` toma los valores de P6 como valores por defecto, separados en `PERFORMANCE_BUDGET_DEFAULT_*`. **Los valores finales, con las cargas de confirmación integradas (4 cargas por perfil, 6 en el peor caso), están pendientes de revisión y no se han inventado.** Hasta esa decisión, el módulo usa los de P6.

Agotar el cupo de un perfil no consume el del otro. La etapa no suma a los contadores principales de la observación (1.000 peticiones y 64 MiB). Si agota, ese perfil sale en `not_measured_budget`.

**P7. Fila publicada `performance_measurement`.** Una fila por perfil dentro del informe V2:

- `evidenceRef`, `profile` (`mobile` | `desktop`), `throttling` (`mobile_slow_4g_cpu4x` | `none`), `status` (P5), `observedAt`.
- `metrics`: `fcpMs`, `lcpMs`, `tbtMs`, `cls`, `ttfbMs`, `transferBytes`; `null` si no están medidas.
- `score` (0-100 o `null`) y `scoringVersion`.

**P8. Versión de los umbrales.** Etiqueta `scan-performance-v1` sobre las constantes `METRICS` de `scan-performance-score.ts`, sin cambiar sus valores: FCP 1.800/3.000 ms (15), LCP 2.500/4.000 ms (25), CLS 0,1/0,25 (20), TBT 200/600 ms (20), TTFB 800/1.800 ms (15), peso 1,6/4 MB (5).

**P9. Política de salida.** La etapa publica solo números, perfil, estado y referencias de evidencia. No publica URL de subrecursos, cuerpos, cabeceras, cookies, capturas ni trazas. Los errores se traducen a códigos cerrados.

**P10. Puerta de peticiones.** Las peticiones de la etapa pasan por la misma puerta que el resto de V2 (solo GET y HEAD a http(s) en puertos 80/443, sin IP literal) y por la validación por salto del egreso.

**P11. Contexto.** Cada perfil abre su propio contexto de navegador, separado de las etapas de consentimiento. La etapa nunca pulsa controles.

**P12. Bandera.** `DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED`, apagada por defecto y apagada en `compose.production.yaml`. Con la bandera apagada no se abre ningún contexto de rendimiento ni cambia el informe.

## Contrato de salida: decisiones de implementación pendientes de confirmar

Propuestas del implementador de la tarea 2, no del usuario. Ya están implementadas en core (`apps/desarrollo-seguro/core/src/public-audit-performance-measurement-{v1,limits-v1,primitives-v1,parser-v1}.ts` y `public-audit-published-report-v2.ts`). Cada una queda como pregunta abierta hasta que el desarrollador la apruebe o la cambie.

1. **Forma del campo.** `performanceMeasurements` es un array de exactamente dos filas, una por perfil (`mobile` y `desktop`), sin repetidos.
2. **Puntuación.** `score` es un entero 0-100 en las filas `measured` y `null` en `not_measured_budget` y `not_measured_failed`.
3. **Referencia de evidencia.** `evidenceRef` es un UUID que debe existir en la evidencia publicada del informe.
4. **Cotas.** Tiempos (FCP, LCP, TBT, TTFB): 0-60.000 ms. Peso: 0-24 MiB. CLS: 0-10 (máximo arbitrario; la spec no fija uno). Puntuación: 0-100.
5. **Emparejamiento fijo.** Móvil siempre con `mobile_slow_4g_cpu4x` y escritorio siempre con `none`. Cualquier otra combinación se rechaza.
6. **Versión de puntuación.** `scoringVersion` es siempre `scan-performance-v1`.
7. **Precisión numérica.** Tiempos y CLS admiten decimales; peso y puntuación son solo enteros.

## Decisiones propias de la tarea 3 (pendientes de confirmar)

Propuestas del implementador de la tarea 3, no del usuario. Cada una queda abierta hasta que el desarrollador la apruebe o la cambie. Las decisiones ya tomadas por el usuario (TBT hasta el cierre de la ventana, peso por bytes recibidos) no aparecen aquí.

1. **Ventana de medición.** Cierra en `loadEventEndMs + 5 000 ms`. Las entradas posteriores al cierre no cuentan para FCP, LCP, CLS ni TBT. Sin `loadEventEndMs` válido, esas cuatro métricas salen `null` (depende de la pregunta 2).
2. **LCP.** «Última entrada» se implementa como el candidato de mayor `startTime` dentro de la ventana. Con entradas en orden cronológico coincide con Lighthouse; con entradas desordenadas da el mismo resultado.
3. **CLS, límites de ventana.** Se agrupa como Lighthouse: se ordenan los cambios por `startTime`, se ignoran los `hadRecentInput`, y un cambio abre ventana nueva si el hueco con el anterior supera 1 000 ms o si supera 5 000 ms desde el primer cambio de la ventana. La spec escribe «≤» en ambos límites (el hueco de exactamente 1 000 ms y la ventana de exactamente 5 000 ms siguen en la misma ventana). Lighthouse compara con «<». Pendiente: elegir «≤» (texto de esta spec) o «<» (Lighthouse) en el límite exacto.
4. **TBT, recorte.** Cada tarea larga se recorta a `[FCP, cierre de la ventana]` y se le restan 50 ms del solapamiento resultante, como hace Lighthouse al recortar en el TTI. Sin FCP dentro de la ventana, el TBT sale `null`. El valor no se redondea (el contrato admite decimales).
5. **Fail-closed.** Una entrada malformada (NaN, infinito, negativa, tipo incorrecto o instante desordenado en un campo obligatorio) anula la métrica completa, no solo esa entrada. Nunca se sustituye por un valor por defecto.
6. **Ausencias y casos vacíos.**
   - FCP: `null` sin entrada, con más de una o fuera de la ventana.
   - LCP: `null` sin candidato dentro de la ventana.
   - CLS: `0` sin cambios válidos (medido, no ausente).
   - TBT: `0` sin tareas largas (medido, no ausente).
   - TTFB: exactamente una entrada de navegación; con cero o varias, `null`.
   - Peso: `null` sin peticiones terminadas, porque el documento siempre debe contarse.
7. **Forma del agregador.** `computePublicAuditV2PerformanceMetrics` devuelve solo las seis métricas, cada una `number | null`. No deriva `status`, `score` ni `scoringVersion`; eso corresponde a las tareas 5 y 6.
8. **Contrato de core no importado.** `public-audit-performance-measurement-v1.ts` no se exporta desde el índice raíz de `@desarrolloseguro/core` ni desde su mapa `exports`, así que el worker define su propio tipo de salida con las mismas claves. Pendiente: exportarlo desde core (cambio pequeño) para que el worker compruebe la forma en compilación.
9. **Cotas.** El agregador no aplica las cotas del contrato (60 000 ms, 24 MiB, CLS ≤ 10). Esas cotas las aplica el parser de core al publicar. Pendiente: confirmar que el parser es el único punto de validación de cotas.

## Decisiones propias de la tarea 4 (pendientes de confirmar)

Propuestas del implementador de la tarea 4, no del usuario. Cada una queda abierta hasta que el desarrollador la apruebe o la cambie. Los cupos de P6 son los únicos valores fijados por la spec; los nuevos valores de la revisión pendiente no se han decidido.

1. **Tiempo límite, frontera.** Un perfil se excede solo si el tiempo transcurrido desde su inicio supera 60 000 ms. Exactamente 60 000 ms se admiten, igual que el consumo exacto en los topes de peticiones y bytes.
2. **Consumo admitido.** Un registro que no cabe no se suma. El perfil queda excedido con la dimensión de ese cupo, y los registros posteriores se rechazan. El consumo informado nunca supera su cupo.
3. **Orden de comprobación.** Primero el cupo del perfil y después el agregado de la etapa. Si ambos se agotan en el mismo registro, se informa la dimensión del perfil.
4. **Agregado de la etapa.** Peticiones y bytes de los dos perfiles juntos, con los valores de P6 (1 000 peticiones y 48 MiB). Con los valores por defecto no puede agotarse sin agotar antes un perfil. Si se configuran topes de etapa más bajos, el perfil que lo agota queda excedido por `stage_requests` o `stage_bytes`, y el otro perfil queda excedido en su siguiente registro.
5. **Sin tiempo límite de etapa.** P6 solo fija el tiempo límite por perfil. No hay tope de tiempo para la etapa completa.
6. **Tiempo inyectado.** El módulo no lee ningún reloj. El instante llega como argumento. Un instante no finito, anterior al inicio o anterior al último observado lanza error. `remainingTimeMs` permite al coordinador acotar la siguiente espera sin cambiar el estado.
7. **Entradas no válidas.** Lanzan `PublicAuditV2PerformanceBudgetInputError` con código cerrado y no cambian el estado. No se cuentan como exceso. El coordinador (tarea 7) debería traducirlas a `not_measured_failed`; esa traducción no está decidida.
8. **Exceso y estado.** Solo el exceso de cupo produce `not_measured_budget`. Cualquier otro fallo de medición corresponde a `not_measured_failed`.
9. **Cargas de confirmación.** El módulo no tiene excepción para las cargas de confirmación de accesibilidad: cuentan contra el mismo cupo del perfil. Que no fallen por presupuesto depende de la revisión de los valores, no de una bandera de exención. Pendiente de decidir.
10. **Independencia.** El módulo no importa ni comparte estado con `public-audit-v2-cookieless-aux-budget.ts` ni con el presupuesto principal de la observación. Sigue su patrón, sin acoplarse a él.

## Decisiones de la tarea 5 (confirmadas por el desarrollador, 2026-12-19)

Estas decisiones de la tarea 5 fueron propuestas por el agente y confirmadas por el desarrollador el 2026-12-19 («confirmo»). Son vinculantes para la puntuación versionada.

1. **Reutilización sin copia.** `scorePublicAuditPerformanceV1` llama a `scoreScanPerformance` de `scan-performance-score.ts` (sin cambios, V1 intacta). No hay constantes duplicadas. La prueba de paridad compara ambas funciones en rejilla de límites, ceros y extremos. Una prueba golden fija además los puntos de referencia de P8.
2. **Métrica ausente o inválida.** Si cualquier métrica es `null`, no finita o negativa, la puntuación es `null`. No se calcula con las métricas restantes ni se sustituye por un valor por defecto. Coincide con el comportamiento de V1 y con `score: null` de las filas `not_measured_*` (P7).
3. **Escritorio con los mismos umbrales.** Decisión del desarrollador (pregunta 5 cerrada). El perfil no altera la función: el llamador decide si puntúa según el estado de la medición.
4. **Exportación.** El contrato `public-audit-performance-measurement-v1` y la función nueva se exportan por el índice de core y por el mapa `exports` de `package.json`. El worker no importa aún el tipo; eso va con la integración (tarea 7).

## Decisiones propias de la tarea 6 (pendientes de confirmar)

Propuestas del implementador de la tarea 6, no del usuario. Cada una queda abierta hasta que el desarrollador la apruebe o la cambie. Las decisiones del usuario de 2026-12-19 (ventana de 5 s y valores de P1) no aparecen aquí.

1. **Tiempo límite como fallo.** Al agotarse el tiempo del perfil (60 s) el resultado es `not_measured_failed` con `failureCode: time_limit`, no `not_measured_budget`. Sigue el criterio 4 de esta spec. La tarea 4 incluye el tiempo entre sus dimensiones de cupo; si se prefiere tratarlo como cupo, cambia una línea del colector.
2. **Cierre del contexto.** Siempre se cierra en `finally`. Si el cierre falla, la medición se invalida con `context_close_failed`, aunque las métricas estuvieran completas.
3. **Peso transferido.** Cabeceras más cuerpo de cada petición terminada (`request.sizes()`), como el cupo. Cuenta todas las peticiones terminadas hasta la lectura de la captura, incluidas las posteriores al `load` dentro de la ventana de 5 s. Las peticiones que llegan después de la ventana no entran en las métricas de tiempo, pero sí en el consumo.
4. **Cupo de peticiones.** La puerta de peticiones (la misma de V2) usa el cupo del perfil en modo auxiliar. El contador principal de la observación no cambia, igual que con las cargas auxiliares de cookies.
5. **Espera de la ventana.** Se espera 5 s desde que `page.goto` (`load`) resuelve, no desde el `loadEventEnd` exacto. La diferencia son milisegundos. Si el perfil no tiene tiempo para la ventana completa, falla con `time_limit`; no se mide a medias.
6. **Captura incompleta.** Si falta un tipo de observador (`observer_unsupported`), hay un número de entradas de navegación distinto de uno (`navigation_entry_count`) o un campo tiene tipo incorrecto (`entry_field_malformed`), el resultado es `capture_malformed` con el motivo. Ningún valor vacío se convierte en 0.
7. **Métrica sin valor.** Si cualquier métrica queda en `null`, el resultado es `not_measured_failed` con `incomplete_metrics` y la lista de métricas que faltan. No se publica un perfil parcial como `measured` (P5).
8. **Densidad de píxeles del móvil.** El perfil no fija `deviceScaleFactor`; Playwright usa 1. Lighthouse usa otro valor en su emulación móvil. Pendiente decidir si se iguala.
9. **Unidades de limitación.** kbps se convierten a bytes por segundo con 1 kbps = 1 024 bit/s (convención de Lighthouse), como exige CDP.
10. **Proxy de egreso.** El navegador del colector sale solo por el proxy de egreso (`<-loopback>`), igual que la observación V2. Un proxy no válido impide lanzar el navegador.
11. **Sin `observedAt`.** El colector no fija el instante de la medición de P7; lo añadirá la integración (tarea 7) con su reloj.
12. **Errores de reloj.** Un reloj inyectado que retrocede lanza `PublicAuditV2PerformanceBudgetInputError`. Es un error de programación y no un dato de la página; no se convierte en resultado.
13. **Fixture de prueba.** El recurso pesado del fixture es un script y no una imagen: Chromium cancela la descarga de una imagen que no decodifica, y así el peso medido sería parcial.

## Decisiones propias de la tarea 7a (pendientes de confirmar)

Propuestas del implementador de la tarea 7a, no del usuario. Cada una queda abierta hasta que el desarrollador la apruebe o la cambie.

**Bloqueo resuelto: validación con el parser de core (opción a, decisión del orquestador).** El parser no estaba en el índice raíz de `@desarrolloseguro/core` ni en su mapa `exports`. Se exportan ahora `parsePublicAuditPerformanceMeasurementV1` y `parsePublicAuditPerformanceMeasurementsV1` desde `core/src/index.ts` y con la entrada `./public-audit-performance-measurement-parser-v1` en `core/package.json`, con una prueba de que el export existe. Las specs de la etapa pasan cada fila y el conjunto de dos por el parser, con referencias de evidencia UUID de prueba. El mapeo de producción no valida en tiempo de ejecución: la validación queda en las pruebas hasta la tarea 7b, que publica en el informe.

1. **Perfiles en serie.** Móvil y después escritorio, no en paralelo, para que la limitación de uno no altere la medición del otro.
2. **Orden de filas.** Móvil y escritorio, el orden de `PERFORMANCE_BUDGET_PROFILES` (igual que `PUBLIC_AUDIT_PERFORMANCE_PROFILES_V1`).
3. **Error de entrada del presupuesto.** Se convierte en `not_measured_failed` con diagnóstico `budget_input_invalid` y el código cerrado del error. Cierra en el worker la pregunta que dejó la tarea 4 (punto 7) para el coordinador.
4. **Error inesperado del colector.** Cualquier otro error que escape del colector se convierte en `not_measured_failed` con diagnóstico `collector_threw`, sin mensaje, URL ni valores de la página. No se sustituye por valores por defecto.
5. **Medición sin puntuación.** Si `scorePublicAuditPerformanceV1` no puede puntuar una medición `measured`, la fila sale `not_measured_failed` con métricas y puntuación `null`, y el diagnóstico es `score_unavailable`.
6. **Reloj y observación inyectados.** `now` alimenta los presupuestos y el colector. `observedAt` se pide una vez por perfil, después de su medición, y `evidenceRef` llega por perfil desde quien llama. Los errores de `observedAt` y del mapeo no se capturan: son errores de programación del llamador y se propagan. El worker no valida el formato UUID de `evidenceRef`; eso lo hará el parser (ver bloqueo).
7. **Cupos.** `createPerformanceBudgetLimits` se evalúa al inicio de la etapa. Una configuración no válida lanza antes de medir y no llama al colector. Los valores por defecto siguen siendo los de P6, pendientes de la revisión del presupuesto.
8. **Diagnóstico seguro.** Un diagnóstico por perfil con códigos cerrados, cifras de consumo y los códigos del colector (`failureCode`, `errorClass`, `captureIssue`, `missingMetrics`). No contiene mensajes de error. Se expone también el consumo agregado de la etapa (`stageUsage`).
9. **Colector inyectable.** El orquestador acepta `collectProfile` para pruebas; por defecto usa el colector real. Es una dependencia para dobles, no una opción de producto.

## Decisiones propias de la tarea 7b (pendientes de confirmar)

Propuestas del implementador de la tarea 7b, no del usuario. Cada una queda abierta hasta que el desarrollador la apruebe o la cambie.

1. **Ejecución aparte.** La etapa de rendimiento es una ejecución V2 independiente en el coordinador (entrada `performance: true`, con su propio proxy de egreso, su red efímera y su contenedor), no parte de la observación de consentimiento. Motivo: el proxy cuenta los bytes de toda la ejecución y la observación tiene un tope de 64 MiB, mientras que la etapa tiene 48 MiB propios; además, los tiempos de ambas no se suman en un mismo `docker exec`. No hay bandera propia en el coordinador (igual que la lectura LI): la decide el worker.
2. **Independencia del resultado de la observación.** La etapa se pide después de la observación aunque esta haya fallado, y sus filas se publican en el informe de red. Solo se omite si la red base no se midió.
3. **Evidencia publicada nueva (cambio de contrato compartido).** Para que `evidenceRef` exista en la evidencia publicada se añade el tipo `performance_measurement` a la unión de evidencia de core (V1 y V2 comparten el parser). Campos: `profile` y `status`; fase `before_consent`; sin URL, valores ni hostname. Pregunta abierta: aprobar el tipo, o elegir otra forma de referenciar la evidencia.
4. **Presupuesto de bytes del proxy de la ejecución.** Tope exacto del agregado de la etapa (48 MiB). El conteo del proxy incluye el solapamiento de TLS, así que un sitio muy pesado puede agotarlo; el resultado sería `not_measured_failed` de los dos perfiles, sin afectar al resto. Pendiente: aceptar ese tope o darle un margen.
5. **Validación del presupuesto en el ejecutor.** Una entrada `performance` exige exactamente el presupuesto de la etapa (1 000 peticiones y 48 MiB); cualquier otro valor responde `budget_unsupported`. El `timeoutMs` de la entrada se valida, pero la etapa no lo usa (su tiempo límite por perfil es de 60 s).
6. **Cualquier fallo es `not_measured_failed`.** Fallo de lanzamiento del navegador, de la etapa, del cierre o de la ejecución Docker, y filas que no cumplen el contrato, producen dos filas `not_measured_failed` sin valores ni puntuación. El procesador valida las filas con `parsePublicAuditPerformanceMeasurementsV1` y el ensamblado vuelve a validarlas frente a la evidencia del informe. Ningún fallo rompe el análisis.
7. **Diagnósticos solo en el registro (PERFLOG, 2026-12-25).** La salida de una ejecución de rendimiento solo contiene las filas. Cada perfil fallido o parcial deja una línea `public_audit_v2_performance_profile` en el stderr del ejecutor, y el coordinador la valida y la reenvía a su registro con `requestId` y `jobId`: `profile`, `code`, `failureCode`, `errorClass`, `budgetDimension`, `elapsedMs` y `limitMs` (límite de tiempo del perfil, 65 000). Si falla la ejecución entera en el coordinador y el ejecutor no escribió la línea, el coordinador la escribe con `code: run_failed`, la causa en `failureCode`, y el tiempo y límite del contenedor (245 000). Sin dominio, URL, mensajes ni valores de la página. Un coordinador inalcanzable desde el worker no deja línea de perfil.

   **Ampliación PERFCAUSA (2026-12-25, mac/tiempos).** Todos los caminos que acaban en `not_measured_failed` dejan un código cerrado: (1) colector, con `failureCode` (`invalid_target`, `session_open_failed`, `throttling_failed`, `navigation_failed`, `time_limit`, `capture_failed`, `capture_malformed`, `byte_count_failed`, `incomplete_metrics`, `context_close_failed`); (2) excepción que escapa del colector o del presupuesto (`collector_threw`, ahora con `errorClass`); (3) medición sin puntuación (`score_unavailable`); (4) fallo de la ejecución entera en el ejecutor (`run_failed`) o en el coordinador (`run_failed` con la causa en `failureCode`); (5) fallo de la etapa vista desde el worker (sin llegada de filas o filas fuera de contrato): línea `public_audit_v2_performance_stage_failed` con `code` (`measure_failed` o `rows_invalid`), `errorClass` y `jobId`. La línea de perfil lleva además `captureIssue` y `missingMetrics` (vocabularios cerrados), `requests` y `receivedBytes` (cifras de consumo, `null` si no se conocen) y `limitMs` es el del perfil (100 000 en móvil, 65 000 en escritorio). Criterio de aceptación: ninguna línea contiene dominio, URL, mensaje ni valores de la página.
8. **Instante y ventana.** `observedAt` lo fija el reloj del ejecutor en el momento de cada perfil. La ventana del informe se extiende hasta la última lectura de rendimiento, igual que con la lectura posterior al rechazo; el parser público lo comprueba.
9. **Bandera de producción.** `:-true` en el worker de `compose.production.yaml`, como pidió el desarrollador. Con `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED=false` no se ejecuta nada.

**Web (resuelto por decisión del orquestador).** El tipo `performance_measurement` tiene etiqueta provisional («Medición de rendimiento (provisional)») y sujeto por perfil y estado, sin `hostname`, en `apps/desarrollo-seguro/web/src/public-audit-v2/report/public-audit-report-copy.ts`, con prueba en `public-audit-report-performance-evidence.spec.tsx`. Solo eso: la presentación del bloque de rendimiento llega con el rediseño. Comprobaciones de web: `tsc --noEmit` solo deja el error previo de `lighthouse-fixtures.spec.ts` (módulo no encontrado; lo corrige otro PR); `vitest run` 467 pruebas OK, con ese mismo fichero fallando por la misma causa; `eslint src e2e --max-warnings=0` OK.

**V1 (comprobado).** `parsePublicAuditPublishedReportV1` usa el mismo parser de evidencia que V2 (`public-audit-published-report-evidence-v1.ts`). El tipo nuevo es aditivo: el parser V1 lo acepta, pero ningún código V1 lo emite, y los informes V1 existentes siguen parseando (`public-audit-published-report-v1.spec.ts` en verde). No hay consumidor V1 que haga exhaustivo el tipo.

## Criterios de aceptación

1. Con la bandera apagada no se crea ningún contexto de rendimiento y el informe V2 es idéntico al actual.
2. Cada perfil usa su propio contexto. El móvil aplica la limitación de P1 antes de navegar (verificable en la sesión CDP); el escritorio no aplica limitación.
3. Agotar el presupuesto de un perfil produce `not_measured_budget` solo para ese perfil; el otro perfil conserva su medición.
4. Un fallo, o un tiempo límite sin FCP, LCP y CLS observados, produce `not_measured_failed`; con ellos, el corte por tiempo produce `measured_partial` (P5 bis). El informe se publica sin ese valor y nunca reutiliza una medición anterior.
5. Las métricas de P4 se calculan en un módulo puro con entradas sintéticas (pruebas de módulo). Una prueba Chromium con una página de fixture con un desplazamiento de diseño y una tarea larga conocidas comprueba CLS y TBT dentro de la tolerancia definida.
6. La puntuación usa `scoreScanPerformance` sin cambios. Una prueba de paridad confirma que los mismos valores dan la misma puntuación que en V1.
7. Ningún archivo del árbol de la etapa V2 importa `lighthouse` ni `puppeteer-core`. Una comprobación estática lo verifica en el CI.
8. No se publica ninguna métrica sin perfil, perfil de limitación y estado. Un parser rechaza campos extra y URL de subrecursos.
9. La etapa no ejecuta ninguna pulsación ni navegación de consentimiento (prueba con el colector).
10. Integración: con la bandera encendida en el laboratorio local, el recorrido V2 completo termina con dos filas `performance_measurement` (móvil y escritorio) y con el estado de cada una. Con la bandera apagada, el resultado coincide con el recorrido sin la etapa.
11. La puerta de Lighthouse del CI (mínimo 96 en `/app/` y `/app/v2/`) no cambia. La etapa no añade ninguna comparación automática.

## Troceo propuesto

Cada tarea es un cambio revisable por separado. Ninguna se implementa sin que el desarrollador indique cuál abordar.

1. **Spec (este documento).** Pendiente de aprobación.
2. **Contrato de salida.** Tipos de `performance_measurement`, estados, parser y pruebas de contrato en core. Depende de 1. **Implementada en core** (contrato de salida v1, campo opcional `performanceMeasurements` del informe V2, sin efecto con el campo ausente).
3. **Métricas puras.** Cálculo de FCP, LCP, CLS, TBT, TTFB y peso desde entradas de observador, con pruebas de módulo. Depende de 1. Puede ejecutarse en paralelo con 4 y 5. **Implementada en el worker** (`apps/desarrollo-seguro/worker/src/public-audit-v2-performance-metrics-*.ts`, con `computePublicAuditV2PerformanceMetrics` como agregador; 47 pruebas de módulo, sin navegador). Decisiones propias, pendientes de confirmar: ver «Decisiones propias de la tarea 3».
4. **Presupuesto de la etapa.** Cupos por perfil, agregado y tiempo límite, con el patrón de las auxiliares de cookies. Depende de 1. Puede ejecutarse en paralelo con 3 y 5. **Implementada en el worker** (`apps/desarrollo-seguro/worker/src/public-audit-v2-performance-budget-*.ts`: tipos, límites, contador, perfil, etapa y evaluación; módulo puro sin reloj ni efectos, con pruebas de módulo). Decisiones propias, pendientes de confirmar: ver «Decisiones propias de la tarea 4».
5. **Puntuación versionada.** Etiqueta `scan-performance-v1` y prueba de paridad con V1. Depende de 1. Puede ejecutarse en paralelo con 3 y 4. **Implementada en core** (`public-audit-performance-score-v1.ts`, `scorePublicAuditPerformanceV1`, delega en `scoreScanPerformance` sin cambios; prueba de paridad en rejilla y prueba de exports). Decisiones de la tarea 5 confirmadas por el desarrollador (2026-12-19): ver «Decisiones de la tarea 5».
6. **Colector de navegador.** Contexto por perfil, limitación CDP, observadores y prueba Chromium con fixture. Depende de 2, 3 y 4. **Implementada en el worker** (`apps/desarrollo-seguro/worker/src/public-audit-v2-performance-collector-*.ts`: perfiles como datos, limitación CDP inyectable, mapeo de la captura, sesión Playwright y colector de una medición con resultado tipado; 32 pruebas de módulo con dobles y 3 pruebas Chromium con fixture en loopback). Decisiones propias, pendientes de confirmar: ver «Decisiones propias de la tarea 6». No integrado con el coordinador, el informe ni la bandera (tarea 7).
7. **Integración.** Conexión tras la bandera, coordinador y publicación en el informe. Depende de 2, 5 y 6. La parte de dimensiones depende de la spec de puntuación.
   - **7a. Orquestación pura.** Mapeo de resultado de perfil a fila `performance_measurement`, orquestador de la etapa (dos perfiles, presupuesto de etapa abierto una vez, reloj y colector inyectables) y diagnóstico seguro por etapa. **Implementada en el worker** (`apps/desarrollo-seguro/worker/src/public-audit-v2-performance-stage*.ts`, con pruebas de módulo y dobles del colector). Sin cableado. Salida validada con el parser de core en las pruebas (bloqueo resuelto, ver «Decisiones propias de la tarea 7a»). Decisiones propias, pendientes de confirmar: ver esa sección.
   - **7b. Cableado.** Coordinador, informe, flujo del navegador, bandera y compose. **Implementada** (ver «Decisiones propias de la tarea 7b»): bandera `DS_PUBLIC_AUDIT_V2_BROWSER_PERFORMANCE_ENABLED` (worker, `:-true` en `compose.production.yaml` por decisión del desarrollador), ejecución aparte en el coordinador, filas en `performanceMeasurements` con evidencia `performance_measurement`. La nota y las dimensiones no cambian.
8. **Documentación para personas y limpieza.** Actualización de `doc/` y de `wanna-bes.md` solo con lo implementado. Depende de 7.

## Preguntas abiertas

Preguntas reales que la entrevista no resuelve. Cada una indica qué tarea bloquea.

1. **Cerrada (2026-12-19): TBT sin TTI.** La ventana de TBT termina al cierre de la ventana de P3 (5 s tras `load`). Es una aproximación propia, porque la API del navegador no expone TTI; se documenta en el código de la tarea 3.
2. **Cerrada (2026-12-19): ventana de 5 s.** Decisión del desarrollador: se aprueba P3 (hasta 5 s tras `load`). Aplicada en la tarea 6.
3. **Cerrada (2026-12-19): valores de limitación.** Decisión del desarrollador: se aprueban los valores de referencia de P1 para móvil (RTT 150 ms, 1 638,4 kbps de descarga, 750 kbps de subida, CPU ×4, viewport 412 × 823) y escritorio sin limitación con viewport 1350 × 940. Aplicada en la tarea 6.
4. **Cerrada (2026-12-19): peso transferido.** Se usan los bytes realmente recibidos (cabeceras y cuerpo), los mismos que cuenta el cupo, no `transferSize`. Implementado en la tarea 3.
5. **Cerrada (2026-12-19): umbrales en escritorio.** Se usan los mismos umbrales y ponderaciones de la V1 también para escritorio, con la etiqueta `scan-performance-v1`. Implementado en la tarea 5.
6. **Contraste con Lighthouse.** La puerta del CI mide `/app/` y `/app/v2/`, no los dominios auditados. ¿El contraste manual de la decisión 8 se hace sobre páginas de laboratorio con fixtures? Afecta a la aceptación 11.
7. **Momento de la medición.** ¿Se mide la carga inicial sin interacción (P3) aunque el sitio muestre un banner de consentimiento? Confirmar que la etapa mide la página tal como carga.
8. **Peso de la puntuación.** El «excesivamente bajo» de la decisión 5 y el umbral de la decisión 6 se tratan en la spec de dimensiones; aquí solo se confirma que P8 no cambia la ponderación.
9. **Tipo de evidencia (tarea 7b).** ¿Se aprueba el tipo `performance_measurement` de evidencia (decisión 3 de la tarea 7b)? La etiqueta web es provisional hasta el rediseño.

## Pendiente fuera de esta spec

- Quitar `lighthouse` y `puppeteer-core` del worker al retirar la V1. El desarrollador pidió anotarlo en `wanna-bes.md` junto a la retirada de la V1; no se modifica aquí.
