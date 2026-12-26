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
6. Transparencia «Sin nota» ⇒ global «Provisional», explicando qué falta.
7. Mínimo para publicar nota: 50 % **sobre las seis dimensiones**.
8. Accesibilidad **no puntúa** hasta validar las seis comprobaciones con casos positivos y negativos y tasa de falsos positivos (unidad previa, V0).
9. Una sola cifra de Transparencia, la completa, con una frase que diga que en la global no se resta dos veces.
10. Se sigue ampliando lo que Transparencia mide (§4.2).

## 2. Nota global

`N = Σ peso·nota / Σ peso` sobre las dimensiones evaluadas; redondeo `⌊N + 1/2⌋`; después, el tope más bajo. Una dimensión «no aplica» sale del numerador, del denominador y de la cobertura.

- **Cobertura:** por peso, con las seis dimensiones.
- **Mínimo para publicar nota:** cobertura ≥ 50 % sobre las seis. Consecuencia aceptada: Privacidad + Rendimiento + Accesibilidad + Transparencia (52) publica nota sin Legal ni Seguridad.
- **Provisional:** alguna dimensión con peso y aplicable sin evaluar (también Transparencia «Sin nota»), observación incompleta o pago pendiente. La marca «Provisional» propia de la ficha de Transparencia no hace provisional la global si la ficha tiene cifra.
- **Explicar qué falta** (texto provisional): «Nota provisional. Falta {parte}: {motivo}.» Para Transparencia: «Falta Transparencia: se pudieron comprobar N de M puntos, menos de la mitad. Sin comprobar: {lista en lenguaje llano de los títulos de las señales no medidas}.» Para otra dimensión se reutiliza el motivo que ya publica «Por qué una parte consta “No evaluada”».

## 3. Accesibilidad

**No puntúa hasta que V0 (§7.1) la dé por validada.** Mientras tanto no entra en la suma ni en el divisor y no marca la nota como provisional (es una validación nuestra pendiente, no algo que falte del sitio); en la cobertura cuenta como no evaluada.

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
- **Se muestra una sola cifra, la completa** del método aprobado. La suma de la global usa la nota recalculada sin las señales excluidas (se recalcula; no se suman puntos, por los techos), sin mostrarla como segunda cifra. Si difieren, la ficha dice: «En la nota global este hecho no se resta dos veces: ya cuenta en Cumplimiento legal.» (provisional). La cobertura de la ficha no cambia.
- `TR-A1`, `TR-B2`, `TR-B3`, `TR-B4` y `TR-C*` no restan en ninguna otra dimensión. «Paga o acepta» sigue sin restar en Legal; con `TR-B4`, `TR-B1` ya queda excluida por el método.
- Dentro de la ficha se mantienen las exclusiones actuales (A1/A2, B4/B1, B1/B3).

### 4.2 Medir más: unidades

Causas tomadas de `transparencyCauses` en el diagnóstico de `int13-c16fd3cf`. Cada unidad lleva su spec, prueba en rojo y validación con positivos y negativos antes de puntuar. Ninguna pulsa «Aceptar» ni «Guardar».

| U | Señales | Webs afectadas (causa hoy) | Qué hacer |
|---|---|---|---|
| M0 | `TR-B1`–`B5` | bigmat (`insufficient_evidence`, con `consentNotice` que sí ve «Rechazar») | **Primero diagnóstico:** publicar la causa exacta (carga incompleta, control ambiguo o lectura de controles fallida). El arreglo, después |
| M1 | `TR-A2` | talentoypersonas, cubbe, bigmat (`insufficient_evidence`); heraldo (`document_check_failed`) | Enlace externo o no comprobable: abrirlo como segunda carga de documento, mismo control de peticiones; diagnóstico del fallo de heraldo |
| M2 | `TR-A1` | cubbe (`clickable_control`) | Identificar el control sin pulsarlo (destino, `aria-controls`); si no se puede, sigue sin medir |
| M3 | `TR-B3` | cubbe | Comparar cuando hay más de un aceptar o rechazar: solo los del mismo aviso |
| M4 | `TR-A3`, `TR-A4` | talentoypersonas, cubbe, bigmat; heraldo (A4) | Acreditar la **ausencia**: abrir «Configurar» sin guardar y leer todas las capas, dos cargas |
| M5 | `TR-B1`, `TR-B2` panel | heraldo (B1) | Con el mismo panel: contar clics hasta rechazar y casillas premarcadas interiores |
| M6 | `TR-C2` | heraldo (lista ilegible) | Depende de la copia de la lista que carga el sitio; solo diagnóstico de por qué no es legible |
| M7 | `TR-D1`, `TR-D2` | las siete (`not_observed_by_version`) | Definir qué cuenta como responsable identificado y finalidades explicadas; leer aviso y política |
| M8 | (regla) | casarurallola: sin aviso, B y A3/A4 quedan «no medida» para siempre | Decidir si con ausencia de aviso confirmada pasan a «no aplica». Cambia el método aprobado: **pregunta** |

Efecto estimado (no calculado): heraldo está a una señal de tener cifra (5/11); con M1 quedaría Transparencia 55 y la global en torno a 90, o 70 con el tope de socios. cubbe necesita dos señales más (4/11) y bigmat cinco (1/12).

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

### 7.1 V0: validación de Accesibilidad (ejecutada el 26/12: **no pasa**)

- **Corpus permanente:** páginas sintéticas etiquetadas, positivas y negativas, para cada una de las seis comprobaciones, leídas con Chromium real por el mismo colector y evaluador que producción. La verdad de cada caso es la regla de la spec de accesibilidad y, donde difiera de HTML/ACCNAME/WCAG, se anota.
- **Webs reales:** las 7 autorizadas, solo cargar y observar en contenedor propio; revisión manual de todos los hallazgos y de una muestra de «superados».
- **Medida:** falsos positivos y falsos negativos por comprobación, en corpus y en real, sin mezclarlos. Las tasas reales son de esta muestra, no de la web en general.
- **Criterio para puntuar (propuesta):** ningún falso positivo en el corpus ni en los hallazgos reales revisados; los falsos negativos conocidos, listados y aceptados.

**Corpus** (86 casos; `worker/src/public-audit-v2-accessibility-validation*`; los defectos quedan como `it.fails`):

| Comprobación | Falsos positivos / negativos esperados sin hallazgo | Falsos negativos / casos con hallazgo | Defectos |
|---|---|---|---|
| Idioma | 0 / 3 | 0 / 4 | — |
| Título | 0 / 2 | 1 / 4 | toma el `<title>` de un SVG como título de página |
| Zoom | 1 / 5 | 3 / 7 | FP: `maximum-scale=-1`. FN: `user-scalable=0`; separador `;`; solo lee el primer meta |
| Imágenes | 3 / 11 | 2 / 7 | FP: imagen nombrada solo con `aria-label`, `aria-labelledby` o `title`. FN: shadow DOM; iframe del mismo origen |
| Campos | 0 / 10 | 0 / 11 | divergencia: nombre solo por `placeholder` o `title` es hallazgo por la regla propia, aunque el navegador sí lo nombra |
| Enlaces y botones | 0 / 12 | 1 / 10 | `input type=button` sin `value` |

**Webs reales** (7 webs, móvil y escritorio): idioma y título, sin hallazgos y correctos a la vista (no juzga que el idioma declarado sea el del texto). Zoom: hallazgos en 3 webs (6 de 14 páginas-perfil), 0 falsos positivos; las 4 restantes, 0 falsos negativos. Enlaces: solo cubbe (16 en móvil, 12 en escritorio), enlaces de solo imagen con `alt=""`; 0 falsos positivos en los 16 recortes revisados y coincide con una lectura independiente del DOM. Campos: 1 hallazgo (buscador de bigmat, nombre solo por `placeholder`): cierto según la regla propia, discutible según ACCNAME. Imágenes: sin hallazgos; la muestra de «superados» tiene nombre. Las tasas son de esta muestra.

**Defectos del colector**, más graves que los de cada regla:

1. **Lee justo tras `load`, sin esperar a que la página se pinte.** talentoypersonas en móvil se midió sobre la pantalla de carga (0 caracteres de texto, 1 imagen) y dio «superado» a imágenes, campos y enlaces; 5 s después había 30 enlaces, 6 botones y 9 campos (en otra pasada le ocurrió también a escritorio). Releída ya pintada, sigue sin hallazgos salvo el zoom: aquí el «superado» vacío acertó por casualidad.
2. **Un nodo retirado durante la lectura aborta la carga** (`DOM.describeNode: Could not find node with given id`; el reintento solo cubre `accessibility_dom_mismatch`). desarrolloseguro móvil quedó sin medir en 2 de 3 pasadas; el mensaje de producción va censurado y la causa se atribuye por la lectura de evidencia, que dio ese error.
3. **«Superado» sin ningún elemento evaluado**: con todos los campos ocultos (heraldo, cubbe, casarurallola) el resultado es igual que si se hubieran revisado.

**Veredicto:** con el criterio propuesto, Accesibilidad **no puede puntuar**: hay falsos positivos (imágenes, zoom) y el colector puede dar «superado» sobre una página sin pintar. Para volver a validar: corregir 1 y 2, decidir 3, corregir los FP de imágenes y zoom, y repetir este corpus y las 7 webs.

| U | Alcance | Criterio de aceptación |
|---|---|---|
| U1 | core, puro: nota de Accesibilidad (§3) | Casos 100, 85, 60; 45 puntos medidos ⇒ sin nota; misma comprobación en dos perfiles resta una vez |
| U2 | core, puro: nota contada de Transparencia (§4.1) | `TR-B1`+`L4` con Legal puntuada cuenta una vez; con Legal sin puntuar, cuenta en Transparencia |
| U3 | core, puro: topes (§5) con los tres casos medibles | Nunca topa con `not_measured`; pago no topa; gana el más bajo |
| U4 | core: política v5, pesos, `A1`/`T1`, motivos y lector | v3 y v4 se leen idénticos (pruebas doradas); N01–N18 recalculados |
| U5 | worker: el ensamblador emite v5 (con A solo si V0 la validó) | Tabla de las 7 webs con contenedores |
| U6 | web: fichas, «qué falta», topes, método y textos a la lista del abogado | 390 y 1440 px; sin términos prohibidos |
| U7 | worker: segunda lectura de casillas, socios y política rota | Discordancia ⇒ sin tope; fallo nuestro ⇒ sin tope |
| U8 | Conectar el cruce de la política (cookies declaradas necesarias) | Spec propia antes |
| U9 | Interés legítimo publicitario | Spec propia antes |
| U10 | Responsable, lista de terceros rota, clics hasta rechazar, rastreo no declarado | Una spec y una unidad por caso |
| M0–M8 | Medir más Transparencia (§4.2) | Por unidad |

## 8. Las 7 webs: antes y después (cálculo sin cargar webs)

Fuente: `*.report.json` de `STACK7/int13-c16fd3cf` (26/12, base `c16fd3cf`). Transparencia calculada con la función real de `core`; Accesibilidad y global, con las reglas de esta spec. Dimensiones en orden Privacidad / Legal / Seguridad / Rendimiento / Accesibilidad / Transparencia. «ne» = no evaluada; «na» = no aplica; «prov.» = provisional. Con el mínimo sobre las seis ninguna queda por debajo del 50 %.

| Web | Antes | Dimensiones | Tope | **Sin Accesibilidad** (hasta V0) · cobertura | **Con Accesibilidad validada** · cobertura |
|---|---|---|---|---|---|
| desarrolloseguro.org | 100 | 100/100/100/100/100/na | — | **100** · 94 | **100** · 100 |
| grumphya.com | 100 | 100/100/100/100/100/na | — | **100** · 94 | **100** · 100 |
| casarurallola.com | 39 | 100/50/81/100/100/ne | 39 (además 50 sin política) | **39 prov.** (sin tope 78) · 88 | **39 prov.** (sin tope 80) · 94 |
| talentoypersonas.com | 50 | 100/0/81/63/85/100 | 50 (rechazo no respetado) | **50** (sin tope 60) · 94 | **50** (sin tope 61) · 100 |
| cubbe.es | 94 | 100/100/84/70/60/ne | — | **94 prov.** · 88 | **92 prov.** · 94 |
| bigmat.es | 90 prov. | 100/ne/74/84/60/ne | — | **90 prov.** · 56 | **87 prov.** · 62 |
| heraldo.es | 92 prov. | ne/100/87/72/100/ne | 70 **estimado**, solo tras U7 | **92 prov.** · 56 | **93 prov.** · 62 (con U7: **70**, estimado) |

Restas de Accesibilidad: talentoypersonas, zoom (15); cubbe, enlaces (25) y zoom (15); bigmat, campos (25) y zoom (15). En talentoypersonas el móvil no evaluó imágenes, campos ni enlaces (sí el escritorio), y V0 muestra que se lee la pantalla de carga: su cifra de Accesibilidad no es fiable. La columna «con Accesibilidad» es solo ilustrativa mientras V0 no pase.

Transparencia «ne»: medidas/aplicables casarurallola 1/11, cubbe 4/11, bigmat 1/12, heraldo 5/11. En heraldo quedan sin cifra «paga o acepta» (25) y 889 socios (30), 45 con el techo: por falta de una señal medida no entran en la nota.

**No calculable con estos datos** (los valores «después» son un máximo: si alguno se diera, habría tope): interés legítimo, rastreo no declarado, cookies declaradas necesarias, responsable, política o lista rota; y la segunda lectura de casillas (talentoypersonas y heraldo: no detectadas en la única lectura). El 70 de heraldo supone que la segunda carga confirma más de 250 socios.

## 9. Dudas abiertas (se toma la opción conservadora)

- **Q1.** Criterio de aprobación de V0 (§7.1): cero falsos positivos. No estaba fijado.
- **Q2.** Accesibilidad sin validar cuenta en la cobertura como no evaluada pero no marca provisional (§3).
- **Q3.** Cobertura de Accesibilidad de 50 puntos (§3). Lo no medido no resta y el dictamen #9 pide que «no evaluable» no sea favorable: se compensa con «provisional». Alternativa: exigir las seis medidas.
- **Q4.** El dictamen #9 pide además criterios y pesos públicos si la accesibilidad puntúa: U6 publica el método.
- **Q5.** ¿Puntúa Transparencia con una resta acreditada aunque haya menos de la mitad medida? Propuesta: no (método aprobado).
- **Q6.** «Rechazar exige más pasos» se cubre hoy solo como «no está en la primera capa».
- **Q7.** M8: ¿sin aviso confirmado, B y A3/A4 pasan a «no aplica»?
