# Nota única v5: Accesibilidad y Transparencia cuentan, y topes por Transparencia

Estado: **PROPUESTA, sin código. La central la revisa antes de implementar.** Es la planificación de una parte grande y nueva (excepción de la norma 34). Sustituirá, solo para informes nuevos, los §4 y §5 de [`public-audit-v2-single-score.md`](public-audit-v2-single-score.md). Los informes `public-audit-score-v3` y `-v4` se siguen leyendo igual y no se recalculan.

Todo lo que sigue es **criterio propio de la herramienta, no jurídico**. Ningún texto presenta una resta ni un tope como incumplimiento. Los textos nuevos son provisionales y van a `textos-a-comprobar-por-el-abogado.md`.

## 1. Decisiones del usuario (recibidas a través de la central, 2026-12-26)

1. Pesos: Privacidad 32, Cumplimiento legal 32, Seguridad 16, Rendimiento 8, Accesibilidad 6, Transparencia 6.
2. Accesibilidad: 100 menos las restas por comprobación fallada: campos 25, enlaces y botones 25, texto alternativo 20, zoom 15, idioma 10, título 5. Dos cargas (móvil y escritorio); una comprobación cuenta una vez. «Mitad medida»: la regla de cobertura la propone esta spec (§3).
3. Transparencia: se usa el método ya aprobado. Un mismo hecho cuenta una sola vez en la global.
4. Topes de la global por Transparencia, solo con lo observado en dos cargas y nunca por un fallo nuestro:
   - **50:** sin política de privacidad; casillas premarcadas; rechazar exige más pasos o no está en la primera capa; «Rechazar» camuflado; interés legítimo publicitario activado de serie; scripts o rastreo ocultos no declarados en el aviso ni en la política; cookies de seguimiento declaradas como necesarias.
   - **70:** responsable sin identificar; política o lista de terceros rota; más de 250 socios declarados.
5. «Paga o acepta» no topa; solo resta.

## 2. Nota global

`N = Σ peso·nota / Σ peso` sobre las dimensiones evaluadas; redondeo `⌊N + 1/2⌋`; después, el tope más bajo. Una dimensión «no aplica» sale del numerador, del denominador y de la cobertura.

- **Cobertura publicada:** por peso, con las seis dimensiones.
- **Mínimo para publicar nota (propuesta, P2):** 50 % del peso **de las cuatro dimensiones de base** (Privacidad, Legal, Seguridad, Rendimiento) aplicables. Así Accesibilidad y Transparencia no hacen publicable una nota que la base no permite. Con el mínimo sobre las seis, «solo Privacidad + Rendimiento + Accesibilidad + Transparencia» (52) publicaría nota sin Legal ni Seguridad.
- **Provisional:** como hoy (alguna dimensión con peso y aplicable sin evaluar, observación incompleta o pago pendiente). La marca «Provisional» propia de la ficha de Transparencia (casi permanente, porque `TR-D1` y `TR-D2` nunca se miden) **no** hace provisional la global si la ficha tiene cifra.

## 3. Accesibilidad

Entrada: `accessibilityMeasurements` (contrato `core/src/public-audit-accessibility-measurement-v1.ts`). No cambian las cargas ni la confirmación (dos por perfil y tercera si discrepan).

| Resta | Comprobación | Regla actual (`worker/src/public-audit-v2-accessibility-check-…`) |
|---:|---|---|
| 25 | `form_field_name_missing` | `form-field-name.ts`: `input`, `textarea`, `select` visibles sin nombre de `label`, `aria-label` o `aria-labelledby` |
| 25 | `link_or_button_name_missing` | `link-or-button-name.ts`: enlaces y botones visibles sin nombre accesible |
| 20 | `image_text_alternative_missing` | `image-alternative.ts`: `img` e `input[type=image]` visibles sin alternativa; `alt=""` no cuenta |
| 15 | `viewport_zoom_restricted` | `viewport-zoom.ts`: `user-scalable=no` o `maximum-scale` < 2 |
| 10 | `language_not_declared` | `language.ts`: `html[lang]` ausente o vacío |
| 5 | `page_title_missing` | `page-title.ts`: `title` ausente o vacío |

Reglas propuestas:

1. Solo cuentan los perfiles con `status: measured`.
2. Una comprobación está **medida** si algún perfil la evaluó (`confirmed_issue` o `no_issue_published`), y **fallada** si algún perfil la confirma. Resta una vez, sea cual sea el número de elementos o de perfiles (es la regla que ya usan los textos NP-2 a NP-4).
3. **Cobertura:** por puntos. Hay nota si las comprobaciones medidas suman **50 de 100 o más**. Por debajo: «Sin nota», la dimensión queda no evaluada y los fallos confirmados se muestran como hecho, sin cifra (misma regla que Transparencia, decisión 27).
4. Con nota y alguna comprobación sin medir en los dos perfiles: la ficha dice que quedó alguna sin hacer (NP-4) y la global queda provisional. Si la midió al menos un perfil, no es provisional.
5. Sin mediciones en el informe (bandera apagada o fallo): no evaluada; nunca 100.
6. `confirmed_issue` es el único estado que resta. `unconfirmed_issue`, `not_evaluable`, `error` y la causa `notice_covering_page` no restan ni topan.

Accesibilidad no tiene topes.

## 4. Transparencia en la global

Entrada: `transparencyMeasurement`. Cálculo: `calculatePublicAuditTransparencyV1` (`core/src/public-audit-transparency-v1.ts`), sin cambios: A 25, B+C 45, D 15; nota solo con la mitad o más de las señales aplicables medidas; «no aplica» cuando no hay nada que mirar.

| Estado de la ficha | En la global |
|---|---|
| Con cifra | Cuenta con peso 6 |
| «Sin nota» | No evaluada: global provisional |
| «No aplica» | Sale del peso y de la cobertura |

### 4.1 Un mismo hecho, una vez

Solo hay solape con Cumplimiento legal en el rechazo:

| Hecho | Resta en Legal | Señal de Transparencia que no vuelve a contar |
|---|---|---|
| La primera capa ofrece aceptar y no rechazar | `L4` fallado (25), sin `observation` o con `reject_only_behind_configure` | `TR-B1` (y `TR-B5` cuando puntúe) |
| Tras elegir el sustituto sigue el seguimiento | `L4` `substitute_*_continued_tracking`, o `L2` | `TR-B6` cuando puntúe |

- La exclusión solo vale si esa resta **entró de verdad en la global** (Legal evaluada). Si Legal no se puntúa, la señal cuenta en Transparencia.
- La ficha conserva su nota del método aprobado. La global usa la nota recalculada sin las señales excluidas (se recalcula; no se suman puntos a la cifra, por los techos). La cobertura de la ficha no cambia. Si las dos cifras difieren, la ficha dice: «En la nota global cuenta N: este hecho ya resta en Cumplimiento legal.» (texto provisional).
- `TR-A1`, `TR-B2`, `TR-B3`, `TR-B4` y `TR-C*` no restan en ninguna otra dimensión. «Paga o acepta» sigue sin restar en Legal; con `TR-B4`, `TR-B1` ya queda excluida por el método.
- Dentro de la ficha se mantienen las exclusiones actuales (A1/A2, B4/B1, B1/B3).

## 5. Topes por Transparencia

Condiciones comunes: hecho observado en **dos cargas concordantes**; lo «no medido», discordante, recortado o con `egressUnverified` no topa; el tope no depende de que la ficha tenga cifra; un tope es un máximo, no una resta, así que no duplica nada.

### 5.1 Qué señal mide cada caso y qué falta

| Caso | Tope | Señal y regla actual | ¿Dos cargas hoy? | ¿Se puede aplicar hoy? | Qué hace falta |
|---|---:|---|---|---|---|
| Sin política de privacidad | 50 | `TR-A1` detectada: `…transparency-privacy.ts` (`probePublicAuditV2PrivacyAbsence`), regla única de `TR-A1` | Sí (`secondLoad`, `loads_disagree`) | **Sí** | — |
| Rechazar no está en la primera capa | 50 | `L4` fallado por rechazo ausente: `publicAuditSingleScoreFirstLayerVerdictV1` (`core/src/public-audit-published-single-score-v1.ts`) sobre `consentNotice` | Sí (`loadsAgree`) | **Sí** | Excluir pago (`options` con `pay` sin `reject`) y los `L4` por sustituto |
| Rechazar exige más pasos | 50 | `TR-B1` (`…transparency-reading.ts`, `firstLayerRejection`): solo «no está en la primera capa»; no cuenta clics (`reject: null`) | No (una) | Solo lo que cubre la fila anterior | Abrir «Configurar» sin guardar, contar clics hasta rechazar, en dos cargas |
| Casillas premarcadas | 50 | `TR-B2`: `…transparency-toggles.ts`, casillas no necesarias visibles en la primera capa | No (una) | **No** | Releer las casillas en la segunda carga. El panel interior sigue sin mirarse |
| «Rechazar» camuflado | 50 | `TR-B3`: `…transparency-probes.ts` (`compareControls`): sin fondo ni borde frente a uno que sí, o área menor que la mitad | Sí | **Sí** | — (color y contraste no se miden) |
| Interés legítimo publicitario activado de serie | 50 | `…li-options-*.ts`: opciones «interés legítimo» activas; bandera `DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED` apagada en compose | No | **No** | Encender, clasificar qué finalidad es publicitaria (hoy no lo hace), abrir el panel sin guardar (F3 pendiente), dos cargas. Lo declarado en la GVL (`legIntPurposes`) no es «activado» |
| Scripts o rastreo ocultos no declarados | 50 | Hay captura de almacenamiento y catálogo de rastreadores; la lectura de la política (`…cookie-policy-passive-read.ts`) no se cruza con lo observado para esto | No | **No** | Leer completos aviso (todas las capas) y políticas, emparejar por nombre o proveedor, definir «oculto», dos cargas. Una política no leída nunca vale como «no declarado» |
| Cookies de seguimiento declaradas como necesarias | 50 | `…cookie-policy-cross-check*.ts` calcula la discrepancia de categoría con el catálogo, con pruebas, pero **no está conectado** | No | **No** | Conectarlo, admitir la categoría «necesaria» de la política o del CMP, solo cookies reconocidas como no exentas, dos cargas |
| Responsable sin identificar | 70 | `TR-D1`: siempre `not_measured` (sin adaptador) | No | **No** | Definir qué es «identificado» (razón social o nombre + contacto) y leerlo en la política o el aviso |
| Política rota | 70 | `TR-A2`: petición del documento desde la página (`checkDocument`); solo mismo origen; 401/403/407/429/451/503 y fallos de red quedan sin medir | No (una petición) | **No** | Repetir la petición en la segunda carga; enlaces externos siguen sin medir |
| Lista de terceros rota | 70 | Ninguna. `TR-A3` solo acredita que hay un control; `listStatus: unreadable` puede ser fallo nuestro | No | **No** | Pulsar «ver socios» (sin aceptar ni guardar) y observar error o vacío en dos cargas |
| Más de 250 socios declarados | 70 | `TR-C1`: cifra del aviso; sin ella, la de la cadena TC (decisión 28) | No (una) | **No** | Releer la cifra en la segunda carga; topa si las dos superan 250. Es criterio interno, nunca un límite legal |

Con lo que hay hoy se pueden aplicar **tres** casos (sin política, sin rechazo en primera capa y «Rechazar» camuflado). Los demás no se aplican hasta que exista su medición: no se estiman.

### 5.2 Contrato e interacción con los topes existentes

- Hoy: 39 (sin aviso y cookies no exentas, con imagen), 50 (rechazo no respetado; incumplimiento informativo, sin regla productora; certificado caducado). **Gana el más bajo**; nada se acumula.
- A igual máximo, se muestra primero el motivo con hallazgo acreditado; entre topes de Transparencia, el orden de la tabla.
- Motivos nuevos propuestos: `privacy_policy_not_located`, `reject_not_on_first_layer`, `reject_less_visible`, `preticked_boxes`, `reject_needs_more_steps`, `legitimate_interest_advertising_default`, `undeclared_tracking`, `tracking_declared_necessary` (50); `controller_not_identified`, `broken_policy_or_vendor_list`, `partners_over_250` (70).
- Un tope de Transparencia no crea hallazgo. `appliedCap.findingRef` lleva el código (`TR-A1`, `TR-B3`, `L4`…); el lector lo comprueba contra la señal o el control, no contra `findings`, y rechaza un informe que supere el tope que sus entradas activan.
- Falta de política: si algún día se acredita `informative_breach_accredited`, prevalece ese motivo (mismo 50).
- El mensaje del tope dice el hecho: «La nota se limita a N porque…», sin «incumple», «ilegal» ni «infracción».

## 6. Publicación y contrato

- `policyVersion`: `public-audit-score-v5`. Pesos por versión en `core/src/public-audit-single-score-v1.ts`; v3 y v4 conservan 35/35/10/20/0/0.
- Controles `A1` y `T1` (hoy siempre `not_evaluated`) pasan a llevar resta, igual que `R1`: `deduction = 100 − nota` que entra en la global. El lector la reproduce desde `accessibilityMeasurements` y `transparencyMeasurement`.
- `dimensions.accessibility` y `dimensions.transparency` llevan `scored`, `not_evaluated` o `not_applicable`. `transparency.score` es la de la ficha; si la contada difiere, `T1.deduction` es la contada.
- La web no calcula. En informes v5 desaparecen «No puntúa en esta versión» (NP-1) y «No cuenta en la nota global todavía».
- Actualizar en la misma unidad que su código: specs de nota única, accesibilidad («No se publica ninguna puntuación») y transparencia (decisiones 7, 17 y 26, criterios 7 y 11), y la explicación pública del método.

## 7. Unidades de implementación

En orden; cada una con sus pruebas en rojo primero. No se emite v5 hasta la U5.

| U | Alcance | Criterio de aceptación |
|---|---|---|
| U1 | core, puro: nota de Accesibilidad (§3) | Casos 100, 85, 60; 45 puntos medidos ⇒ sin nota; misma comprobación en dos perfiles resta una vez |
| U2 | core, puro: nota contada de Transparencia (§4.1) | `TR-B1`+`L4` con Legal puntuada cuenta una vez; con Legal sin puntuar, cuenta en Transparencia |
| U3 | core, puro: topes (§5) con los tres casos medibles | Nunca topa con `not_measured`; pago no topa; gana el más bajo |
| U4 | core: política v5, pesos, `A1`/`T1`, motivos y lector | v3 y v4 se leen idénticos (pruebas doradas); N01–N18 recalculados |
| U5 | worker: el ensamblador emite v5 | Tabla de las 7 webs con contenedores |
| U6 | web: fichas, topes, método y textos a la lista del abogado | 390 y 1440 px; sin términos prohibidos |
| U7 | worker: segunda lectura de casillas, socios y política rota | Discordancia ⇒ sin tope; fallo nuestro ⇒ sin tope |
| U8 | Conectar el cruce de la política (cookies declaradas necesarias) | Spec propia antes |
| U9 | Interés legítimo publicitario | Spec propia antes |
| U10 | Responsable, lista de terceros rota, clics hasta rechazar, rastreo no declarado | Una spec y una unidad por caso |

## 8. Las 7 webs: antes y después (cálculo sin cargar webs)

Fuente: `*.report.json` de `STACK7/int13-c16fd3cf` (26/12, base `c16fd3cf`). Transparencia calculada con la función real de `core`; Accesibilidad y global, con las reglas de esta spec. Dimensiones en orden Privacidad / Legal / Seguridad / Rendimiento / Accesibilidad / Transparencia. «ne» = no evaluada; «na» = no aplica; «prov.» = provisional.

| Web | Antes | Dimensiones (después) | Cobertura | Sin tope | Tope | **Después** |
|---|---|---|---:|---:|---|---|
| desarrolloseguro.org | 100 | 100/100/100/100/100/na | 100 | 100 | — | **100** |
| grumphya.com | 100 | 100/100/100/100/100/na | 100 | 100 | — | **100** |
| casarurallola.com | 39 | 100/50/81/100/100/ne | 94 | 80 | 39 (existente; además 50 sin política) | **39 prov.** |
| talentoypersonas.com | 50 | 100/0/81/63/85/100 | 100 | 61 | 50 (rechazo no respetado) | **50** |
| cubbe.es | 94 | 100/100/84/70/60/ne | 94 | 92 | — | **92 prov.** |
| bigmat.es | 90 prov. | 100/ne/74/84/60/ne | 62 | 87 | — | **87 prov.** |
| heraldo.es | 92 prov. | ne/100/87/72/100/ne | 62 | 93 | 70 **estimado**, solo tras U7 | **93 prov.** (con U7: **70**, estimado) |

Restas de Accesibilidad: talentoypersonas, zoom (15); cubbe, enlaces (25) y zoom (15); bigmat, campos (25) y zoom (15). En talentoypersonas el móvil no evaluó imágenes, campos ni enlaces (sí el escritorio).

Transparencia «ne»: medidas/aplicables casarurallola 1/11, cubbe 4/11, bigmat 1/12, heraldo 5/11. En heraldo quedan sin cifra «paga o acepta» (25) y 889 socios (30), 45 con el techo: por falta de una señal medida no entran en la nota.

**No calculable con estos datos** (los valores «después» son un máximo: si alguno se diera, habría tope): interés legítimo, rastreo no declarado, cookies declaradas necesarias, responsable, política o lista rota; y la segunda lectura de casillas (talentoypersonas y heraldo: no detectadas en la única lectura). El 70 de heraldo supone que la segunda carga confirma más de 250 socios.

## 9. Dudas para la central (se toma la opción conservadora mientras no responda)

- **P1.** Cuatro de las siete quedan provisionales, las cuatro también por Transparencia «Sin nota» (dos, solo por ella). Una nota provisional sale de rankings y comparativas (dictamen 40 P6). Propuesta: mantener la regla actual. Alternativa: que Transparencia «Sin nota» no marque provisional.
- **P2.** Mínimo de cobertura solo sobre las cuatro dimensiones de base (§2).
- **P3.** Cobertura de Accesibilidad de 50 puntos (§3). Con «100 menos restas», lo no medido no resta, y el dictamen #9 pide que «no evaluable» no sea favorable: se compensa con «provisional». Alternativa: exigir las seis medidas.
- **P4.** El dictamen #9 pone condiciones si la accesibilidad puntúa: criterios y pesos públicos, validación con casos positivos y negativos y tasa de falsos positivos. Las dos últimas no están hechas. Se anota para el abogado; la decisión de puntuar es del usuario.
- **P5.** Doble cifra de Transparencia cuando hay exclusión (§4.1). Alternativa: una sola cifra, ya sin el hecho repetido.
- **P6.** ¿Puntúa Transparencia con una resta acreditada aunque haya menos de la mitad medida (caso heraldo: 90 en vez de 93)? Propuesta: no; es el método aprobado.
- **P7.** «Rechazar exige más pasos» se cubre hoy solo como «no está en la primera capa». Un rechazo tras «Configurar» y uno inexistente topan igual.
