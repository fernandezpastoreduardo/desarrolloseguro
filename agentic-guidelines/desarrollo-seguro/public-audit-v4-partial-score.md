# Nota parcial V4: nueva versión de metodología detrás de bandera apagada (DIC40D)

Estado: **especificación.** Implementación en tres piezas: (a) módulo puro en core (`public-audit-rubric-v4-score.ts`, reglas de evidencia `public-audit-v4-evidence-rules.ts`, textos `public-audit-rubric-v4-copy.ts`); (b) bloque opcional `scoreV4` en el informe publicado, con lectores en core, API y web; (c) productor en el worker tras la bandera `DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED`, apagada por defecto y ausente de cualquier `compose` o configuración de despliegue. No se enciende sin aprobación expresa de la congelación de la versión.

Fuentes: dictamen 40 del abogado, sección A (2026-12-25), y dictamen 41 (2026-12-25), puntos 5 a 7 y secciones finales; ambos en `lote2/`. Prevalecen sobre decisiones previas (norma 32 de `AGENTS.md`). Los literales entre comillas son exactos.

Relación con la versión anterior: `public-audit-rubric-v3` (y su tabla 40/40/20) **se conserva sin cambios** para los informes ya publicados. Esta versión no la sustituye en código.

## 1. Versión, dimensiones y pesos

- Identificador: `public-audit-rubric-v4`. Es el `rubricVersion` **dentro del bloque `scoreV4`**; `rubric` y `score` del informe no cambian.
- Cuatro dimensiones: privacidad, cumplimiento legal, rendimiento y seguridad.
- Pesos **fijos**: privacidad 35, cumplimiento legal 35, rendimiento 10, seguridad 20. Suma 100. Dictamen 41 §5 los llama «Metodología V3».
- Constante única `RUBRIC_V4_WEIGHTS` en `public-audit-rubric-v4-score.ts`. No hay tabla alternativa ni pesos dinámicos (la modificación a 40/40/20 no se aprueba).
- La nota se calcula desde las mismas dimensiones que `scoreV3`.

## 2. Reglas P1 a P9

### P1. Cobertura por pesos
`cobertura = Σ peso de dimensiones evaluadas / Σ peso de dimensiones no «no aplica» × 100`. Una dimensión «no evaluada» cuenta en el denominador y no en el numerador. Se pondera por peso, no por número de comprobaciones.

### P2. «No aplica» fuera de numerador y denominador
Sale del numerador y del denominador. No reduce la cobertura y no vuelve provisional la nota.

### P3. Umbral del 50 %
Si la cobertura es menor que 50, no hay nota. Motivo `coverage_below_minimum`. Texto: «Sin nota. No se ha alcanzado la cobertura mínima necesaria para calcular una nota provisional.» Una cobertura igual a 50 cumple.

### P4. Orden de cálculo
1. Excluir las dimensiones no evaluadas.
2. Media ponderada de las evaluadas, renormalizada: `N = Σ w·S / Σ w`.
3. Redondeo único, mitad hacia arriba: `⌊N + 1/2⌋`.
4. Topes acreditados: prevalece el más bajo (39 gana a 50). El tope se aplica después del redondeo.

### P5. Observación esencial incompleta (HTTP incompleto)
- **Solo con la bandera encendida** se calcula la cifra provisional cuando la cobertura cumple P3. Con la bandera apagada se mantiene el texto sin cifra del dictamen 38 §6 (sin cambios en el informe).
- Observación `failed`: sin nota, motivo `essential_observation_failed`.
- Esta regla sustituye la ocultación de la cifra **solo** dentro de la versión nueva.

### P6. Provisional fuera de rankings
- Una nota provisional queda fuera de rankings, listados ordenados, filtros por puntuación, comparativas, medias, distintivos y sellos. Solo se muestra en la ficha individual, marcada.
- Predicado: `isRankableScoreV4` = hay nota y no es provisional.
- **Estado en el código:** no existe hoy ningún ranking, listado ordenado, filtro por puntuación, comparativa, media ni distintivo en la API ni en la web (búsqueda sin coincidencias). El predicado queda como invariante. Si algún día existe un listado, debe usarlo; el test de invariante lo recuerda.

### P7. Textos de la nota provisional
- Rótulo: «Provisional».
- Texto: «Nota calculada con las comprobaciones que se pudieron evaluar.»
- Cobertura visible: «Cobertura: N de M comprobaciones resueltas.» N y M cuentan solo dimensiones ponderadas (peso > 0) y aplicables (máximo 4): las «no aplica» quedan fuera de N y de M; las etapas de peso 0 no cuentan (§10). Si M = 0 (ninguna dimensión ponderada aplicable), el productor no falla: la cobertura es 0, no hay nota (motivo `coverage_below_minimum`, literal «Sin nota. No se ha alcanzado la cobertura mínima necesaria para calcular una nota provisional.») y N = M = 0.

### P8. Nueva versión de metodología
- Los informes anteriores no se recalculan.
- Etiqueta «Metodología anterior» con el texto completo del dictamen 16 §16.6: «Nota calculada con una versión anterior de la metodología de DesarrolloSeguro. No es directamente comparable con las notas obtenidas mediante la metodología actual.»
- **Dónde se muestra (decisión mía, reversible, pendiente de confirmar):** la etiqueta se muestra solo en el bloque `scoreV3` cuando el informe también trae `scoreV4`, es decir, cuando la nota vigente es V4 y la V3 pasa a ser la anterior. Un informe sin `scoreV4` (todos los publicados hoy) no cambia: el dictamen pide la etiqueta para informes viejos, pero añadirla hoy cambiaría la salida con la bandera apagada, que debe ser idéntica. Con la bandera encendida, esta regla es la que aplica.

### P9. Consentimiento no observado
- Un consentimiento no observado **no es un hallazgo acreditado**.
- Si es necesario para cumplimiento legal y no se pudo evaluar, legal queda «No evaluada», salvo que la regla del punto 6 (dictamen 41) permita puntuarla con controles independientes.
- Una dimensión «No evaluada» no activa tope. Un incumplimiento distinto acreditado directamente sí se publica.

## 3. Dictamen 41, puntos 6 y 7 (reglas de evidencia)

**Punto 6, cumplimiento legal parcial** (`legalPartialStateV4`): legal se puntúa solo si hay **al menos dos controles independientes medidos** y **suman al menos el 50 % del peso** de los controles de legal. Un CMP declarado (`declaredByCmp`) **no cuenta como medido**: no sustituye la observación. Si no se cumple, legal queda «No evaluada».

**Punto 7, tope 39** (`cap39EligibleV4`): bastan **dos cargas limpias, pasivas y concordantes**. Solo si la comprobación depende de viewport, geo, idioma, UA o CMP (`dependency`), hace falta además una **variante válida** (limpia, pasiva y concordante). Sin dependencia, una variante extra no es necesaria.

## 4. Provisionalidad

Una nota con cifra es provisional si: alguna dimensión está «no evaluada» (P1, P9); alguna etapa está indeterminada; o la observación esencial está incompleta (P5). «No aplica» no vuelve provisional la nota (P2).

## 5. Topes

Solo un hallazgo **acreditado** activa tope (dictamen 40 C4).

| Motivo | Tope |
|---|---:|
| Instalación previa de cookies no exentas sin mecanismo visible acreditado (dos cargas, dictamen 41 §7) | 39 |
| Mecanismo visible acreditado (`consent_control_located`) | 50 |
| Incumplimiento informativo acreditado | 50 |
| Certificado TLS no válido | 50 |

- El texto del tope 50 por mecanismo visible **no tiene literal aprobado**: el dictamen 40 B3 solo fija el del deber de información. Se conserva el valor, sin texto publicado nuevo. Pendiente del abogado.
- El tope 39 usa el literal del dictamen 40 B3 (`CAP_TEXT_39`). El dictamen 41 §1 propone otro literal para la causa de cookies; no se aplica hasta que lo confirme el abogado (pendiente, no inventado).
- La redirección HTTP→HTTPS no tiene tope en esta versión (dictamen 31 §3).
- Indeterminación, candidato, no concluyente, no evaluada, política no localizada y ausencia sin reproducibilidad: sin tope.

## 6. Ejemplos numéricos (pesos 35/35/10/20)

**E1 (P4).** Privacidad 50, legal 100, rendimiento 90, seguridad 80. `(35·50 + 35·100 + 10·90 + 20·80)/100 = 7750/100 = 77,5` → **78**. Cobertura 100.

**E2 (P1, pesos).** Privacidad 80, legal no evaluada, rendimiento 100, seguridad 80. Cobertura `(35 + 10 + 20)/100 = 65` (por conteo daría 75). Nota `(35·80 + 10·100 + 20·80)/65 = 5400/65 = 83,08` → **83**, provisional.

**E3 (P2).** Privacidad 80, legal no aplica, rendimiento 60, seguridad 80. Cobertura `65/65 = 100`. Nota `(35·80 + 10·60 + 20·80)/65 = 5000/65 = 76,92` → **77**. No provisional.

**E4 (P3).** Privacidad 80, legal, rendimiento y seguridad no evaluados. Cobertura `35/100 = 35` < 50 → **sin nota**, motivo `coverage_below_minimum`.

**E5 (P4, renormalización).** Privacidad 80, legal no evaluada, rendimiento 60, seguridad 80. Cobertura 65. Nota `76,92` → **77**, provisional.

**E6 (P4, orden de topes).** Caso E1 (77,5 → 78) con tope 39 y tope 50: `min(78, 39, 50) = 39`. Solo tope 50: `min(78, 50) = 50`.

**E7 (P5).** Observación incompleta (bandera encendida); 80/80/60/80, cobertura 100. Nota `(35·80 + 35·80 + 10·60 + 20·80)/100 = 78` → **78**, provisional. Observación `failed`: sin nota.

**E8 (P9).** Legal no evaluada por consentimiento no observado; 80/60/80. Cobertura 65. Nota `76,92` → **77**, provisional, sin tope. Con tope TLS: `min(77, 50) = 50`.

**E9 (dictamen 41 §6).** Legal con dos controles independientes medidos de 25 de peso cada uno y dos no medidos: 50 % → puntúa. Con un control medido de 60 % → no puntúa.

**E10 (dictamen 41 §7).** Dos cargas válidas sin dependencia → tope 39 aplicable. Con dependencia de viewport y sin variante → no aplicable.

## 7. Bloque `scoreV4` en el informe (contrato)

- Opcional, hermano de `scoreV3`. Sin el bloque, el informe es idéntico al actual (test de igualdad).
- Campos exactos: `rubricVersion` (`public-audit-rubric-v4`), `score`, `unavailableReason`, `appliedCap`, `coverage`, `provisional`, `resolvedChecks`, `totalChecks`, `appliedCapFindingRef`, `dimensions` (las cuatro dimensiones).
- Campo opcional `methodologyEquivalence` = «Metodología V3» (dictamen 41 §5): documenta que los pesos fijos 35/35/10/20 son los de esa metodología. Es un literal fijo; `rubricVersion` sigue siendo `public-audit-rubric-v4`. El lector lo acepta ausente (bloques de la pasada anterior) o igual a ese literal; cualquier otro valor se rechaza. El productor lo escribe siempre.
- Coherencia validada en el parser: la cobertura se reproduce desde las dimensiones; la nota, cuando existe, es la del cálculo sin topes limitada por el tope publicado; el tope referencia un hallazgo acreditado.
- Sin `sealAllowed`. Sin texto libre.

## 8. Criterios de aceptación

1. Cada regla P1 a P9 y cada punto 6 y 7 del dictamen 41 tiene al menos un test que falla antes del cambio y pasa después.
2. Los ejemplos E1 a E10 se comprueban numéricamente.
3. Con la bandera apagada el informe no cambia: sin bloque `scoreV4` y sin etiqueta nueva; las goldens existentes pasan sin cambios.
4. Los literales son exactos. No se inventan textos legales.
5. Ningún texto contiene cuantías ni palabras de sanción.

## 9. Pendiente

- Literal del tope 50 por mecanismo visible (abogado).
- Literal del tope 39 según el dictamen 41 §1 (abogado).
- Congelación de la versión y encendido de la bandera (central).
- Ejemplos reales en un dominio autorizado: los lanza la central, no esta tarea.
- N de M: queda fijado en §10 (solo dimensiones ponderadas y aplicables, máximo 4). Si el abogado exige contar las etapas, hay que cambiar el productor y sus pruebas.
- Confirmar la lectura de P5 («incomplete» = observación HTTP incompleta) y el literal del tope 50 por mecanismo visible.
- `methodologyVersion V3` no es representable en el bloque: ver el conflicto con SEC4P en §10. La equivalencia «Metodología V3» sí se documenta en el bloque con `methodologyEquivalence` (§7).

## 10. Productor y bandera (DIC40D, segunda pasada)

- **Bandera:** `DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED`. Apagada por defecto; `true` la enciende; cualquier otro valor aborta el arranque (`public-audit-v4-partial-score-config.ts`). La lee `selectPublicAuditV2ProcessorFactory` (`public-audit-v2-processor-registry.ts`) y la pasa al compositor como `partialScoreV4` dentro de la opción `scoreV3`. No aparece en ningún compose ni en la configuración de despliegue.
- **Encendido:** solo tras la congelación de la versión (dictamen 40 A). Con la bandera apagada el informe no cambia: el golden de banderas apagadas coincide byte a byte con el de `origin/nodo/DIC40A` (SHA-256 fijado en `public-audit-v2-flags-off-golden.spec.ts`).
- **Productor:** `worker/src/public-audit-v4-partial-score-publication.ts`. Usa las mismas dimensiones y etapas que la V3 (`buildPublicAuditV2ScoreV3Input`) más Seguridad: «puntuada» si la dimensión de seguridad está activa y evaluada; «no evaluada» si no (nunca cero). Sin fuente, todas las dimensiones quedan «no evaluadas»: no se inventa nota.
- **Compositor:** `scoreV4For` en `public-audit-report-composer-v2.ts` añade el bloque como hermano de `scoreV3`. No cambia `rubric` ni `score`.
- **Cobertura N de M (DIC40D, cuarta pasada):** M = número de dimensiones ponderadas (peso > 0) y aplicables, como máximo 4. N = las de ellas puntuadas. Una dimensión «no aplica» sale de N y de M. Las etapas (consentimiento y aviso de ausencia) tienen peso 0: no cuentan ni en N ni en M, aunque sigan afectando a la provisionalidad. Si no queda ninguna dimensión aplicable, el productor falla con `public_audit_score_v4_no_applicable_checks` en vez de publicar M = 0 (el parser exige M ≥ 1). Casos: completa 4 de 4; legal no evaluada 3 de 4 (provisional); legal «no aplica» con el resto puntuado 3 de 3 (no provisional); solo privacidad 1 de 4 (sin nota, cobertura 35 %).
- **El umbral del 50 % no usa N/M.** La cobertura es el peso base de las dimensiones evaluadas (35/35/10/20) sobre el peso de las no «no aplica» (P1). N/M solo se muestra en el texto «Cobertura: N de M». Prueba: `worker/src/public-audit-v4-partial-score-publication.spec.ts`, bloques «El umbral del 50 % usa pesos base» (recuento 1 de 4 con peso 35 % no da nota; 2 de 4 con peso 70 % sí) y «Cobertura N de M».
- **Fixtures e2e:** `web/e2e/public-audit-v2-score-v4.spec.ts` cubre completa 4 de 4, provisional 3 de 4, «no aplica» 3 de 3 y sin cifra 1 de 4.
- **Topes:** la V4 solo toma sus cuatro topes. El tope de redirección HTTP→HTTPS de la V3 no limita la nota (dictamen 31 §3); el hallazgo queda activo sin tope.
- **Observación:** `failed` produce `essential_observation_failed` sin cifra; `incomplete` produce cifra provisional si la cobertura llega al 50 %.
- **Invariante P6:** `isRankableScoreV4` solo acepta una nota con cifra y no provisional. Un bloque de observación incompleta, con legal no evaluada o sin cifra no es rankable.

### Conflicto con SEC4P (no resuelto; decide el abogado o el desarrollador)

- El bloque exige `rubricVersion === "public-audit-rubric-v4"` (`core/src/public-audit-published-score-v4-v2.ts`, en `isValidScoreV4`). No existe campo `methodologyVersion`. La etiqueta «Metodología V3» se documenta con `methodologyEquivalence` (§7), sin cambiar `rubricVersion`.
- Subir la versión a nivel de informe chocaría con SEC4P: el parser solo acepta `rubricVersion` V2 o V3 (`core/src/public-audit-published-report-v2.ts:189` y `:311`, con `PUBLIC_AUDIT_SUPPORTED_RUBRIC_VERSIONS_V2_V3` en `core/src/public-audit-rubric-v3.ts:48`), y el despacho de recálculo solo conoce esas dos (`public-audit-published-report-v2.ts:39-44`).
- Un bloque con `rubricVersion` V3 se confundiría con `scoreV3`. Por eso se mantiene `public-audit-rubric-v4` dentro del bloque y no se toca el nivel de informe.
