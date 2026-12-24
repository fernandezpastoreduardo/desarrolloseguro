# Auditoría pública: nota V3 con Seguridad (pesos fijos 35/35/10/20)

**Estado de la unidad SEC4W-1: núcleo puro de la nota y aviso de la tarjeta.** El productor de informes V3, la
bandera de activación, los textos de la Consulta 30 y las mediciones C1–C5 conectadas a la nota no están
implementados todavía. Esta unidad no cambia la nota de ningún informe publicado ni la salida actual.

Fuentes: dictamen 31 (Seguridad y pesos fijos), dictamen 33 y Consulta 30 (fórmula y renormalización), dictamen 34
(topes, penalizaciones), dictamen 35 (penalización compartida de L1/L3, punto 7). Si un dictamen choca con una
decisión previa, prevalece el dictamen (norma 32).

## 1. Pesos

| Dimensión | Peso | Nota |
|---|---|---|
| Privacidad | 35 | Controles actuales. Las filas de evidencia compartidas con L1/L3 cuentan una vez (dictamen 35, punto 7). |
| Cumplimiento legal | 35 | Igual que privacidad. |
| Rendimiento | 10 | Fijo. **No se duplica** con rendimiento inferior a 80 (dictamen 31, punto 2). |
| Seguridad | 20 | Seis controles C1–C6. |

La tabla de rendimiento bajo (45/45/10 y 40/40/20) no se usa en esta versión.

## 2. Fórmula

- Cada dimensión puntuada declara `m` controles evaluados y `n` totales, con `1 ≤ m ≤ n`.
- Peso efectivo: `w′ = w · m / n`. Nota: `N = Σ w′·S / Σ w′`, redondeada al entero (Consulta 33).
- **No aplica**: fuera del denominador; no vuelve provisional el informe.
- **No evaluada**: fuera del cálculo; el informe es provisional. Nunca cuenta como 0 ni como 100.
- Seguridad con menos del 50 % de controles evaluados: se trata como no evaluada (dictamen 31, punto 1).
- Sin dimensión puntuada: sin nota (`no_evaluable_dimensions`). Observación esencial incompleta: sin nota.

## 3. Tope

- Se aplica el tope más bajo entre los motivos activos **una sola vez**. Varios topes no se suman.
- El tope TLS de 50 solo se activa con exposición efectiva acreditada. Lo decide quien produce el hecho; el núcleo
  solo recibe el motivo activo.

## 4. Aviso de la tarjeta «Seguridad»

La tarjeta indica «No cuenta en la nota global todavía» solo si el informe no usa la rúbrica V3. El criterio es
`rubricVersion`, no `policyVersion`: un informe V2 no suma Seguridad aunque comparta la versión de política.

## 5. Entregables de esta unidad

- `core/src/public-audit-score-v3-security-v1.ts`: cálculo puro, con pruebas en
  `public-audit-score-v3-security-v1.spec.ts` (10 pruebas).
- `web/.../blocks/security-dimension-model.ts`: aviso según la rúbrica. Pruebas en `security-dimension-model.spec.ts`.
- `core/src/public-audit-published-report-v2.ts`: el parser acepta `securityDimension` (ya integrado desde SEC2,
  merge `97f346f0`).

## 6. Pendiente (unidades siguientes, en este orden)

1. Productor V3 detrás de bandera apagada, con salida idéntica a la actual cuando está apagada.
2. Textos de la Consulta 30 en la tarjeta y la metodología. Para Seguridad con cobertura inferior al 50 % no se usa
   «Una parte sin cifra no se mide…» (dictamen 31, punto 5): se muestra «No evaluada» con la cobertura.
3. Mediciones C1–C5 a la nota; C6 «no medido» hasta resolver P4 y P9.
4. Pesos por control de Privacidad y Legal según el dictamen 37, punto 1, con los controles 2 y 4 como evidencia de
   apoyo y la penalización única de las mismas cookies (50).
5. Goldens del productor.

## 7. Activación, rollback y orden de despliegue

- Bandera apagada por defecto. Apagarla devuelve la salida actual.
- Los informes publicados no se recalculan: el parser despacha por `rubricVersion` (SEC4P).
- Orden: parser (ya en la rama) → productor con la bandera apagada → textos → encendido de la bandera, solo con
  decisión del desarrollador y tras CI y despliegue autorizado (normas 13 y 24).
