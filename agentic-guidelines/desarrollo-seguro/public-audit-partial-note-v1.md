# Nota parcial numérica v1 (dictamen 26.3)

Fuente: `legal-dictamen-26-27-28.md` §26.3 (decidido por el abogado el 2026-12-24, norma 32 de `AGENTS.md`).
Alcance: función pura en `apps/desarrollo-seguro/core` (`public-audit-partial-note-v1.ts`). No cablea API ni UI,
no añade textos visibles y no define pesos: los pesos llegan como parámetro del perfil.

## Entrada

- `profile`: `{ criteria: [{ id, dimension, weight }], excludedDimensions: string[] }`.
  - `weight`: entero positivo fijado antes del análisis (dictamen: «pesos fijados antes del análisis, sin modificar por informe»).
  - `excludedDimensions`: dimensiones que el perfil aplicable no incluye.
- `results`: `{ [criterionId]: "superado" | "fallido" | "no_evaluado" }`.

## Reglas

1. **Perfil aplicable.** Un criterio pertenece al perfil aplicable si su `dimension` no está en `excludedDimensions`.
   `pesoPerfil` = suma de pesos de los criterios del perfil aplicable.
2. **Evaluados.** Un criterio está evaluado si su resultado es `superado` o `fallido`.
   `pesoEvaluado` = suma de pesos de los criterios evaluados.
3. **No evaluados.** Quedan fuera del numerador y del denominador. Nunca cuentan como 0 ni como fallo.
4. **Nota parcial.** `nota = 100 × pesoSuperado / pesoEvaluado`, redondeada al entero más próximo, con .5 hacia arriba.
   El cálculo se hace con enteros (sin coma flotante): `nota = floor((200 × pesoSuperado + pesoEvaluado) / (2 × pesoEvaluado))`.
5. **Cifra publicada.** `valor = min(nota, 50)`. El tope no publica un 50 automático: la cifra es la nota real limitada a 50.
6. **Sin cifra.** Si `pesoEvaluado × 2 < pesoPerfil` (evaluado estrictamente menor que el 50 % del peso del perfil), no hay cifra.
   Exactamente el 50 % sí tiene cifra. Si no se evaluó nada, tampoco hay cifra.
7. **Rankings y comparativas (dictamen 29.B).** Toda salida lleva `excluidaDeRankings: true` y `excluidaDeComparativas: true`,
   también con el 100 % del peso evaluable.
7 bis. **Provisional y no global (dictamen 29.B).** Toda salida lleva `provisional: true`, `completitud` y `notaGlobalOrdinaria: false`.
   La nota parcial nunca equivale a la nota global ordinaria. `completitud` es `completa` solo si todos los criterios del perfil
   aplicable tienen resultado; en otro caso, `parcial`.
8. **Entradas inválidas.** Lanzan error (sin valores por defecto): perfil sin criterios aplicables, peso no entero positivo,
   `id` duplicado, criterio aplicable sin resultado, resultado para un `id` que no está en el perfil, estado desconocido.

## Salida

- Con cifra: `{ kind: "con_cifra", valor, notaSinTope, topeAplicado, pesoEvaluado, pesoPerfil, provisional: true, completitud, excluidaDeRankings: true, excluidaDeComparativas: true, notaGlobalOrdinaria: false }`.
- Sin cifra: `{ kind: "sin_cifra", pesoEvaluado, pesoPerfil, provisional: true, completitud, excluidaDeRankings: true, excluidaDeComparativas: true, notaGlobalOrdinaria: false }`.

`topeAplicado` es `notaSinTope > 50`. `notaSinTope` es solo para evidencia interna.

## Criterios de aceptación

- CA1: la nota usa suma de pesos, no número de criterios.
- CA2: los no evaluados no entran ni en numerador ni en denominador.
- CA3: nada evaluado → `sin_cifra`, nunca `valor: 0`.
- CA4: 49,9 % evaluado → `sin_cifra`; 50 % → con cifra.
- CA5: redondeo al entero más próximo, .5 hacia arriba.
- CA6: `valor` nunca supera 50; por debajo de 50 se publica la nota real.
- CA7: los criterios de una dimensión excluida no cuentan en ninguna suma, aunque tengan resultado.
- CA8: toda salida marca `excluidaDeRankings: true`.

## Tabla de casos

Pesos en unidades enteras. «Sup» = superado, «Fal» = fallido, «NoEv» = no evaluado.

| # | Caso | Pesos (estado) | pesoEvaluado / pesoPerfil | Resultado esperado |
|---|------|----------------|---------------------------|--------------------|
| 1 | Todo superado | 1 Sup, 1 Sup | 2 / 2 | con_cifra, valor 50, notaSinTope 100, topeAplicado |
| 2 | Todo fallido | 1 Fal, 1 Fal | 2 / 2 | con_cifra, valor 0 (0 real, evaluado al 100 %) |
| 3 | Pesos distintos | 3 Sup, 1 Fal | 4 / 4 | con_cifra, notaSinTope 75, valor 50 |
| 4 | Pesos distintos con no evaluado | 30 Sup, 10 Fal, 50 Sup, 10 NoEv | 90 / 100 | con_cifra, notaSinTope 89 (80/90 → 88,9 → 89), valor 50 |
| 5 | Borde 49,9 % | 499 Sup, 501 NoEv | 499 / 1000 | sin_cifra |
| 6 | Borde 50 % | 250 Sup, 250 Fal, 500 NoEv | 500 / 1000 | con_cifra, valor 50 |
| 7 | Redondeo .5 | 1 Sup, 7 Fal | 8 / 8 | notaSinTope 13 (12,5 → 13) |
| 8 | Redondeo a la baja | 1 Sup, 2 Fal | 3 / 3 | notaSinTope 33 (33,3 → 33) |
| 9 | Nada evaluado | 1 NoEv, 1 NoEv | 0 / 2 | sin_cifra (no valor 0) |
| 10 | Dimensión excluida no suma | dim A: 1 Sup, 1 Fal; dim X (excluida): 5 Sup | 2 / 2 | con_cifra, notaSinTope 50, valor 50, pesoPerfil 2 (si X contara: 6/7 → 86) |
| 11 | Dimensión excluida no entra en el 50 % | dim A: 1 Sup, 1 NoEv; dim X (excluida): 5 NoEv | 1 / 2 | con_cifra, notaSinTope 100, valor 50 (si X contara: 1/7 < 50 % → sin_cifra) |
| 12 | Tope no alcanzado | 4 Sup, 1 Fal, 0 NoEv | 5 / 5 | notaSinTope 80, valor 50 |
| 13 | Entrada inválida: peso decimal | 1.5 Sup | — | lanza error |
| 14 | Entrada inválida: resultado ausente | criterio aplicable sin resultado | — | lanza error |

Nota del caso 4: con pesos 30 Sup y 10 Fal y 50 Sup, `pesoSuperado = 80`, `pesoEvaluado = 90`, `pesoPerfil = 100`
(el NoEv de 10 queda fuera). Evaluado 90 % ≥ 50 %. Nota = floor((200×80 + 90)/(2×90)) = floor(16090/180) = floor(89,39) = 89.
Se fija la tabla con este resultado: `notaSinTope: 89`.

## Dimensiones V3

Decisión del desarrollador, 2026-12-24. El abogado confirmó los 4 criterios del dictamen 29.B y debe revisar el uso de la
puntuación de dimensión como crédito parcial expreso.

- Cada dimensión V3 medida es un criterio con su peso (`privacy` 45, `legal` 45, `performance` 10; tabla normal de
  `PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1`) y su puntuación entera 0-100 como crédito parcial.
- Denominador: suma de pesos de las dimensiones medidas. Numerador: suma de peso × puntuación.
- `not_applicable` queda fuera de numerador y denominador (dimensión excluida). `not_evaluated` es no evaluada: baja la cobertura.
- Valor mostrado = `min(nota, 50)`. Sin cifra si se midió menos del 50 % del peso del perfil.
- Fuera de rankings y comparativas; siempre provisional, con cobertura y completitud.
- Activación: bandera `DS_PUBLIC_AUDIT_V2_PARTIAL_NOTE_V1_ENABLED`, apagada por defecto en código. Requiere la nota V3 encendida
  (si no, el arranque aborta). El campo `partialNoteV1` del informe es opcional y aditivo; sin la bandera el informe no cambia.

## Decisiones y puntos no cubiertos por el dictamen

- Criterio fallido: 0 puntos. Crédito parcial solo si la rúbrica lo declara expresamente. El módulo admite un resultado
  entero 0-100 como crédito parcial expreso; las dimensiones V3 lo usan (ver «Dimensiones V3»).
- Dictamen 29.B (2026-12-24, decidido por el abogado; sustituye a la decisión previa de «no hay crédito parcial» como supuesto
  abierto y a la pregunta 5 sobre `excluidaDeRankings`): fuera de rankings y comparativas incluso al 100 %; siempre provisional,
  con cobertura y completitud; no equivale a la nota global ordinaria. Los puntos de numerador y redondeo ya coinciden con la regla 4.
- El dictamen no define «dimensión excluida». Se asume que el perfil puede excluir dimensiones enteras;
  sus criterios salen de ambas sumas.
- Los pesos se exigen enteros positivos para que el redondeo .5 sea exacto. Un peso decimal es un error de entrada, no se redondea.
- Pendiente de decisión jurídica: la forma de la salida `sin_cifra` (no se redacta texto, el dictamen fija el texto de la pantalla).
