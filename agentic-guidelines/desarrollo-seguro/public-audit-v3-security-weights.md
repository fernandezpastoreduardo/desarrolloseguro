# Auditoría pública: nota V3 con Seguridad (pesos fijos 35/35/10/20)

**Estado:** SEC4W-1 (núcleo puro y aviso de la tarjeta) y SEC4W-2, punto 1 (productor de la nota con Seguridad detrás
de la bandera `DS_PUBLIC_AUDIT_V3_SECURITY_SCORE_ENABLED`, apagada por defecto en código y en `compose.production.yaml`).
Con la bandera apagada la salida no cambia (golden `public-audit-v2-flags-off-golden.spec.ts`). Con la bandera
encendida, la nota con Seguridad se publica en `scoreV3` (`worker/src/public-audit-v3-security-producer.ts`) solo con
observación esencial completa, la nota V3 encendida (`DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED=true`) y la dimensión de
seguridad encendida; si no, Seguridad queda no evaluada. Convenciones del productor: una dimensión resuelve si no aplica
o si está puntuada con todos sus controles evaluados (m = n). Privacidad (n = 4) y cumplimiento legal (n = 3) entran con
los controles medidos del dictamen 37, punto 1 (SEC4W-5); rendimiento entra con m = n = 1; N = dimensiones resueltas de
M = 4. El informe conserva `rubricVersion`
v2: pasar la rúbrica a v3 queda pendiente.
Controles (SEC4W-2, punto 2): C1–C5 entran en la puntuación de Seguridad; C6 (cookies) queda no medido con motivo
`rule_pending_decision` hasta resolver P4 y P9, y la nota es provisional. Tope TLS: con Seguridad evaluada, un hallazgo
`tls_certificate_expired` limita la nota solo si el módulo confirma exposición efectiva (`tlsCap.applies`, dictamen 34
E3), una sola vez por informe (mínimo de los topes activos); sin Seguridad evaluada se mantiene el tope del hallazgo.
Revisión REV2 (SEC4W-3): F1, el texto base de la nota de un informe V3 es propio (`score-basis-presenter.ts`); F2, un
informe con rúbrica V3 sin `scoreV3` es metodología «current» en el historial y su nota es la de su rúbrica; F4, prueba
de que la penalización compartida cambia la V3 y no la V2 (`public-audit-rubric-v3-shared-evidence.spec.ts`).
Penalización compartida (SEC4W-4, REV2 F3, dictamen 37 punto 1): un hecho es un conjunto de filas de evidencia. Grupos
con el mismo conjunto penalizan una vez, con la mayor de sus penalizaciones (mismas cookies en los controles 5 y 7 =
una penalización de 50). Grupos con filas distintas no se funden, aunque se solapen, y la unión no es transitiva
(`public-audit-shared-evidence-penalty-v1.ts`). Si el abogado quiere fundir hechos solapados, debe decidirlo por escrito.
Numeración de controles del dictamen 37 frente a la lista PL1 (`informes/PL1.md`, sección 2): 1–4 = P1–P4 (privacidad),
5–7 = L1–L3 (legal). Los controles 2 y 4 (P2, P4) son candidatos hoy y no penalizan.
Pesos por control (SEC4W-5, dictamen 37, punto 1): privacidad 4 × 8,75 (P1–P4) y legal 3 × 11,67 (L1–L3). Cada regla
cuenta como evaluada si se midió, tenga o no hallazgo (`worker/src/public-audit-privacy-legal-control-measurement-v3.ts`):
P1 y P3 por su medición sin cookies de la fase; P2, P4 y L2 por la fase tras rechazar con carga completa; L1 por la fase
antes de elegir con carga completa; L3 si la señal de cookies no exentas no es nula. P2 y P4 no penalizan por sí solos
(`core/src/public-audit-privacy-legal-controls-v3.ts`). Un control no medido deja la nota provisional.
Tope del control 5 (L1, SEC4W-5 y SEC4W-7; `worker/src/public-audit-l1-cap-verification-v3.ts`, función `l1CapReasonV3`):
**39** solo con ausencia de mecanismo visible verificada y reproducible en dos cargas (etapa aplicable con motivo
`unexempt_cookies_normal_flow` y señal de cookies no exentas `true`); **50** con mecanismo visible (`consent_control_located`)
o con etapa indeterminada; sin tope en los demás casos. «Política de cookies no localizada» (`cookie_policy_not_located`) no
activa ni el 39 ni el 50 (dictamen 39, §5). Sin etapa publicada, el tope no se aplica. Decisión del abogado sobre la regla, con
sus ramas abiertas, en `textos-a-comprobar-por-el-abogado.md` (sección SEC4W-7).
Sin estas condiciones el hallazgo cuenta en la dimensión, pero no limita la nota. La comprobación se aplica en la ruta de
Seguridad (`securityScoreV3For`) y, desde SEC4W-6, también en la ruta V3 sin Seguridad (`buildPublicAuditScoreV3PublicationSource`,
bandera `DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED`): sin la comprobación, esa ruta tampoco aplica el tope L1. Con la bandera de
Seguridad apagada la salida de esa ruta no cambia.
Pendientes: textos de la Consulta 30, mediciones C1–C5 a la nota, C6 «no medido», y la publicación de los controles
medidos en el informe (hoy solo se calculan en el productor).

Fuentes: dictamen 31 (Seguridad y pesos fijos), dictamen 33 y Consulta 30 (fórmula y renormalización), dictamen 34
(topes, penalizaciones), dictamen 35 (penalización compartida de L1/L3, punto 7). Si un dictamen choca con una
decisión previa, prevalece el dictamen (norma 32).

## 1. Pesos

| Dimensión | Peso | Nota |
|---|---|---|
| Privacidad | 35 | 4 controles P1–P4 de 8,75 cada uno (dictamen 37, punto 1). Las filas de evidencia compartidas con L1/L3 cuentan una vez (dictamen 35, punto 7). |
| Cumplimiento legal | 35 | 3 controles L1–L3 de 11,67 cada uno (dictamen 37, punto 1). |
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
4. Hecho en SEC4W-5: pesos por control de Privacidad y Legal (dictamen 37, punto 1), controles 2 y 4 como apoyo y tope
   del control 5 con comprobación. Pendiente: publicar los controles medidos en el informe (cambia el esquema estricto).
5. Goldens del productor.

## 7. Activación, rollback y orden de despliegue

- Bandera apagada por defecto. Apagarla devuelve la salida actual.
- Los informes publicados no se recalculan: el parser despacha por `rubricVersion` (SEC4P).
- Orden: parser (ya en la rama) → productor con la bandera apagada → textos → encendido de la bandera, solo con
  decisión del desarrollador y tras CI y despliegue autorizado (normas 13 y 24).
