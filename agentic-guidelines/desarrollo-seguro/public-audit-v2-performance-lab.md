# V2: laboratorio de rendimiento propio

Estado: **especificación; tarea 2 (contrato de salida) implementada en core, resto sin implementar** (2026-12-19). El resto de piezas se abordan por orden elegido por el agente según la norma 33 de `AGENTS.md`, con tareas pequeñas (norma 17). Las propuestas marcadas como «PROPUESTA, pendiente de aprobación» no son decisiones.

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

**P6. Presupuesto de la etapa.** Patrón de `COOKIELESS_AUX_*`, con cupos propios por perfil:

- Por perfil: 500 peticiones y 24 MiB recibidos (el dato medido de una carga real ronda 225 a 300 peticiones).
- Agregado de la etapa: 1.000 peticiones y 48 MiB para los dos perfiles juntos.
- Tiempo límite duro por perfil: 60 s desde el inicio del perfil.

**Revisión pendiente del presupuesto (2026-12-19).** La spec de accesibilidad ([`public-audit-v2-accessibility.md`](public-audit-v2-accessibility.md)) añade cargas de confirmación dentro de esta etapa: dos por perfil y una tercera si hace falta. Esas cargas no pueden fallar por presupuesto, y el desarrollador autoriza ampliar el presupuesto de la etapa. Con ello la etapa pasa de 2 cargas a 4 (6 en el peor caso). **Los cupos de P6 deben revisarse y ampliarse para cubrir esas cargas.** Los valores de esta spec no se han cambiado; el nuevo presupuesto queda pendiente de decisión.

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

## Criterios de aceptación

1. Con la bandera apagada no se crea ningún contexto de rendimiento y el informe V2 es idéntico al actual.
2. Cada perfil usa su propio contexto. El móvil aplica la limitación de P1 antes de navegar (verificable en la sesión CDP); el escritorio no aplica limitación.
3. Agotar el presupuesto de un perfil produce `not_measured_budget` solo para ese perfil; el otro perfil conserva su medición.
4. Un fallo o un tiempo límite produce `not_measured_failed`. El informe se publica sin ese valor y nunca reutiliza una medición anterior.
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
3. **Métricas puras.** Cálculo de FCP, LCP, CLS, TBT, TTFB y peso desde entradas de observador, con pruebas de módulo. Depende de 1. Puede ejecutarse en paralelo con 4 y 5.
4. **Presupuesto de la etapa.** Cupos por perfil, agregado y tiempo límite, con el patrón de las auxiliares de cookies. Depende de 1. Puede ejecutarse en paralelo con 3 y 5.
5. **Puntuación versionada.** Etiqueta `scan-performance-v1` y prueba de paridad con V1. Depende de 1. Puede ejecutarse en paralelo con 3 y 4.
6. **Colector de navegador.** Contexto por perfil, limitación CDP, observadores y prueba Chromium con fixture. Depende de 2, 3 y 4.
7. **Integración.** Conexión tras la bandera, coordinador y publicación en el informe. Depende de 2, 5 y 6. La parte de dimensiones depende de la spec de puntuación.
8. **Documentación para personas y limpieza.** Actualización de `doc/` y de `wanna-bes.md` solo con lo implementado. Depende de 7.

## Preguntas abiertas

Preguntas reales que la entrevista no resuelve. Cada una indica qué tarea bloquea.

1. **TBT sin TTI.** La API del navegador no expone Time to Interactive. ¿La ventana de TBT termina en el cierre de la ventana de P3, o se usa otro criterio propio? Bloquea la tarea 3.
2. **Ventana de 5 s.** ¿Aprobar P3 o fijar otra duración tras `load`? Bloquea la tarea 6.
3. **Valores de limitación.** ¿Aprobar los valores de referencia de P1 o usar otros? Bloquea la tarea 6.
4. **Peso transferido.** ¿Se mide con los bytes recibidos que cuenta el cupo (cabeceras y cuerpo) o con `transferSize` de la navegación y de los recursos? Las dos cifras difieren, y la V1 no lo define. Bloquea la tarea 3.
5. **Umbrales en escritorio.** Los umbrales de la V1 son únicos. ¿Se usan también para escritorio o se fijan otros con versión propia? Bloquea la tarea 5.
6. **Contraste con Lighthouse.** La puerta del CI mide `/app/` y `/app/v2/`, no los dominios auditados. ¿El contraste manual de la decisión 8 se hace sobre páginas de laboratorio con fixtures? Afecta a la aceptación 11.
7. **Momento de la medición.** ¿Se mide la carga inicial sin interacción (P3) aunque el sitio muestre un banner de consentimiento? Confirmar que la etapa mide la página tal como carga.
8. **Peso de la puntuación.** El «excesivamente bajo» de la decisión 5 y el umbral de la decisión 6 se tratan en la spec de dimensiones; aquí solo se confirma que P8 no cambia la ponderación.

## Pendiente fuera de esta spec

- Quitar `lighthouse` y `puppeteer-core` del worker al retirar la V1. El desarrollador pidió anotarlo en `wanna-bes.md` junto a la retirada de la V1; no se modifica aquí.
