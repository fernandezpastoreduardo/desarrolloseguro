# V2: rediseño del informe público (resumen y vistas por tema)

Estado: **en implementación** (2026-12-26): RD-1, RD-2, RD-3, RD-4, RD-5, RD-6, RD-7 y RD-15 (apagada) hechas. Lámina aprobada: «informe V2 en móvil» del 2026-12-26 (no está en el repositorio). Donde esta spec y la lámina difieren, manda esta spec: la lámina es anterior a las decisiones de §1 y algunos de sus textos no respetan literales vigentes (§7).

## 1. Decisiones del usuario (2026-12-26)

| # | Decisión |
|---|---|
| R1 | Vista principal de resumen y una vista por tema. Los hallazgos jurídicos acreditados y «Normativa y procedimiento» están en la principal. |
| R2 | Nota global visible; «Provisional» y la parte que falta, al mismo nivel que la cifra. |
| R3 | «Qué puedes hacer» solo para quien visita, con consejos ligados a lo observado. No hay pestaña «Es mi web». |
| R4 | «Lo que debes saber»: todos los incumplimientos acreditados, sin tope; otros hechos solo mientras el total no pase de 4. |
| R5 | Rótulo «Hallazgo jurídico acreditado», con una frase llana encima. |
| R6 | Accesibilidad y Transparencia no se retiran: grupo «aún no puntúan». Puntuarán pronto y el diseño lo admite sin rehacerse. |
| R7 | Las restas de Transparencia van plegadas y marcadas como que aún no cuentan. |
| R8 | Arriba, aviso de que solo se analiza la portada. |
| R9 | Los textos nuevos son provisionales y se listan para el abogado. |
| R10 | Nada legalmente obligatorio desaparece y no se afirma nada no acreditado. |
| R11 | Solo se conservan el logotipo y el turquesa oscuro. SCSS, sin dependencias nuevas, SOLID, Lighthouse ≥ 96. |
| R12 | (Respuesta a P3) El informe se dirige a quien visita: se quitan los «Qué hacer» dirigidos al titular en los hallazgos, salvo las dos frases que forman parte de literales del dictamen 43 §12 (ver RD-2 y P12). |
| R13 | (Respuesta a P9) Ante envíos antes de elegir o tras rechazar, el único consejo al visitante es reclamar ante la AEPD, con enlace a su sede y sin hablar de sanciones. Ni protección del navegador ni ejercicio de derechos. |
| R14 | (P10) Una vista única «Evidencias técnicas» reúne cookies, peticiones, dominios, cabeceras, huellas y horas hoy dispersas. |
| R15 | (P11) Aprobado el orden de los otros hechos de RD-2. |
| R16 | (P13) El consejo de la AEPD solo con incumplimiento acreditado. |
| R17 | (P5) Los pendientes de confirmar y las pistas de revisión van en la vista de su tema, no en el resumen. |
| R18 | (P6) El interés legítimo va en «Cookies y aviso». |
| R19 | P1, P2, P4, P7, P8 y P12 se consultarán al abogado más adelante; entretanto valen los textos actuales y los provisionales. |
| R20 | El listado de datos que la web declara recoger si aceptas es un hallazgo importante de **Transparencia**, no jurídico: hueco propio tras los jurídicos, visible siempre que haya dato, fuera del tope de «Lo que debes saber» (RD-15). |

## 2. Qué sustituye de `public-audit-v2-report-ui.md`

| Decisión o sección anterior | Cambio |
|---|---|
| D-UI-4 (sin anclas ni índice; todo en secuencia) y criterio 2a | Sustituida por vistas propias (norma 28). Sigue sin haber anclas ni índice de anclas: «Ver con detalle» navega a vistas. |
| §6.2, orden de bloques en una sola vista | Sustituido por §3 y §4 de esta spec. |
| UI-22 (rejilla de seis «Notas por partes») y §11.1 (presentación) | Sustituida por dos grupos de filas (RD-4). Los literales de §11 y de los dictámenes 43, 44 y 53 no cambian. |
| «Lo más importante», máximo 3 puntos, y Lote 12 (apartado de Transparencia) | Sustituidos por «Lo que debes saber» (RD-2). |
| T6-2 (etapa de consentimiento como cabecera del recorrido) | La cabecera y sus literales pasan sin cambios a la vista «Cookies y aviso». |
| T6-1e, punto 3 (ficha de recuento junto a la nota) | El recuento aprobado pasa a encabezar el bloque de hallazgos; las fichas 0/0/4 pasan a «Cómo lo medimos». |
| §4.4, etiqueta «Medido» como respuesta | Donde hay resultado se muestra el resultado (RD-12). |

Siguen vigentes: D-UI-2, D-UI-3, D-UI-6, D-UI-7, D-UI-8, §5 (textos literales y vocabulario), §6.1 (progreso) y las reglas de accesibilidad y privacidad de §3.

## 3. Modelo de vistas

- **Ruta:** la actual `/app/v2/?audit-report=<id>&audit-host=<dominio>` es el resumen. Una vista de tema añade `audit-view=<slug>`. Slugs: `cookies`, `conexiones`, `seguridad`, `velocidad`, `accesibilidad`, `transparencia`, `metodo`, `evidencias`. Un slug desconocido muestra el resumen.
- Cambiar de vista usa `pushState` sin recargar ni volver a pedir el informe; «Atrás» vuelve a la anterior. Recargar una vista la reconstruye desde la URL. No se guarda nada en el navegador.
- Cada vista tiene un único `h1`, que recibe el foco al abrirse, y un enlace «‹ <dominio>» al resumen. La cabecera y el pie son los del sitio.
- Cada vista abre con su resultado en llano y un recurso visual (norma 29); lo técnico va en plegables cerrados.
- Una vista sin datos en el informe no aparece en «Ver con detalle».
- **Arquitectura:** el registro de bloques (`report/report-block-registry.tsx`) gana el campo `view` (`summary` o slug). Las rutas se amplían en `public-audit-v2-routes.ts`. Presentadores puros, un componente y un `.scss` por responsabilidad.
- **Transición:** mientras un bloque no tenga su vista implementada, se queda en el resumen como hoy. Por eso cada unidad se puede desplegar sola sin que nada desaparezca.

## 4. Unidades, por orden de valor visible

Orden y dependencias: RD-1 a RD-4 son independientes entre sí. RD-5 crea las vistas; RD-6 y RD-8 a RD-12 dependen de RD-5 (RD-12, además, de RD-3). RD-14 depende de RD-5 y va antes de RD-13. RD-7 es independiente. RD-13 va al final.

Rutas relativas a `apps/desarrollo-seguro/web/`; `…` es `src/public-audit-v2`.

### Requisitos comunes a todas las unidades

- Especificación, código, pruebas, `doc/` y lista del abogado en el mismo commit.
- Pruebas de presentador y de componente; identidad de literales (`…/legal-texts/`) y vocabulario publicado (`…/test-support/published-vocabulary.ts`) sobre todas las fixtures.
- Fixtures anonimizadas a partir de informes reales en `e2e/fixtures/real-reports/`: con hallazgos jurídicos, pagar o aceptar y sin aviso exigible; además sin nota, HTTP sin cifra, metodología anterior, rúbrica anterior e informe V1.
- E2e en 390×844 y 1440×900, claro y oscuro: `scrollWidth === innerWidth`, teclado, cero peticiones externas y sin `a[href^="#"]`.
- Lighthouse `v2-report` (y cada vista nueva en `scripts/lighthouse-targets.mjs` de la raíz) ≥ 96 en Rendimiento, Accesibilidad y Buenas prácticas, móvil y escritorio.
- Nada de `/app/` V1, worker, API, core ni puntuación. Sin dependencias nuevas.

### RD-1. Primera pantalla: portada, nota y lo que falta

- **Alcance:** aviso RS-1 encima del dominio (R8), con la misma fecha y hora que hoy muestra la cabecera. Anillo compacto junto a «Evaluación global: N de 100», chip «Provisional», «N de M comprobaciones que puntúan resueltas.», la frase de lo que falta (RS-2) y el pie de metodología. «Destino final observado» y «Lo que no se pudo medir no suma ni resta.» pasan al bloque de método actual.
- **Archivos:** `…/report/blocks/verdict-{header,block,score-notes,presenter}.ts(x)`, `verdict.scss`, `dimension-missing-presenter.ts`, `method-block.tsx`, `…/copy/verdict-copy.ts`.
- **Aceptación:** (1) a 390×844 se ven sin desplazarse el aviso de portada, el dominio, la cifra, «Provisional» y la frase de lo que falta; (2) RS-2 sale solo si el único motivo de la parte que falta es que no se pudo probar el rechazo; con otro motivo se muestran las frases actuales de `missingReasons` sin reescribirlas; (3) siguen íntegros y a la vista: tope D3 entero con su enlace, notas NOTA-1 a NOTA-4 y L4, aviso HTTP T1, D4, D5, D6, «Rúbrica anterior», lista de observaciones que bloquean la nota (P-5) y «No es una certificación ni un sello.»; (4) sin cifra no se pinta anillo numérico.
- **Pruebas:** specs `verdict-*` actualizadas; e2e `public-audit-v2-verdict-score` y `report-mobile` con medida del pliegue.
- **Hecho:** cada frase de lo que falta sale una sola vez: la que se dice bajo la nota no se repite en «Notas por partes». La alternativa de pago cuenta como motivo propio y conserva su frase (no se sustituye por RS-2).

### RD-2. «Lo que debes saber»

- **Alcance:** sustituye a «Lo más importante». Una tarjeta de una frase por hecho, con pictograma. Primero todos los hallazgos `legal` acreditados (rótulo «Hallazgo jurídico acreditado»). Después, mientras el total sea menor de 4 y en este orden: (a) oferta de pago o botón sustituto del primer paso; (b) sin aviso exigible (literal A1); (c) peticiones a terceros antes de elegir; (d) socios declarados (251 o más); (e) hallazgos técnicos acreditados, con las cabeceras agrupadas en un punto; (f) tiempo del contenido principal en móvil, solo si el informe ya lo valora «Mala».
- **Textos:** (a) título y literal del dictamen 53, punto 12, o REJ2/L4 según el caso; (d) «Número elevado de socios declarados» y su literal; (c) RS-5 y RS-6; (f) RS-7. Las siglas (HSTS, nosniff) no salen aquí.
- **Reglas de (c):** el total es el de filas `third_party_request` de `before_consent`. Se nombran solo proveedores de catálogo curado; las filas `unclassified_tracker` no se presentan como «no están en el catálogo» ni como identificadas. Si alguna petición no llegó a completarse, se dice «intentó hacer». «No vimos cookies de seguimiento al entrar.» solo con `trackingOrder === "no_tracking_cookies"`.
- **«Qué hacer» del titular (R12):** se quitan de todos los hallazgos, jurídicos y técnicos (cabeceras, TLS, textos de respaldo y variantes SA-1 y SA-2), y no se trasladan a otro bloque ni vista. **Excepción:** el dictamen 43 §12 incluye la frase «Qué hacer» dentro de dos literales aprobados, que no se recortan sin el abogado (P12): (i) seguimiento antes de elegir con aviso visible y (ii) seguimiento que sigue tras rechazar. Solo esas dos se conservan, a la vista en su tarjeta. Los literales del dictamen 52 no traen «Qué hacer».
- **Sin hallazgos:** «Sin hallazgos acreditados. …» completo (dictamen 43 §12), o las variantes actuales `pending` e `incomplete`.
- **Archivos:** `…/report/blocks/key-points-{presenter,block}.ts(x)`, `key-points.scss`, `…/copy/key-points-copy.ts`; una fuente por tipo de hecho en `…/report/blocks/facts/` y un selector que aplica el orden y el tope.
- **Aceptación:** con 5 hallazgos jurídicos salen los 5 y ningún otro hecho; con 2 jurídicos, como máximo 2 más; sin jurídicos, hasta 4; no aparece «según el orden de la metodología» ni «Hay N hechos más» para los jurídicos; los hechos que no caben siguen en su bloque o vista.
- **Pruebas:** `key-points-presenter.spec.ts` parametrizada por combinaciones; casos reales de pagar o aceptar y de dos hallazgos jurídicos.
- **Hecho:** el botón sustituto (REJ2) no se repite si ya lo dicen la nota L4 o el hallazgo de persistencia. «Hay N hechos más…» solo cuenta técnicos que no caben tras otro técnico que sí salió. El destacado de datos declarados (RD-15) no cuenta para el tope.

### RD-15. Datos que la web declara recoger (Transparencia)

- **Alcance:** destacado propio en el resumen, después de los hallazgos jurídicos y antes de «Lo que debes saber» (R20). Rótulo «Transparencia»: sin «Hallazgo jurídico acreditado», precepto, organismo, «Qué hacer», AEPD ni lenguaje de incumplimiento, y no cuenta en el recuento de incumplimientos ni en el tope de cuatro. Lista corta de cuatro y el resto en «Ver todo»; solo nombres de datos, sin citas ni destinatarios.
- **Contrato** (opcional, `transparencyMeasurement.declaredData`; ausente = no pintar): `status` `"declared" | "none_recognized" | "unreadable" | "not_applicable"`; `reason` `null | "no_notice" | "no_accept_option" | "notice_unread" | "time_limit" | "read_error"`; `sourcesRead` `("notice" | "panel")[]`; `sourcesNotRead` `{source, reason: "time_limit" | "read_error" | "not_offered"}[]`; `items` `{code, recipients: ("partners" | "providers" | "third_parties" | "collaborators")[] no vacío, sources: ("notice" | "panel")[] no vacío}[]`. `declared` ⇔ `items` no vacío.
- **Orden de pintado:** `precise_location`, `location`, `browsing_data`, `ip_address`, `cookie_identifiers`, `unique_identifiers`, `device_identifiers`, `device_characteristics`, `devices_used`, `interactions`, `profile_data`, `email`, `phone`, `name`, `registration_data`, `personal_data`.
- Solo `declared` pinta. Con alguna fuente sin leer por `time_limit` o `read_error` se dice que puede faltar algo (RS-18).
- **Pendiente (motor):** `core` valida las claves de `transparencyMeasurement` de forma cerrada; hay que añadir `declaredData` a su contrato antes de publicarlo, o el informe no se podrá mostrar.

### RD-3. Hallazgos jurídicos y normativa arriba

- **Alcance:** el bloque «Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro» y «Normativa y procedimiento» pasan a ir justo después de la nota y sin plegar (R1). Encima de cada tarjeta, la frase llana (R5), reutilizando solo los títulos vigentes de `key-points-copy.ts`; un código sin frase propia muestra solo su título actual. El recuento «N hallazgos jurídicos acreditados» encabeza el bloque.
- Las tarjetas completas sustituyen, para los hallazgos jurídicos, a las tarjetas cortas de «Lo que debes saber»: cada hallazgo aparece una vez en el resumen.
- **No cambia:** las dos frases «Qué hacer» del dictamen 43 §12 (RD-2), título, «Se ha acreditado un hecho incompatible…», descripción, requisito, vía de actuación, fecha, condiciones, descargo en cada tarjeta, severidad como criterio interno, fuentes, aviso de ausencia de aviso y bloque común una sola vez.
- **Archivos:** `…/report/{report-layout.tsx,report-block-registry.tsx,public-audit-report-findings-section.tsx,deferred-report-blocks.tsx}`, `…/report/blocks/legal-findings-{block,presenter}.ts(x)`.
- **Aceptación:** primer elemento tras la nota y el aviso de la nota; ningún `details` contiene un hallazgo jurídico ni el bloque común; «Consultar el hallazgo que determina este límite.» sigue enfocando su tarjeta; sin candidatos convertidos en hallazgo.
- **Pruebas:** `legal-findings-block.spec`, `public-audit-report-legal-finding.spec`, `verdict-coverage-cap-link.spec`, e2e de enfoque.
- **Hecho:** los dos literales del dictamen 43 §12 se muestran completos en su tarjeta («Qué pasa» y «Qué hacer»), tal como salían en «Lo más importante». Las tarjetas cortas jurídicas salen de ese apartado; sus variantes sin aviso o sin saberlo (SA-1 y SA-2) quedan reducidas a la frase llana (R12).

### RD-4. Notas por partes en dos grupos

- **Alcance:** filas con barra para las partes que puntúan y un grupo aparte «Aún no puntúan: no cambian la nota» (RS-8) para las que no. La pertenencia la decide el presentador a partir del informe (dimensión con peso o sin él), no una lista fija en el componente: cuando Accesibilidad o Transparencia puntúen, pasan al primer grupo sin tocar la maquetación.
- **No cambia:** «No evaluada», «No concluyente» y «No aplica» con su sentido; la frase del dictamen 53, punto 17; la nota de alcance de Privacidad junto a Privacidad; la frase de dos hechos diferenciados; `missingReasons`; «No cuenta en la nota global todavía»; el subtítulo y la frase sin cifras del dictamen #15 cuando no hay `dimensions`.
- Privacidad sin cifra se muestra con su estado vigente. La nota provisional de Privacidad con lo observado antes de elegir **no** se anuncia hasta que el motor la calcule.
- **Archivos:** `…/report/blocks/dimension-summary-{block,item,model}.ts(x)`, `security-dimension-row.tsx`, `dimension-summary.scss`, `…/copy/dimension-summary-copy.ts`.
- **Aceptación:** sin cifra no hay barra ni 0; una fixture sintética con Transparencia puntuando la coloca en el primer grupo; lector de pantalla «Parte: valor o estado».
- **Pruebas:** specs `dimension-summary-*`, `security-dimension-card`, `single-global-figure`.
- **Hecho:** la pertenencia sale de `dimension-grouping-presenter.ts`: con nota única, las claves con peso o con estado `scored`; sin ella, Privacidad, Cumplimiento legal y Rendimiento (y Seguridad con la rúbrica V3). Sin notas publicadas no hay grupos.

### RD-5. Vistas propias y «Cookies y aviso»

- **Alcance:** infraestructura de §3, lista «Ver con detalle» y primera vista. Recorrido de tres pasos (al entrar; el aviso y sus botones; tras rechazar) que une «El aviso de cookies» y «Qué guarda tu navegador» (ambas fases), con tres cifras, proveedores reconocidos y plegables de dominios, tabla de evidencias y condiciones. «Tras aceptar» y «Tras retirar» quedan como la línea aprobada (dictamen 43 §15). Aquí van también las opciones de interés legítimo (literal del dictamen 6; R18).
- **No cambia:** literales de la etapa de consentimiento (dictamen 16), oferta del primer paso, frase de la alternativa de pago (una vez en la vista), «Se publican nombres… Nunca se publican sus valores.», nota de claves no reconocidas, «sin atribuirles finalidad ni acusación», fecha y condiciones junto al dato.
- **Archivos:** `…/public-audit-v2-routes.ts`, `…/public-audit-v2-page.tsx`, `…/report/{report-view,report-layout,report-block,report-block-registry}.ts(x)`, nueva carpeta `…/report/views/`, `consent-journey-*`, `consent-notice-*`, `public-audit-report-browser-state-section.tsx`, `browser-state-*`, `legitimate-interest-*`.
- **Aceptación:** criterios de §3; el bloque sale del resumen y está íntegro en la vista; una sola petición de informe al navegar.
- **Pruebas:** `public-audit-v2-routes.spec`, e2e nuevo de navegación (atrás, recarga, foco, slug inválido).

- **Hecho:** la vista reutiliza los bloques actuales en tres pasos numerados (sin reescribir sus textos). Pendientes de cookies: códigos `tracking_*` (salvo los de peticiones), `analytics_*`, `consent_*`, `no_notice_*` y las pistas de almacenamiento y de señales de consentimiento. La vista va en la URL (`audit-view`), sin guardar nada en el navegador.
- **Pendientes y pistas (R17):** cada unidad de vista (RD-5, RD-6, RD-10 y las demás que tengan) se lleva los de su tema, con su rótulo y literales actuales, sin presentarlos como acreditados; `pending-findings-*` los filtra por tema. Uno sin vista propia se queda en el resumen.

### RD-6. «Con quién se conecta»

- **Alcance:** vista con los terceros agrupados por empresa y categoría cuando el catálogo curado las reconoce, el resto en un grupo sin atribución y la lista dominio a dominio plegada. Recoge «Datos y destinatarios».
- **Aceptación:** la suma de grupos es el total; no se deduce empresa por el nombre del dominio; no se afirma qué recibió ni qué hizo cada empresa; declaraciones del CMP siempre atribuidas al sitio.
- **Archivos:** `data-flows-{block,presenter}.ts(x)`, `data-flows.scss`, `browser-state-provider-names.ts`.
- **Pruebas:** presentador de agrupación; fixture con 26 dominios.
- **Hecho:** total de dominios de terceros observados, una barra por proveedor reconocido (con su categoría) y «no identificado» para el resto; el catálogo no tiene empresa, así que se agrupa por servicio. Un dominio con dos proveedores reconocidos cuenta una vez, en un grupo que los nombra. La lista dominio a dominio queda plegada. Las pistas y pendientes de peticiones pasan a esta vista.
- **Rendimiento:** cada vista abre con una frase de entrada (RS-21) en su cabecera; es el mayor texto pintado antes de que lleguen los bloques diferidos y sin ella las vistas quedaban en 94-95 en móvil.

### RD-7. «Qué puedes hacer»

- **Alcance:** bloque del resumen para quien visita (R3). Dos consejos, excluyentes y en este orden: (1) con un hallazgo jurídico acreditado de seguimiento antes de elegir o tras rechazar, **solo** RS-15 (R13), con enlace a la sede de la AEPD (`https://sedeaepd.gob.es/`, comprobarlo en un navegador al implementar); (2) si no lo hay, RS-10, cuando el aviso ofrecía aceptar y pagar y además «Configurar». Sin consejo aplicable, no se pinta el bloque. Las peticiones a terceros sin hallazgo acreditado no activan RS-15 (R16).
- Este bloque no usa los «Qué hacer» del titular (R12).
- **Archivos:** nuevos `…/report/blocks/visitor-advice-{presenter,block}.ts(x)` y `…/copy/visitor-advice-copy.ts`.
- **Aceptación:** cada consejo declara la observación que lo activa; prueba negativa sin ella; ningún consejo afirma el efecto de una opción no probada; con RS-15 no sale ningún otro consejo, y el texto no menciona sanciones, multas, protección del navegador ni ejercicio de derechos; el enlace es un `a` normal, sin parámetros con datos del informe.
- **Hecho:** `visitor-advice-presenter.ts` activa RS-15 con cualquier hallazgo `tracking_*` o `no_notice_unexempt_cookies_before_choice` acreditado y jurídico (decisión del usuario: «solo con incumplimiento acreditado»).

### RD-8. Vista «Transparencia»

- **Alcance:** mover el bloque a su vista. «Resta N puntos» y «Restaría N puntos», la nota de máximos y «N de M comprobaciones aplicables medidas» van en un plegable rotulado RS-13. Sigue visible «No cuenta en la nota global todavía».
- **Aceptación:** ningún «Restaría» visible con el plegable cerrado; título y texto de cada señal y literales de socios y de la fuente, a la vista; con la dimensión puntuando, el rótulo «aún no cuenta» desaparece según el dato.
- **Archivos:** `transparency-{block,presenter}.ts(x)`, `transparency.scss`, `…/copy/transparency-copy.ts`.

### RD-9. Vista «Velocidad»

- **Alcance:** una frase y dos cifras de móvil; el resto de métricas, plegado.
- **No cambia:** los literales B1 a B11 del dictamen 18, visibles donde hoy lo están; «Sin dato», nunca cero; medición parcial (PERF3).
- **Archivos:** `performance-{block,profile-card,presenter,technical}.ts(x)`, `performance.scss`.
- **Aceptación:** texto global «Mediciones realizadas en condiciones de prueba…» visible; perfiles no medidos sin cifra.

### RD-10. Vista «Seguridad»

- **Alcance:** cada comprobación de conexión y cabeceras con su resultado en vez de «Medido», los hallazgos técnicos, sin «Qué hacer» del titular (R12), y el detalle de cabeceras y TLS plegado. Se mueven «Seguridad de la conexión» y «Otros hechos acreditados».
- **Aceptación:** el enlace del tope con destino técnico abre la vista, despliega y enfoca la tarjeta (cambia T6-1d); «cifrada y certificado válido» solo si ese es el resultado; una comprobación sin medir no se muestra como correcta; literales del dictamen 53, punto 15.
- **Archivos:** `connection-security-*`, `technical-findings-*`, `check-row-list.*`, `focus-report-target.ts`, `verdict-caps.tsx`.

### RD-11. Vista «Accesibilidad»

- **Alcance:** mover el bloque a su vista, con «Todavía no puntúa» (RS-14).
- **No cambia:** nada de lo visible del dictamen 18 (alcances, limitaciones con A10, A8, revisión y rectificación) ni el plegado parcial A11. Sin marcas de aprobado ni resumen nuevo de «sin incidencias».
- **Archivos:** `accessibility-*`.
- **Aceptación:** mismos textos y mismo estado de plegado que antes de mover; el enlace de rectificación presente.

### RD-12. Vista «Cómo lo medimos y sus límites»

- **Alcance:** cobertura, cronología, redirecciones, destino final, recuentos, «Cómo se formó la nota», versiones, fuentes, normas de medición y el descargo «El resultado describe esta observación acotada…». Se quita «Alcance: Control DS-CONSENT-01» del texto visible (queda en el detalle técnico) y las líneas sueltas «Medido» y «Lo comprobamos y el resultado es el que ves.».
- **Aceptación:** la columna «No medido o incompleto» sigue apareciendo cuando hay huecos; reconocimiento visual asistido y su descargo breve se muestran junto a la observación que sustentan, no solo aquí; el resumen enlaza siempre a esta vista.
- **Archivos:** `method-*`, `coverage-*`, `sources-*`, `score-basis-*`.

### RD-14. Vista «Evidencias técnicas»

- **Alcance:** una sola vista (R14) para quien quiere comprobar o reproducir: cookies y claves de almacenamiento, peticiones y dominios, cabeceras y TLS, huellas y referencias de evidencia, y horas de observación, por fase. Las tablas plegadas en las vistas de tema pasan aquí y cada tema enlaza a esta vista; hasta que exista, se quedan donde estén.
- **No cambia:** solo se muestra lo que el informe ya publica (nunca valores, URLs completas ni nombres de claves no reconocidas). La fecha y las condiciones de medición siguen además junto a cada hallazgo y cada dato, y las referencias de evidencia siguen en «Normativa y procedimiento».
- **Archivos:** nueva `…/report/views/evidence-*`, `public-audit-v2-routes.ts`, `browser-state-table.tsx`, `connection-security-evidence.ts`, `ui/responsive-table.*`, `scripts/lighthouse-targets.mjs`.
- **Aceptación:** cada fila de `evidence` del informe aparece una vez; tablas sin desbordamiento a 390 px; secciones plegadas por tipo; sin datos, la vista no aparece en «Ver con detalle».
- **Pruebas:** presentador (completitud y privacidad), componente y e2e de navegación.

### RD-13. Cierre visual y jerga

- **Alcance:** retirar estilos y componentes sin uso, aplicar la identidad nueva a lo que quede (R11), revisar las fuentes en inglés (se muestran marcadas con `lang="en"` si son título oficial) y actualizar `doc/`.
- **Aceptación:** sin SCSS ni componentes huérfanos; sin literales de color; recorrido completo del resumen y las ocho vistas en 390 y 1440; Sonar local.

## 5. Dónde queda cada bloque actual

| Bloque o texto actual | Destino | Unidad |
|---|---|---|
| Cabecera: dominio, fecha, estado de la observación | Resumen | RD-1 |
| Destino final observado | Método | RD-1, RD-12 |
| «Observación completa; nota provisional» (dictamen 52) | Resumen, junto a la nota (P2) | RD-1 |
| Nota, «Provisional», cobertura, pie de metodología, «No es una certificación…» | Resumen | RD-1 |
| Tope D3 y enlace; notas NOTA y L4; T1; D4; D5; D6; «Rúbrica anterior»; bloqueos P-5 | Resumen | RD-1 |
| «Lo que no se pudo medir no suma ni resta.» | Método | RD-1 |
| «Lo más importante» y notas de Transparencia | «Lo que debes saber» | RD-2 |
| «Qué hacer» del titular | Se quita (R12); quedan las dos frases del dictamen 43 §12 en su tarjeta jurídica | RD-2 |
| Hallazgos jurídicos, ausencia de aviso y su descargo | Resumen, sin plegar | RD-3 |
| Normativa y procedimiento, con rectificación | Resumen, sin plegar, una vez | RD-3 |
| Pendientes de confirmar y pistas de revisión | La vista de su tema (R17); en el resumen hasta que exista | RD-5, RD-6, RD-10 |
| «Antes de elegir no concluyente» (explica la falta de cifra) | Resumen, junto a la nota | RD-1 |
| Notas por partes | Resumen | RD-4 |
| Fichas de recuento y descargo de observación acotada | Método | RD-12 |
| El aviso de cookies y etapa de consentimiento | Cookies y aviso | RD-5 |
| Qué guarda tu navegador (antes y tras rechazar) | Cookies y aviso | RD-5 |
| Opciones de interés legítimo | Cookies y aviso (R18) | RD-5 |
| Datos y destinatarios | Con quién se conecta | RD-6 |
| Transparencia | Transparencia | RD-8 |
| Rendimiento | Velocidad | RD-9 |
| Seguridad de la conexión y otros hechos acreditados | Seguridad | RD-10 |
| Accesibilidad | Accesibilidad | RD-11 |
| Cómo se formó la nota, cobertura, método, fuentes | Cómo lo medimos | RD-12 |
| Tablas de evidencias, dominios uno a uno, cabeceras y TLS, huellas y horas | Evidencias técnicas | RD-14 |
| «Analizar otra web», «Volver a analizar esta», aviso de informe existente | Resumen | — |
| «Solicitar revisión o rectificación» | Pie del resumen y donde hoy figura | RD-1 |

## 6. Textos nuevos (provisionales, para el abogado)

Se copian a `textos-a-comprobar-por-el-abogado.md` con estos identificadores al implementar su unidad.

| Id | Texto |
|---|---|
| RS-1 | Analizamos solo la portada de esta web, el {fecha} a las {hora} UTC. |
| RS-2 | Falta la parte de {Parte}: no pudimos comprobar qué ocurre después de rechazar. |
| RS-3 | Lo que debes saber |
| RS-5 | Antes de elegir, el navegador de prueba hizo {n} peticiones a terceros. (variante: «intentó hacer») |
| RS-6 | Identificamos el proveedor de {k}: {nombres} ({categorías}). Del resto no indicamos proveedor ni finalidad. |
| RS-7 | En un móvil de prueba, lo principal de la página tardó {x} segundos en verse. |
| RS-8 | Aún no puntúan: no cambian la nota |
| RS-9 | Qué puedes hacer |
| RS-10 | Además de aceptar o pagar, el aviso tenía la opción «Configurar». No comprobamos qué ocurre al usarla. |
| RS-11 | Ver con detalle · Cookies y aviso · Con quién se conecta · Seguridad · Velocidad · Accesibilidad · Transparencia · Cómo lo medimos y sus límites · Evidencias técnicas |
| RS-12 | Al entrar, sin tocar nada · A los {s} segundos apareció el aviso · Quién aparece antes de elegir |
| RS-13 | Lo que restaría cuando esta parte puntúe (aún no cuenta) |
| RS-14 | Todavía no puntúa |
| RS-15 | Puedes reclamar ante la Agencia Española de Protección de Datos (AEPD). |

(No hay RS-4: las frases llanas de los hallazgos son las ya vigentes.)

## 7. Donde la lámina no se sigue

- El tope va con el literal completo, no con la versión corta.
- El descargo largo sigue en cada tarjeta hasta que el abogado autorice mostrarlo una vez (P1).
- Sin pestaña «Es mi web» (R3).
- No se dice «en nuestro catálogo figura uno»: en heraldo.es hay además 14 peticiones que el informe publicado marca como `unclassified_tracker`.
- Los títulos de pago y de socios son los literales del dictamen 53, no los de la lámina.
- La frase de «Notas por partes» no se quita (dictamen 53, punto 17).
- Privacidad no anuncia una nota provisional que aún no se calcula.

## 8. Preguntas abiertas

No se responden por inferencia. Hasta que se respondan vale el comportamiento indicado en las unidades.

Para el abogado (se consultarán más adelante, R19):

- **P1.** ¿Puede el descargo de cada tarjeta jurídica mostrarse una sola vez para todas?
- **P2.** ¿Puede desaparecer el distintivo «Observación completa; nota provisional» si la nota ya lleva «Provisional»?
- **P4.** Un literal que pasa de la vista única a una vista de tema, sin plegar, ¿sigue contando como visible (dictámenes 18 y 43 §4)?
- **P7.** El tope tras rechazar dice «continuaron instalándose o transmitiéndose», pero en talentoypersonas.com el hallazgo solo acredita que seguían presentes; además dice «Rechazar» y el botón era «Rechazar no esenciales». ¿Qué literal corresponde?
- **P8.** ¿Puede ir RS-7 en el resumen sin el texto de condiciones de prueba de rendimiento (dictamen 18)?
- **P12.** ¿Pueden quitarse las dos frases «Qué hacer» de los literales del dictamen 43 §12, puesto que el informe se dirige a quien visita?

Respondidas: P3 = R12, P5 = R17, P6 = R18, P9 = R13, P10 = R14, P11 = R15, P13 = R16. No quedan preguntas abiertas para el usuario.
