# Nota parcial V4: nueva versión de metodología detrás de bandera apagada (DIC40D)

Estado: **especificación.** La implementación de esta versión es un módulo puro en core más textos y una bandera. **No está cableada al informe**: ningún productor emite todavía `public-audit-rubric-v4`. La bandera `DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED` está apagada por defecto y no aparece en ningún `compose` ni configuración de despliegue. No se enciende sin aprobación expresa de la congelación de la versión.

Fuente: dictamen 40 del abogado, sección A (2026-12-25), transcrito en `lote2/dictamen-40.md`. Prevalece sobre decisiones previas (norma 32 de `AGENTS.md`). Los literales entre comillas son exactos.

Relación con la versión anterior: `public-audit-rubric-v3` (tabla 45/45/10 con rendimiento bajo 40/40/20, `public-audit-rubric-v3-score.ts`) **se conserva sin cambios** para los informes ya publicados. Esta versión no la sustituye en código hasta que se congele.

## 1. Versión y pesos

- Identificador: `public-audit-rubric-v4`.
- Pesos **fijos**, sin tabla alternativa: privacidad 45, cumplimiento legal 45, rendimiento 10. Suma 100.
- No hay ponderación dinámica. La modificación a 40/40/20 con rendimiento menor de 80 **no** se aprueba (dictamen 40, sección A).
- Los pesos se leen de un único objeto de la versión, no de la versión anterior.

## 2. Reglas P1 a P9

### P1. Cobertura por pesos

`cobertura = Σ peso base de dimensiones evaluadas / Σ peso base de dimensiones no «no aplica» × 100`

- Una dimensión evaluada es una con puntuación. Una dimensión «no evaluada» cuenta en el denominador y no en el numerador.
- Se pondera por peso, no por número de comprobaciones.

### P2. «No aplica» fuera de numerador y denominador

- Una dimensión «no aplica» sale del numerador y del denominador de la cobertura.
- No reduce la cobertura y no vuelve provisional la nota.

### P3. Umbral de cobertura del 50 %

- Si la cobertura es menor que 50, no hay nota. Motivo `coverage_below_minimum`. Texto: «Sin nota. No se ha alcanzado la cobertura mínima necesaria para calcular una nota provisional.»
- Una cobertura igual a 50 cumple el umbral.

### P4. Orden de cálculo

1. Excluir las dimensiones no evaluadas.
2. Calcular la media ponderada de las evaluadas y renormalizar: `N = Σ w·S / Σ w`.
3. Redondear una sola vez, mitad hacia arriba: `⌊N + 1/2⌋`.
4. Aplicar los topes acreditados: si concurren varios, prevalece el más bajo (39 gana a 50).

El tope se aplica después del redondeo.

### P5. Observación esencial incompleta (HTTP incompleto)

- En esta versión, una observación esencial incompleta **no oculta la cifra**: si la cobertura cumple P3, se calcula la nota provisional y se marca como provisional.
- Una observación esencial fallida (`failed`) no tiene nota. Motivo `essential_observation_failed`.
- Esta regla **sustituye** la ocultación de la cifra en HTTP incompleto (dictamen 38 §6) **solo** dentro de esta versión nueva. La versión anterior mantiene el texto sin cifra.

### P6. Provisional fuera de rankings

- Una nota provisional queda fuera de rankings, listados ordenados, filtros por puntuación, comparativas, medias, distintivos y sellos.
- Solo puede mostrarse en la ficha individual del informe, marcada como provisional.
- Predicado: `isRankableScoreV4(resultado)` = hay nota y no es provisional.

### P7. Textos de la nota provisional

- Rótulo: «Provisional».
- Texto: «Nota calculada con las comprobaciones que se pudieron evaluar.»
- Cobertura visible: «Cobertura: N de M comprobaciones resueltas.»

### P8. Nueva versión de metodología

- Esta es una versión nueva. Los informes anteriores no se recalculan.
- Un informe de la versión anterior se etiqueta «Metodología anterior». Texto (dictamen 16 §16.6): «Nota calculada con una versión anterior de la metodología de DesarrolloSeguro. No es directamente comparable con las notas obtenidas mediante la metodología actual.»
- Un informe de esta versión no lleva esa etiqueta.

### P9. Consentimiento no observado

- Un consentimiento no observado **no es un hallazgo acreditado**.
- Si el consentimiento es necesario para la evaluación de cumplimiento legal y no se pudo evaluar, cumplimiento legal queda «No evaluada».
- Puede calcularse parcialmente con otros controles independientes y suficientes. Un incumplimiento distinto acreditado directamente sí se publica.
- Una dimensión «No evaluada» no activa tope.

## 3. Provisionalidad

Una nota con cifra es provisional si ocurre cualquiera de estas situaciones:

- alguna dimensión está «no evaluada» (P1, P9);
- alguna etapa está indeterminada (no concluyente, candidato, política no localizada, carga discordante);
- la observación esencial está incompleta (P5).

«No aplica» no vuelve provisional la nota (P2).

## 4. Topes

Solo un hallazgo **acreditado** activa tope (dictamen 40 C4). Los topes son los de la versión anterior, sin el de redirección HTTP→HTTPS, retirado por el dictamen 31 §3.

| Motivo | Tope |
|---|---:|
| Instalación previa de cookies no exentas sin mecanismo visible acreditado | 39 |
| Mecanismo visible acreditado (`consent_control_located`) | 50 |
| Incumplimiento informativo acreditado | 50 |
| Certificado TLS no válido (condiciones de la sección 8.2 de la versión anterior) | 50 |

- Indeterminación, candidato, no concluyente, no evaluada, política no localizada y ausencia sin reproducibilidad: **sin tope**.
- Varios topes: se aplica el mínimo.

## 5. Ejemplos numéricos

Los ejemplos usan pesos 45/45/10. Cada ejemplo corresponde a un test de `public-audit-rubric-v4-score.spec.ts`.

**E1 (P4, caso base).** Privacidad 50, legal 100, rendimiento 90, sin topes.
`(45·50 + 45·100 + 10·90) / 100 = 7650/100 = 76,5` → **77** (mitad hacia arriba). Cobertura 100.

**E2 (P1, pesos y no número de comprobaciones).** Privacidad 80 evaluada, legal no evaluada, rendimiento 100 evaluado.
Cobertura `(45 + 10) / (45 + 45 + 10) × 100 = 55`. Con conteo de dimensiones daría 66,7: la regla es por pesos.
Nota `(45·80 + 10·100) / 55 = 4600/55 = 83,6` → **84**, provisional, cobertura 55.

**E3 (P2, no aplica).** Privacidad 80, legal no aplica, rendimiento 60.
Cobertura `55 / 55 × 100 = 100`. Nota `(45·80 + 10·60) / 55 = 4200/55 = 76,4` → **76**. No provisional.

**E4 (P3, umbral).** Privacidad 80 evaluada, legal no evaluada, rendimiento no evaluado.
Cobertura `45 / 100 × 100 = 45` < 50 → **sin nota**, motivo `coverage_below_minimum`.

**E5 (P4, renormalización y redondeo).** Privacidad 80, legal no evaluada, rendimiento 60.
Cobertura 55. Nota `(45·80 + 10·60) / 55 = 76,4` → **76**, provisional.

**E6 (P4, orden de topes).** Caso E1 (76,5 → 77) con tope 39 (cookies) y tope 50 (TLS).
Redondeo 77, luego topes: `min(77, 39, 50) = 39`.
Caso E1 con solo tope 50: `min(77, 50) = 50`. El tope se aplica después del redondeo.

**E7 (P5, observación incompleta).** Observación esencial incompleta; privacidad 80, legal 80, rendimiento 60, cobertura 100.
Nota `(45·80 + 45·80 + 10·60) / 100 = 77,8` → **78**, provisional (por la observación, no por cobertura).
Observación `failed`: sin nota, motivo `essential_observation_failed`.

**E8 (P9, consentimiento no observado).** Legal no evaluada por consentimiento no observado; privacidad 80; rendimiento 60.
Cobertura 55, nota 76, provisional. Sin tope por el consentimiento no observado.
Si además hay un tope TLS acreditado: `min(76, 50) = 50`.

## 6. Criterios de aceptación

1. Cada regla P1 a P9 tiene al menos un test que falla antes del cambio y pasa después.
2. Los ejemplos E1 a E8 se comprueban numéricamente.
3. Con la bandera apagada, la salida de la versión anterior es idéntica a la base (test de igualdad: las suites existentes no cambian).
4. Los literales de texto son exactos. No se inventan textos legales. Los topes 39 y 50 de la sección 4 tienen el literal del dictamen 40 B3 en la copia de textos.
5. Ningún texto contiene cuantías ni palabras de sanción.

## 7. Pendiente (no hecho en esta versión)

- Cableado del productor `public-audit-rubric-v4` al compositor del informe y su parser (`public-audit-published-report-v2.ts` acepta hoy V2 y V3).
- Visualización de P5 y P7 en la web, y filtro de P6 en listados y API.
- Literal del tope 50 por mecanismo visible (`consent_control_located`): el dictamen 40 B3 solo fija el literal del tope 50 por deber de información. Sin literal no se publica el texto.
- Congelación de la versión y encendido de la bandera: decisión del abogado y del desarrollador.
