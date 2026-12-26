# Nota única de los informes nuevos: «Metodología V3»

Estado: **contrato congelado** (NOTA1, aprobado por la central en 986fb911; los cambios posteriores, como L4, van en una versión nueva). Se implementa en cuatro pasos: contrato, módulo de cálculo y lista de controles, publicación y retirada del cálculo antiguo, presentación web.

Identificadores: `rubricVersion` = `public-audit-rubric-v4`; nombre de la metodología = «Metodología V3» (dictamen 41 §5). El dictamen 41 §5 permite congelarla con ese nombre si la fórmula y la lista de controles quedan documentadas antes de publicar: este documento es esa condición.

Decisiones de la central (2026-12-25): se publica **encendida y sin bandera**; visto bueno = tabla antes/después de los 7 dominios autorizados y ensayo con contenedores.

**Ampliado por el dictamen 49:** los informes nuevos son `public-audit-rubric-v5` («Metodología V4», controles P5 a P7 añadidos; specs `public-audit-v2-session-replay-request-evidence.md` y `public-audit-v2-before-choice-connections.md`). Lo que sigue describe la base común y los informes `public-audit-rubric-v4`, que se leen igual.

Sustituye, **solo para informes nuevos**, a `public-audit-v2-scoring-dimensions.md`, `public-audit-v3-security-weights.md` y `public-audit-v4-partial-score.md`. Sus lectores se conservan: un informe ya publicado se lee igual que antes y no se recalcula (dictamen 40 P8). La auditoría clásica `/app/` no cambia.

## 1. Una sola cifra global

Un informe nuevo tiene **una** cifra global: `score.value`. No lleva `scoreV3`, `scoreV4`, `rubric.score` ni `score.severityCaps`. Las notas por dimensión son notas de su parte, no globales. El lector rechaza un informe `public-audit-rubric-v4` que traiga cualquiera de esos campos.

## 2. Lista de controles

Cada control tiene un estado: **superado** (`passed`), **fallado** (`failed`), **no evaluado** (`not_evaluated`) o **no aplica** (`not_applicable`), y una resta en puntos (solo si está fallado; puede ser 0 en los controles de apoyo).

| Control | Dimensión | Qué comprueba | Resta si falla |
|---|---|---|---|
| P1 | Privacidad | Identificador de rastreo transmitido antes de elegir | penalización de sus grupos acreditados |
| P2 | Privacidad | Identificador tras el rechazo (apoyo) | penalización de sus grupos acreditados |
| P3 | Privacidad | Identificador acreditado tras el rechazo | penalización de sus grupos acreditados |
| P4 | Privacidad | Petición a rastreador tras el rechazo (apoyo) | penalización de sus grupos acreditados |
| L1 | Cumplimiento legal | Almacenamiento no exento antes de elegir | penalización de sus grupos acreditados |
| L2 | Cumplimiento legal | Almacenamiento no exento tras un rechazo aplicado | penalización de sus grupos acreditados |
| L3 | Cumplimiento legal | Cookies no exentas sin aviso | penalización de sus grupos acreditados |
| C1 | Seguridad | Certificado TLS válido | 40 |
| C2 | Seguridad | Sin TLS 1.0 ni 1.1 | 8 |
| C3 | Seguridad | Redirección de HTTP a HTTPS | 40 |
| C4 | Seguridad | HSTS válido | 5 |
| C5 | Seguridad | Cabeceras CSP, nosniff, marcos y Referrer-Policy | 5 + 3 + 3 + 3, tope 20 |
| C6 | Seguridad | Atributos de cookies propias reconocidas | 5 + 3 + 3, tope 15 |
| R1 | Rendimiento | Nota de rendimiento móvil y de escritorio | 100 − media redondeada |
| A1 | Accesibilidad (peso 0) | Sin criterio de superación: «no evaluado» | 0 |
| T1 | Transparencia (peso 0) | Sin integrar en la base: «no evaluado» (pendiente, §9) | 0 |

La penalización de un grupo es la de la rúbrica vigente: consecuencia según gravedad más distribución (`calculatePublicAuditRubricV2`). Dentro de una dimensión, el mismo hecho (las mismas filas de evidencia) resta una sola vez, con la mayor penalización (dictamen 31), salvo L2. Las de Seguridad son las de `public-audit-security-dimension-v1`, con esta fuente:

| Control | Resta | Fuente |
|---|---|---|
| C1 certificado | 40 | Dictamen 31 §1; Consulta 33 (rúbrica de Seguridad aprobada) |
| C2 TLS 1.0/1.1 | 8 | Consulta 33 |
| C3 sin redirección a HTTPS | 40 | Consulta 33: solo 2xx por HTTP sin redirección, navegación que termina en HTTP o HTTPS→HTTP; sin tope (dictamen 31 §3) |
| C4 HSTS | 5 | Consulta 33; dictamen 34 D3 (validez y «no medida» sin HTTPS utilizable) |
| C5 cabeceras | CSP 5, nosniff 3, marcos 3, Referrer-Policy 3, techo 20 | Dictamen 31 §1; Consulta 33; dictamen 34 D3.2 (solo ausencia) |
| C6 cookies | Secure 5, HttpOnly 3, SameSite 3, techo 15 | Consulta 33; dictamen 34 D3.3 y D3.4 |

El dictamen 40 (dimensiones con al menos el 50 % de controles o un fallo acreditado, cobertura por peso base) sustituye al crédito parcial `w·m/n` de la Consulta 33, que no se usa en esta versión.

Estados:

- **Fallado:** hay un hallazgo acreditado y confirmado de su regla (o el control de Seguridad está acreditado). Se observó, con independencia de lo demás.
- **Superado:** el control se midió y no hay hallazgo de su regla. «Sin hallazgo» sin medición no es «superado».
- **No evaluado:** no se midió; o solo hay un candidato o resultado no concluyente. Excepción: P2 y P4, controles de apoyo, medidos con solo un candidato quedan «superado» sin resta, porque cuentan como evaluados y no penalizan por sí solos (dictamen 37, punto 1). En Seguridad un candidato es «no evaluado».
- **L3** solo es «superado» si no hay cookies no exentas antes de elegir o si hay un mecanismo visible acreditado.
- **No aplica:** el hecho que comprueba no puede existir.

**L2 y P2–P4 sin rechazo observado** (decisión de la central, 2026-12-25): aviso ausente en las dos cargas, o aviso con opciones reconocidas y sin rechazo ⇒ «no aplica»; sin determinar, cargas discordantes, aviso sin opciones reconocidas, rechazo que exige pagar, o rechazo presente que no se pudo aplicar ⇒ «no evaluado».

**L3** depende de `consentNotice` (aviso visible al entrar, dos cargas; `public-audit-v2-consent-notice-visibility.md`, bandera `DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED`, encendida por defecto en compose): `yes` ⇒ «superado»; `no` con cargas concordantes y cookies no exentas ⇒ la regla de ausencia ya existente (su hallazgo acreditado la hace «fallado»; sin hallazgo, «no evaluado»); `no` concordante sin cookies no exentas ⇒ «superado»; `undetermined` o sin medir ⇒ «no evaluado». L1 no cambia.

Medición del resto: P1 = medición de identificadores antes de elegir; P3 = la misma tras el rechazo, con el rechazo observado; P2, P4 y L2 = fase tras el rechazo observada con carga completa; L1 = fase antes de elegir con carga completa; R1 = las dos filas de rendimiento medidas.

**Indicio en P2 y P4:** con solo un candidato quedan «superado» sin resta, evaluados (dictamen 37, punto 1), con la marca `observation: "candidate"`; la web dice «indicio observado, no resta».

Reglas fijas sobre qué resta:

- **No respetar un rechazo aplicado y verificado resta aparte de las cookies previas, aunque sean las mismas** (decisión del usuario): L1 y L2 (y P1 y P3) son hechos distintos —se instala antes de preguntar; se sigue instalando después de decir que no— y sus restas se suman.
- **Pagar para rechazar no resta en Cumplimiento legal.** Ningún control de Legal lo mide.
- Exceso de socios tras un aviso que empuja a aceptar: contará en Transparencia (peso 0) cuando esa dimensión se integre (§9). Nunca en la global.

## 3. Nota de cada dimensión

`nota = máx(0, 100 − Σ restas de los controles fallados)`.

Estado de la dimensión, con *A* = controles aplicables (no «no aplica») y *E* = superados + fallados:

1. *A* = 0 ⇒ «no aplica».
2. Privacidad, Seguridad y Rendimiento: **evaluada** si *E* ≥ 50 % de *A* o hay al menos un fallo acreditado.
3. **Cumplimiento legal**: evaluada solo si el consentimiento está resuelto (etapa «aplicable» o «no aplica»), *E* ≥ 2 **y** *E* ≥ 50 % de *A*. Un fallo acreditado **no** la puntúa sin esas tres condiciones (dictamen 40 P9 y 41 §6): el hallazgo se publica, su tope se aplica a la global y Legal queda «No evaluada».
   Que rechazar exija pagar deja «no evaluado» L2 (y P2–P4), no la dimensión: Cumplimiento legal sigue la regla general (decisión de la central, 2026-12-25; heraldo.es: L1 y L3 superados, 2 de 3, se puntúa). Punto de entrada de la oferta del primer paso (`mac/pago`): `publicAuditSingleScoreRejectionRequiresPaymentV1`.
4. Si no, «no evaluada». Accesibilidad y Transparencia no tienen cifra en esta versión.
5. **«Pagar o aceptar», solo `public-audit-rubric-v5`** (requisito del desarrollador, 2026-12-26). Si L2 lleva `consent_conditioned_to_paid_alternative`, los controles P2 a P4 sin evaluar no cuentan en *A* de Privacidad, y esta se puntúa en cuanto haya al menos un control evaluado de lo observado antes de elegir (P1 y P5 a P7). Los fallos siguen exigiendo evidencia guardada. La global queda provisional y la web dice junto a las notas por partes que el rechazo no se probó (literal del dictamen 53, punto 12). Sin ningún control evaluado, «no evaluada». Los informes `public-audit-rubric-v4` ya publicados se leen como antes. Con L2 `only_necessary_contradicted` no consta la observación del pago y rige la regla general.

## 4. Nota global

1. Pesos fijos: Privacidad 35, Cumplimiento legal 35, Rendimiento 10, Seguridad 20; Accesibilidad y Transparencia 0.
2. **Cobertura** = Σ peso de las evaluadas / Σ peso de las que no son «no aplica» × 100. Por peso, no por número de controles. Menor que 50 ⇒ sin nota (`coverage_below_minimum`), literal «Sin nota. No se ha alcanzado la cobertura mínima necesaria para calcular una nota provisional.»
3. `N = Σ w·S / Σ w` sobre las evaluadas (renormalizado).
4. Redondeo único, mitad hacia arriba: `⌊N + 1/2⌋`.
5. Topes acreditados, después del redondeo: gana el más bajo. **Lo indeterminado no topa** (dictamen 40 C4).
6. **Provisional** si falta una dimensión con peso (no evaluada) o la observación esencial está incompleta (dictamen 40 P5).
7. Observación esencial `failed` ⇒ sin nota (`essential_observation_failed`).

«Cobertura: N de M comprobaciones resueltas.»: N y M cuentan las dimensiones con peso y aplicables (N, las evaluadas).

## 5. Topes

| Motivo | Tope |
|---|---:|
| `no_notice_non_exempt_cookies`: ausencia de mecanismo visible comprobada y reproducible | 39 |
| `rejection_not_respected_accredited`: L2 con dos rechazos concordantes | 50 |
| `informative_breach_accredited`: incumplimiento informativo acreditado (hoy ninguna regla lo produce) | 50 |
| `tls_certificate_expired`: con las condiciones del dictamen 24 §1.3 y, si C1 se midió, exposición efectiva (dictamen 34 E3) | 50 |

Sin tope por redirección HTTP→HTTPS (dictamen 31 §3). Los topes del consentimiento se deciden en un solo sitio (`publicAuditSingleScoreConsentCapsV1`) a partir de entradas explícitas, que se publican en `score.consentInputs`; no dependen de la etapa de consentimiento. Ningún informe supera el tope que sus entradas activan: el lector rechaza el que lo haga. Los topes 39/50 por gravedad de las rúbricas V2 y V3 no existen en esta versión.

### 5.1 Aviso y tecnologías antes de elegir (dictamen 45, definitivo; sustituye lo anterior sobre L1 y L3)

Entradas: `noticeVisualEvidencePerLoad` (imagen por carga; hoy siempre `false`, la conecta el trabajo visual), `concordantRejections` (0, 1 o 2; §5.2) y el orden temporal (`consentNotice.trackingOrder`). La única carga extra es la del §5.2. El tope 39 exige imagen de cada carga, sin capas equivalentes y sin controles localizados (spec `public-audit-v2-visual-evidence.md`).

| Caso | L1 | L3 | Tope | Hallazgo |
|---|---|---|---|---|
| A: aviso «no» en dos cargas, con tecnologías no exentas | fallado, resta 0 (mismo hecho) | fallado, resta 50; Legal evaluada (50) | ninguno sin imagen; 39 con imagen por carga | acreditado |
| B: aviso visible y `tracking_after_notice` en las dos | fallado, resta 50, `installed_before_choice_notice_visible` | superado | ninguno | acreditado |
| B: `tracking_before_notice` en las dos | fallado, resta 50, `installed_before_notice_appeared` | superado | ninguno | acreditado |
| B: orden distinto entre cargas | no evaluado, `installed_before_notice_order_discordant` | superado | ninguno | no se publica; queda la evidencia |
| C: aviso indeterminado o sin medir | no evaluado | no evaluado | ninguno | no se publica |

Los literales de B están en `textos-a-comprobar-por-el-abogado.md` (NOTA-2 a NOTA-4).

- D: L2 resta 50 y suma a L1 (evidencia temporal separada: posterior al rechazo). Su tope 50 exige dos rechazos concordantes.
- E: solo queda sin evaluar el control afectado; Legal sigue exigiendo consentimiento resuelto y 2 controles.
- F: rechazar exige pagar ⇒ L2 no evaluado, `consent_conditioned_to_paid_alternative` (candidato «Consentimiento condicionado a una alternativa de pago»), sin resta, y la global queda provisional.
- Sin tecnologías no exentas: L1 y L3 como en el §2.

### 5.2 Segunda carga y botón sustituto (REJ2, dictámenes 44 a 47, vía central)

- `concordantRejections` es 2 solo con `consentChoice` `reject` y `secondLoad: "reproduced"`; entonces, si L2 falla por
  hallazgo acreditado, tope 50 (`rejection_not_respected_accredited`). Con menos, sin tope. El lector rechaza un informe
  cuya concordancia no coincida con `consentChoice`.
- «Solo técnicas» resta 50 en L2 solo si a la vez: botón de la lista cerrada, el aviso explica que excluye
  seguimiento/publicidad (`yes`), dos cargas concordantes (`reproduced`) y tecnologías almacenadas reconocidas no técnicas.
  Sin hallazgo jurídico ni tope: un botón sustituto no es un rechazo (no cuenta en `concordantRejections`).
- «Solo funcionales» nunca resta. En el resto de casos con botón sustituto L2 queda «no evaluado» con la observación
  `equivalent_option_selected`.
- L2 se suma a L1: L1 es anterior a la elección y L2 posterior (evidencia temporal separada). Nunca dos restas por la misma.

## 6. Informe publicado

- `rubricVersion`: `public-audit-rubric-v4`.
- `rubric`: `{ rubricVersion, groups }`. Grupos y penalizaciones como en la V2; **sin** `score`, `reasonCode` ni `severityCaps`.
- `score`: exactamente `policyVersion` (`public-audit-score-v3`), `rubricVersion`, `methodology` («Metodología V3»), `state` (`scored` | `not_evaluable`), `value`, `reasonCodes` (vacío, o `coverage_below_minimum` | `essential_observation_failed`), `appliedCap` (`null` o `{ maximum, reason, findingRef }`), `coverage`, `provisional`, `resolvedChecks`, `totalChecks`, `dimensions` y `controls`.
- `dimensions`: las seis (`privacy`, `legal`, `performance`, `security`, `accessibility`, `transparency`), cada una `{ status: "scored", score }`, `{ status: "not_applicable" }` o `{ status: "not_evaluated" }`.
- `controls`: los 16 controles del §2, en ese orden, cada uno `{ controlId, status, deduction }` y, donde proceda, `observation` (`candidate`, `installed_before_choice_notice_visible`, `installed_before_notice_appeared`, `installed_before_notice_order_discordant`, `consent_conditioned_to_paid_alternative`, `equivalent_option_selected`); `consentInputs` lleva `{ noticeVisualEvidencePerLoad, concordantRejections }`.

El lector reproduce dimensiones, cobertura, nota y provisionalidad desde `controls`; comprueba que las restas de P y L son las de los grupos acreditados de sus reglas y que `appliedCap` apunta a un hallazgo acreditado. Cualquier diferencia rechaza el informe.

Una nota provisional queda fuera de rankings, listados ordenados, filtros, comparativas, medias, distintivos y sellos (dictamen 40 P6). El sello nunca se deriva de esta nota.

La web solo presenta: cifra, cobertura, tope, dimensiones y Seguridad salen de `score` tal cual; el indicio de P2 o P4 se muestra como «Privacidad: indicio observado, no resta.» (`textos-a-comprobar-por-el-abogado.md`, NOTA-1).

## 7. Tabla de casos

`—` = sin nota. «ne» = no evaluada; «na» = no aplica. Orden de dimensiones: Priv / Legal / Rend / Seg.

| Caso | Entrada | Dimensiones | Cobertura | Nota | Provisional |
|---|---|---|---:|---:|---|
| N01 | Todo superado | 100 / 100 / 100 / 100 | 100 | 100 | no |
| N02 | Redondeo mitad hacia arriba | 50 / 100 / 90 / 80 | 100 | 78 | no |
| N03 | Legal no evaluada | 80 / ne / 100 / 80 | 65 | 83 | sí |
| N04 | Legal no aplica | 80 / na / 60 / 80 | 100 | 77 | no |
| N05 | Solo Privacidad | 80 / ne / ne / ne | 35 | — | no |
| N06 | Seguridad no aplica y Legal no evaluada | 80 / ne / 100 / na | 56,25 | 84 | sí |
| N07 | N02 con topes 39 y 50 | 50 / 100 / 90 / 80 | 100 | 39 | no |
| N08 | Privacidad: 1 de 4 medido, sin fallo | ne | | | |
| N09 | Privacidad: 1 de 4 medido y fallado (resta 25) | 75 | | | |
| N10 | Legal: tecnologías previas con aviso ya visible (dictamen 44, B) | L1 fallado −50; sin tope | | | |
| N11 | Sin aviso y tecnologías no exentas (dictamen 45, A) | Legal 50; sin tope sin imagen | | | |
| N12 | Legal: L1 y L2 fallados con las mismas cookies (25 + 25) | 50 | | | |
| N13 | Consentimiento «no aplica», L1 y L3 superados | Legal 100 | | | |
| N14 | Seguridad: 2 de 6 medidos, sin fallo | ne | | | |
| N15 | Seguridad: solo C3 medido y fallado | 60 | | | |
| N16 | Observación esencial incompleta, todo evaluado | 100 / 100 / 100 / 100 | 100 | 100 | sí |
| N17 | Observación esencial fallida | ne / ne / ne / ne | 0 | — | no |
| N18 | Aviso que exige pagar para rechazar (heraldo.es), L1 y L3 superados, L2 no evaluado | Legal 100 | | | |

## 8. Criterios de aceptación

1. Cada fila del §7 es una prueba.
2. Un informe nuevo con una segunda cifra global es rechazado por el lector y hay una prueba que falla si aparece.
3. Los informes publicados antes (V1, V2, V3, con `scoreV3` o `scoreV4`) se leen con la misma salida que antes (pruebas doradas sin cambios).
4. La web no calcula: muestra `score` tal cual.

## 9. Pendiente

- **Transparencia:** la dimensión está en `nodo/TRANSP`, fuera de la base; su spec (decisión 14) dice que el número de socios no penaliza hasta tener datos y no define umbral. Hasta integrarla y fijar el umbral, T1 es «no evaluado».
- Pagar para rechazar: no hay detector; la regla queda escrita.

## 10. Los 7 dominios autorizados (antes y después)

Antes = 262950e1 (cifra guardada / segunda cifra de pantalla). Después = 986fb911. Una medición en vivo por lado: parte de la diferencia puede ser del propio sitio. **La tabla se repite sobre `mac/lote11`.**

| Dominio | Antes | Después | Por qué |
|---|---|---|---|
| desarrolloseguro.org | 100 / 100 | 100 | Todo lo evaluado superado |
| grumphya.com | 100 / 100 (provisional) | sin nota | Privacidad y Legal sin evaluar (consentimiento no reconocido): cobertura 30, por debajo de 50 |
| casarurallola.com | 42 / 67 (provisional) | 79 | Sin aviso: L1 y L3 con una sola resta de 50 (Legal 50), sin tope; C4 −5, C5 −14 |
| talentoypersonas.com | 0 / 50 (tope) | 59 | Legal 0: L1 −50 con aviso visible y L2 −50, sin tope; C4, C5, R1 |
| bigmat.es | 84 / 90 (provisional) | 90 (provisional) | Legal sin evaluar; rendimiento 85, seguridad 74 |
| cubbe.es | 92 / 95 | 94 | Privacidad y Legal 100; C4, C5, R1 |
| heraldo.es | sin nota (cargas discordantes) | 95 (provisional) | Pago para rechazar: L2 candidato sin resta; L1 y L3 superados; cobertura 55. Con `public-audit-rubric-v5`, Privacidad se puntúa además con lo observado antes de elegir (§3, punto 5) |

## 11. Versión `public-audit-score-v4`: control L4 (lote 12; dictamen 47 y su corrección)

Sobre el contrato anterior solo añade **L4** (Cumplimiento legal): el aviso ofrece aceptar y, en la misma capa, un rechazo claro y equivalente. Resta **25**, sin tope, acumulable con L1 y L2 si cada uno tiene evidencia propia. Los informes `public-audit-score-v3` (16 controles) se leen como antes. `rubricVersion` y «Metodología V3» no cambian.

| Caso (dos cargas concordantes, aviso visible y leído entero) | L4 |
|---|---|
| Sin aviso; pago para rechazar; informativo o sin «aceptar» | no aplica |
| Aviso sin medir, indeterminado o discordante; sin ninguna opción reconocida | no evaluado |
| Aviso no leído entero (`first_layer_not_read`) | no evaluado |
| Rechazo claro por su nombre (incluido «Continuar sin aceptar») | superado |
| Texto que parece rechazo y no está en las listas, o rechazo aplicado que la capa no muestra (`first_layer_unclear`) | no evaluado |
| «Aceptar» sin rechazo | fallado −25 |
| Rechazo solo tras «Configurar» (`rejectBehindConfigure`) | fallado −25 |
| Sustituto y el aviso, leído entero, lo explicaba claramente (`substituteExclusionExplained`) | no aplica; la persistencia va por L2 (dictamen 46) |
| Sustituto que también acepta categorías opcionales (`substituteExclusionScope`: `includes_optional`) | no aplica |
| Sustituto sin pulsar en ninguna carga (`substitute_*_not_exercised`) | No evaluada |
| Pulsado y sin poder concluir: incompleta (`substitute_inconclusive`), cargas distintas (`substitute_discordant`) o no consta qué excluye (`substitute_scope_unknown`) | No concluyente |
| Pulsado en las dos y no queda rastreo ni publicidad reconocidos | superado |
| Consta que excluye todo lo no necesario y, tras pulsarlo en dos cargas limpias, independientes y concordantes, persiste | fallado −25 |
| Ídem y ya resta en L2 (`substituteCountedInL2`) | fallado, resta 0 |

«Aceptar» es solo un aceptar **global** de la lista cerrada del detector: un «aceptar» por finalidad no cuenta.

**Grupos de botones** (regla de la central, lote 12; prevalece sobre lo anterior; coincidencia exacta del nombre completo):

| Grupo | Botones | Efecto |
|---|---|---|
| A (criterio interno por confirmar) | «Solo/Únicamente … necesarias/esenciales/imprescindibles» y sus traducciones | Rechazo válido en L2 y segunda capa; en la primera capa cumple L4. Si el aviso dice que incluyen analítica u opcionales: No concluyente en L2 y L4 (`only_necessary_contradicted`) |
| B | «Solo cookies técnicas» y variantes | En L2, solo con las condiciones del dictamen 46 |
| C | «Aceptar necesarias», «Permitir esenciales», «Aceptar solo necesarias», «… funcionales», y los sueltos «Necesarias», «Técnicas», «Esenciales», «Funcionales» | Sustitutos del dictamen 48: sin constancia de qué excluyen y sin dos cargas no restan ni aprueban, tampoco en L2. Los nombres sueltos pueden ser una categoría del panel: no se pulsan |

El identificador DOM del CMP sirve para encontrar el botón, pero manda su texto visible: un texto de B o C sigue sus
condiciones aunque lleve identificador de rechazo; un texto que diga aceptar no se pulsa; sin texto legible vale el
identificador.

L4 resta 25 solo si a) consta que el botón pretende excluir **todas** las finalidades no necesarias y b) el seguimiento
persiste en dos cargas limpias. «No evaluada»: no se ejecutó la interacción. «No concluyente»: se ejecutó y no permite
concluir (estado `not_evaluated` con la observación de la tabla).

Literales aprobados: con «No evaluada», «El aviso ofrecía «{botón}» en lugar de «Rechazar». En este análisis no se ha comprobado si esa opción detiene el seguimiento y la publicidad.»; comprobado y persiste, «El aviso ofrecía aceptar todas las cookies y, en lugar de «Rechazar», la opción «{botón}», sin explicar claramente qué finalidades excluía. Después de seleccionarla en dos cargas independientes, se siguieron observando tecnologías de seguimiento o publicidad. Este resultado describe el comportamiento observado y no determina por sí solo la existencia de una infracción administrativa.»

**Evidencia de a)** (REJ2), en tres fuentes: el aviso (frase expresa de que se excluye todo lo no necesario: entonces
no aplica y la persistencia va por L2); la configuración del CMP cargada por la web, leída tras el clic (Cookiebot,
CookieYes, OneTrust; alguna opcional aceptada: no aplica); y la política de cookies, si la lectura pasiva está
encendida (una frase que nombre el rótulo y diga que excluye todo lo no necesario; del texto solo sale un sí o no). El
sustituto de la primera capa se pulsa en dos cargas aunque la primera no deje rastreo, salvo que el aviso ya lo explique
o el CMP acepte opcionales.

Señal nueva `consentNotice.firstLayer` (opcional): `readComplete`, `rejection` (`clear`, `functional_only`, `technical_only`, `necessary_only`, `unclear`, `none`) y `acknowledgeOnly`, y `substitute` (nombre de la lista cerrada, solo con un sustituto). Entradas publicadas en `consentInputs`: `substituteLoads` (dos valores: `tracking_continued`, `nothing_remained`, `not_exercised`), `substituteCountedInL2`, `rejectBehindConfigure`, `substituteExclusionExplained` y `substituteExclusionScope` (`all_non_necessary`, `includes_optional`, `unknown`). `substituteLoads` admite además `inconclusive`. REJ2 las deriva de `consentChoice`, salvo `rejectBehindConfigure` (fija en `false`). L2 resta 50 con «solo técnicas» o un «aceptar necesarias» cuando el aviso lo explica y dos cargas reproducen el rastreo; «funcionales» nunca resta en L2.

## 12. Informes antiguos con cookies antes de elegir (dictamen 43 §2)

Solo presentación web; el informe guardado no cambia. Se aplica a un informe sin nota única ni `consentNotice` que acredite `tracking_storage_before_choice` o `no_notice_unexempt_cookies_before_choice` (decidido por el abogado, sustituye a la presentación previa):

- El hallazgo no se presenta como acreditado: sale «No concluyente», con «Metodología anterior» y el literal «Se observaron tecnologías sujetas a consentimiento antes de una elección, pero el análisis no incluyó la comprobación necesaria sobre la visibilidad del mecanismo de consentimiento. No se aplica el tope de 50.»
- Sin cifra global, sin topes, sin cobertura ni desglose de penalizaciones; fuera de rankings. Cumplimiento legal consta «No evaluada», porque su nota restaba ese hallazgo.
- Los demás hallazgos (incluido el posterior al rechazo) no cambian.
- No hay listado de análisis anteriores que pueda enseñar esa cifra: la vista de historial se retiró (decisión del usuario, 24/12).

Prueba: `inconclusive-before-choice.spec.tsx`, con un informe real.

## L4 y los botones del aviso (2026-12-25, revisión dotese)

Si el informe lista «Rechazar» (en `options` o en `buttons` de `consentNotice`) y la primera capa no lo da por claro, `L4` queda no evaluado (`first_layer_unclear`) y no resta. Un «rechazar» visto en una sola de las dos cargas impide `rejection: "none"`.
