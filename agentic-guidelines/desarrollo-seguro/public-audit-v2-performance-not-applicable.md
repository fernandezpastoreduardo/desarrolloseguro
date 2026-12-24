# V2/V3: rendimiento «No aplica» por perfil

Estado: **especificación, sin implementar.** Ninguna pieza de esta spec se implementa hasta que el desarrollador indique cuál abordar (norma 17 de `AGENTS.md`). Lo que no está decidido se marca **«sin decidir»** y no debe implementarse con un valor inventado.

Origen: pendiente registrado en la sección «Nota final» de [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md) («Limitación (pendiente de tarea aparte)»). Fuentes: decisión 7 y reglas de «Nota final», «Cobertura» y «Completitud» de esa spec; perfiles, estados y filas de [`public-audit-v2-performance-lab.md`](public-audit-v2-performance-lab.md) (P5, P7); dictamen 29 §C (texto «No aplica a este sitio o servicio.», solo si la dimensión no corresponde); dictamen 30 (renormalización: «no aplica» sale del numerador y del denominador, sin provisionalidad; no se sustituye un perfil por el otro).

## 1. Problema

Hoy los dos perfiles de rendimiento (móvil y escritorio) se tratan siempre como correspondientes al sitio. Si uno no corresponde al servicio, su falta de medición vuelve la nota provisional y muestra el aviso de medición ausente, aunque no falte nada que medir.

Se quiere poder marcar un perfil como «No aplica», con efecto propio y sin provisionalidad.

Distinción obligatoria:

- **«No evaluada»** (`not_measured_budget`, `not_measured_failed`): la medición no se pudo hacer por cupo o por fallo de nuestra aplicación. Sigue siendo provisional. Nunca se etiqueta como «No aplica».
- **«No aplica»**: la medición no corresponde a este sitio o servicio. Sale de la nota sin provisionalidad.

Regla ya vigente para dimensiones (spec de dimensiones, «Nota final»): «no aplica» se excluye de la media, cuenta como evaluada en la cobertura y no vuelve la evaluación parcial. Esta spec solo decide cómo se aplica a nivel de perfil.

## 2. Contrato persistido

2.1. **Campo nuevo, opcional y aditivo** en cada fila `performance_measurement` (una por perfil, P7). Propuesta: `applicability?: "applicable" | "not_applicable"`. Ausente equivale a `applicable`, que es el comportamiento actual.

2.2. **No se añade `not_applicable` al enum de `status`.** Un parser desplegado que valide el enum rechazaría el informe, y mezclaría «no corresponde» con «no medido». Descartado.

2.3. **Forma de la fila «No aplica»** (**sin decidir**). Opciones:

- (a) Fila con `applicability: "not_applicable"`, sin métricas ni `score`, y `status` ausente. Requiere que el parser acepte una fila sin `status`, lo que cambia la forma actual, aunque de forma aditiva para las filas antiguas.
- (b) Fila con `applicability: "not_applicable"` y `status: "measured"` sin valores. Descartada: contradice P5 («una medición sin valores completos no se publica como `measured`»).
- (c) No emitir la fila del perfil. Descartada: P7 exige exactamente dos filas y el parser antiguo rechazaría la ausencia.

  Recomendación no vinculante: (a).

2.4. **Versión de metodología.** `scoreV3.methodologyVersion` ya existe (`public-audit-score-v3-methodology-v2`, campo opcional y aditivo). **Sin decidir:** si los informes que usen `applicability: "not_applicable"` llevan una versión nueva (propuesta: `public-audit-score-v3-methodology-v3`). Los informes guardados conservan su versión y no se recalculan (decisión 5 de la spec de dimensiones).

2.5. **Informes antiguos.** Sin la clave, la fila se lee igual que hoy. Ningún informe guardado cambia de nota ni de versión.

## 3. Bandera y orden de despliegue (mismo patrón que G)

3.1. **Bandera nueva** (nombre propuesto: `DS_PUBLIC_AUDIT_V2_PERFORMANCE_NOT_APPLICABLE_ENABLED`). **Sin decidir:** nombre definitivo. Valor por defecto `false` en el entorno y en `compose.production.yaml`. Cualquier valor distinto de `true`/`false` aborta el arranque, igual que la bandera de G.

3.2. **Bandera apagada.** El productor (worker) no emite `applicability`. Las respuestas solo llevan claves que admite el parser anterior.

3.3. **Orden de despliegue:**

1. Desplegar core (parser), API, web y worker con la bandera apagada. El parser nuevo acepta la clave opcional, pero nadie la produce.
2. Verificar que cada parser desplegado acepta la clave. El parser anterior rechaza claves desconocidas, así que ningún consumidor desplegado puede recibir `applicability` antes de este paso.
3. Encender la bandera en el productor y en la API.

3.4. **Reversión.** Apagar la bandera deja de emitir la clave. **Sin decidir:** qué muestra la API para un informe guardado con `applicability` cuando la bandera está apagada. Opciones: (a) omitir la clave en la respuesta; la nota guardada ya se calculó sin ese perfil, pero el texto de medición ausente podría aparecer mal; (b) no servir ese informe hasta reactivar la bandera. Recomendación: (a) con la presentación de «No aplica» también apagada.

Pasos operativos en `doc/public-audit-v2-operations-and-privacy.md` (tabla de banderas), que se actualiza en el mismo commit que el código correspondiente.

## 4. Efecto en la nota

Aplica solo a la dimensión de rendimiento, que es la media redondeada de móvil y escritorio (spec de dimensiones, «Dimensiones»).

| Situación | Efecto propuesto | Estado |
|---|---|---|
| Ambos perfiles `applicable` y medidos | Sin cambio: media de los dos. | Vigente |
| Ambos aplicables, uno no medido (`not_measured_*`) | Sin cambio: dimensión `null`, nota provisional. | Vigente |
| Un perfil `not_applicable`, el otro medido | Perfil `not_applicable` fuera del denominador, sin provisionalidad y sin sustituirlo por el otro (opción B, dictamen 34). | Decidido (dictamen 34) |
| Ambos `not_applicable` | Dimensión `null` y excluida como «no aplica». La nota sale de las demás dimensiones. Si ninguna queda, `null` con `no_evaluable_dimensions` (ya existe). | Propuesta |

Opciones para un perfil `not_applicable` con el otro medido:

- **A.** La dimensión toma la puntuación del perfil medido, sin provisionalidad. Contradice el dictamen 30 («no se sustituye por el otro»). Requiere decisión del desarrollador y dictamen del abogado.
- **B. Decidida por el abogado (dictamen 34, prevalece según la norma 32).** El perfil no aplicable queda fuera del denominador, sin provisionalidad y sin sustituirlo por el otro. Si el perfil sí corresponde y no se midió, se rotula «No evaluada» y la nota es provisional.
- **C.** La dimensión toma la puntuación del perfil medido, pero la nota queda provisional. Mantiene la provisionalidad sin una medición que falte.

Renormalización (derivada de la regla vigente; **sin decidir** si se confirma): si la dimensión de rendimiento sale de la nota, los pesos de privacidad y cumplimiento legal se renormalizan con la tabla base, sin el tramo de rendimiento bajo (40/40/20 no aplica). Esto es una consecuencia de la opción B, no una decisión separada.

Otros efectos sin cambio: topes sobre la nota final; cobertura (un perfil `not_applicable` cuenta como evaluado, por lo que no reduce la cobertura); completitud (`not_applicable` no vuelve la evaluación `parcial`); estados `not_measured_*` (siguen provisionales como hoy).

Rankings: solo una nota no provisional entra en `isPublishedScoreRankingEligibleV2`. **Sin decidir:** si un sitio con un perfil `not_applicable` entra en rankings.

## 5. Literales

5.1. **Medición ausente.** Con ambos perfiles aplicables y uno no medido, el aviso actual no cambia. Con un perfil `not_applicable`, el aviso «falta una medición de rendimiento» **no** se muestra, porque nada falta.

5.2. **Texto del perfil no aplicable (dictamen 34, aprobado literal):** «No aplica a este sitio o servicio. Este perfil no forma parte de la evaluación correspondiente.»

5.2 bis. **Perfil que corresponde y no se midió:** se rotula «No evaluada» y la nota es provisional, con el texto de medición ausente de la sección 5.1.

5.3. **Explicativo de partes.** Si la nota es no provisional y la dimensión de rendimiento sale como «no aplica», aplica el texto del dictamen 30. El del dictamen 29 se conserva solo para «no evaluada», como hoy. **Sin decidir:** confirmación del abogado.

## 6. Perfiles

Los perfiles son móvil y escritorio (P1 y P2 de la spec de laboratorio). Hoy ambos se tratan como correspondientes.

**Criterio para declarar un perfil «No aplica»: sin decidir.** Opciones:

1. **Nunca.** Es el estado actual. El campo existe pero no se produce.
2. **Por tipo de servicio**, con una lista cerrada y versionada decidida por el desarrollador y revisada por el abogado. Es la opción más controlable.
3. **Por detección automática** (por ejemplo, un sitio que no cambia en móvil). No recomendada: la medición no puede decidir su propia aplicabilidad, y ocultaría un peor resultado en un perfil que sí corresponde.

## 7. Criterios de aceptación

1. Con la bandera apagada, la salida (JSON y nota) de los fixtures golden es idéntica a la actual.
2. Un informe guardado sin `applicability` se lee y se puntúa igual. No se recalcula ninguna nota ni versión.
3. Ningún parser desplegado recibe la clave con la bandera apagada, y los desplegados la aceptan antes de encenderla.
4. Un perfil `not_applicable` produce el efecto de la opción decidida en la sección 4. Con ambos `not_applicable`, la nota es la decidida.
5. Un `not_measured_*` nunca se presenta como «No aplica» ni deja de ser provisional.
6. Sin cambios en pesos, topes ni cobertura de dimensiones distintas de rendimiento.
7. La spec, la tabla de banderas en `doc/public-audit-v2-operations-and-privacy.md` y el código se actualizan en el mismo commit que la pieza afectada (norma 34).

## 8. Tests previstos

Empezar por la prueba roja (debe fallar antes de tocar el código).

- **core, parser de la fila de rendimiento:** acepta `applicability` ausente, `applicable` y `not_applicable` con la forma decidida en 2.3; rechaza valores desconocidos y claves extra.
- **core, `public-audit-performance-dimension-v3.spec.ts`:** ambos medidos; uno `not_applicable`; ambos `not_applicable`; uno `not_measured_*` (provisional).
- **core, `public-audit-dimension-scores-v3.spec.ts` y worker, `public-audit-v2-score-v3-adapter.spec.ts`:** `not_applicable` sale del numerador y del denominador; cuenta como evaluada en la cobertura; no vuelve la evaluación parcial.
- **worker, `public-audit-v2-score-v3-source.spec.ts` y `public-audit-v2-score-v3-publication.spec.ts`:** bandera apagada reproduce el golden `public-audit-v2-score-v3-dimensions-off-golden.json`; encendida, la clave está presente.
- **api, `public-audit-v2-read.service.spec.ts`:** ampliar el bloque de la bandera con el caso `applicability` (opción 3.4 decidida).
- **web, presentador de rendimiento:** el aviso de medición ausente no aparece con un perfil `not_applicable`; el literal de 5.2 solo cuando esté aprobado.
- **integración:** recorrido V2 completo con un perfil `not_applicable` (fixture) hasta el resultado final publicado, con la nota decidida.
- **Compatibilidad:** los informes antiguos del fixture se leen y puntúan igual.

## 9. Tareas pequeñas propuestas (norma 17)

Ninguna se empieza sin que el desarrollador indique cuál abordar. El orden lo elige el agente según la norma 33, con una línea de motivo.

- **NA-1. Decisiones.** Criterio de perfil, opción de nota, forma de la fila, versión, texto, rankings y nombre de bandera. Sin código. Depende del desarrollador y del abogado.
- **NA-2. Parser en core.** Clave opcional y aditiva, con pruebas de módulo. Sin productor.
- **NA-3. Cálculo de la dimensión de rendimiento** con perfiles `not_applicable`, con pruebas de módulo. Sin cablear.
- **NA-4. Cableado detrás de la bandera apagada** en worker, API y web, con el orden de despliegue de la sección 3. Depende de NA-2 y NA-3.
- **NA-5. Encendido de la bandera** tras la verificación post-despliegue. Operativo. Depende de NA-4.

## 10. Preguntas

**Para el desarrollador:**

1. ¿Qué criterio declara un perfil «No aplica» (sección 6)? Sigue sin decidir: el dictamen 34 no lo indica.
2. ¿Qué renormalización confirma (sección 4)? La opción B ya está decidida por el dictamen 34.
3. ¿Qué forma de fila (2.3)?
4. ¿Hay nueva versión de metodología (2.4)?
5. ¿Un sitio con un perfil «No aplica» entra en rankings?
6. ¿Nombre definitivo y valor por defecto de la bandera (3.1)?
7. ¿Qué muestra la API para un informe con `applicability` cuando la bandera está apagada (3.4)?

**Para el abogado:**

1. Resuelto por el dictamen 34: perfil no aplicable fuera del denominador, sin provisionalidad, sin sustituirlo por el otro (opción B).
2. Resuelto por el dictamen 34: literal del perfil no aplicable (5.2).
3. ¿Cambia el explicativo del dictamen 30 si un perfil sale como «no aplica» (5.3)?
4. Si el criterio es por tipo de servicio (opción 2 de la sección 6), ¿qué base jurídica y qué revisión exige?
