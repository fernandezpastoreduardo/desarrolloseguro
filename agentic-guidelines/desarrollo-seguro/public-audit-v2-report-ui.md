# V2: interfaz del informe y del análisis en curso para personas no técnicas

> **Retirada (decisión del usuario, 24/12/2026: no hay historial).** La web V2 no tiene vista de historial ni enlaces a ella: las direcciones antiguas (`?audit-host=`, `?view=history`) abren «Solicitar análisis» con el dominio ya escrito, sin enviarlo; el informe ofrece «Analizar otra web» y «Volver a analizar esta». La API de historial se conserva sin uso visible. Sustituye a lo que este documento diga sobre la vista.

Estado: **implementada** (UI-1 a UI-17, 2026-12-21). Especificación original de 2026-12-19; las preguntas abiertas P1–P10 quedaron resueltas por el desarrollador el 2026-12-19 (§0) y la lámina UI-0 fue aprobada. Excepción vigente: el objetivo Lighthouse `v2-report` sigue informativo en móvil (96 con una ejecución de 95) por la cadena HTML, JS y API, ver [`lighthouse-laboratory.md`](lighthouse-laboratory.md). Lo marcado como «PROPUESTA» en esta spec es histórico: el aspecto final es el de la lámina aprobada. El troceo y los briefs de ejecución están en [`public-audit-v2-report-ui-tasks.md`](public-audit-v2-report-ui-tasks.md).

> **Rediseño especificado (2026-12-26, sin implementar):** [`public-audit-v2-report-redesign.md`](public-audit-v2-report-redesign.md) sustituye, según se implementen sus unidades, D-UI-4, el orden de bloques de §6.2 y lo que detalla su §2.

## 0. Decisiones del desarrollador (2026-12-19)

Respuestas a las preguntas abiertas P1–P10 de la primera versión de este plan, tal como se registraron. No se reabren.

| # | Pregunta | Decisión |
|---|---|---|
| D-UI-1 | P1 · Resultados parciales durante el análisis | **A.** Por ahora, solo los pasos del análisis, con mejor experiencia visual. Los resultados parciales llegarán después, con una spec aparte que amplíe el contrato del trabajo (API y worker). |
| D-UI-2 | P2 · ¿El progreso es una vista propia? | **A.** Vista propia con URL `/app/v2/?audit-job=<id>&audit-host=<dominio>`, que sobrevive a las recargas sin guardar nada en el navegador. |
| D-UI-3 | P3 · Al terminar el análisis | **B.** El informe se abre **automáticamente**. Al abrirse, el foco pasa al `h1` del informe y un aviso `aria-live` lo anuncia a los lectores de pantalla. |
| D-UI-4 | P4 · Índice dentro del informe | **B (sin anclas).** No hay anclas ni índice dentro del informe (la norma 28 se mantiene). Los bloques van en secuencia y se acortan con plegables. |
| D-UI-5 | P5 · Dirección visual | **A.** Lenguaje de `references/vista-informe-v1.html` (anillos, fichas, tarjetas), sin ventanas modales para lo legal, y una «zona pantalla» oscura (`--ds-screen-*`) para el progreso. El orquestador presenta la lámina UI-0 al desarrollador para su aprobación. |
| D-UI-6 | P6 · Registro del copy | Los títulos y los textos breves generales van en lenguaje llano. Lo que queda en un plegable, con más información, va en lenguaje técnico. Todo dentro de los límites de lo aprobado por el abogado y de lo que se infiere de ello. |
| D-UI-7 | P7 · Nombre de la nota | **A, denominación sustituida por el dictamen #15** (decidido por el abogado, sustituye a la decisión previa «Evaluación ética»): «Evaluación global: N de 100», con las dimensiones debajo cuando existan. |
| D-UI-8 | P8 · Detalle técnico | **A.** Se conserva todo el detalle técnico en plegables **cerrados por defecto**. |
| D-UI-9 | P9 · Interés legítimo | **A.** `legitimateInterestOptions` se muestra ya, en su bloque propio (UI-15), sin esperar a la bandera. El orquestador gestiona la activación de `DS_PUBLIC_AUDIT_V2_BROWSER_LI_OPTIONS_ENABLED` en producción. |
| D-UI-10 | P10 · Vista de entrada | **B.** Dos vistas separadas: «Solicitar análisis» y «Consultar historial». |

## Objetivo

Que una persona sin formación técnica entienda, en la ruta `/app/v2/`:

1. **Mientras se analiza:** qué se está haciendo, en qué paso va, qué ha salido bien, qué ha quedado incompleto y qué falta.
2. **Al terminar:** qué se ha comprobado, qué se ha encontrado, con qué nivel de certeza, y qué no se ha podido comprobar.

La vista debe seguir la estética del resto del sitio (dirección «escáner vivo», tokens `--ds-*`, logotipo y turquesa de marca) y ser un **sistema de bloques reutilizable**: los datos que llegarán (rendimiento, accesibilidad, interés legítimo, prácticas abusivas, puntuación por dimensiones) se añaden como bloques nuevos sin rediseñar la vista.

## Alcance y fuera de alcance

Dentro de alcance:

- Vistas de `/app/v2/`: solicitar análisis, consultar historial (dos vistas separadas, D-UI-10), progreso del análisis (vista con URL propia, D-UI-2) e informe.
- Código de `apps/desarrollo-seguro/web/src/public-audit-v2/` y los módulos de `public-scan-portal/` que **solo** usa el informe V2 (inventario en §2.3).
- Copy de interfaz no jurídico (rótulos, explicaciones llanas, estados).
- Pruebas unitarias, de Chromium real y objetivo Lighthouse del informe.

Fuera de alcance:

- `/app/` V1 (`public-scan-portal.tsx` y los componentes que usa: `report-category-card`, `global-score-ring`, `legal-finding-article`, `category-details-dialog`, etc.). No se modifica ni un byte.
- Auditoría privada (`internal-audit-*`, `processor-auditor-*`), worker, API, persistencia y contratos de core. Si una capacidad necesita un dato que el DTO o la API no publican hoy (por ejemplo, resultados parciales durante el análisis), se registra como pregunta abierta y requiere su propia spec.
- Textos jurídicos aprobados: se muestran tal cual (§5). Esta spec no los redacta ni los «aclara».
- Grumphya y cualquier otro dominio o servicio.

## 1. Fuentes y relación con otras guías

- [`site-redesign-escaner-vivo.md`](site-redesign-escaner-vivo.md): tokens (§8), D5 (marca), D7 (rojo de infracción igual en ambos temas), D8 (tema por sistema o cookie), D9 (solo fuentes del sistema), D12 (lámina antes de implementar), reglas comunes de T9 (pictogramas, `pointer-glow`, sin capas decorativas costosas).
- [`public-visual-system.md`](public-visual-system.md), [`public-audit-v2-read-only-entry.md`](public-audit-v2-read-only-entry.md), [`public-audit-v2-admission.md`](public-audit-v2-admission.md).
- Textos y vocabulario jurídico: [`../legal-evidence-and-sanctions.md`](../legal-evidence-and-sanctions.md), [`public-audit-v2-legal-tracker-findings.md`](public-audit-v2-legal-tracker-findings.md), [`public-audit-v2-legitimate-interest-options.md`](public-audit-v2-legitimate-interest-options.md) (dictamen #6), [`public-audit-v2-abusive-practices.md`](public-audit-v2-abusive-practices.md) (dictámenes #4, #7 y #8), [`public-audit-v2-consent-design-multi-cmp.md`](public-audit-v2-consent-design-multi-cmp.md) (dictámenes #3 y #5), [`public-audit-v2-accessibility.md`](public-audit-v2-accessibility.md) (dictamen #9), [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md) y [`public-audit-v2-performance-lab.md`](public-audit-v2-performance-lab.md). La spec de dimensiones remite expresamente la «presentación visual de las dimensiones» a una spec de vista aparte: es esta.
- Lighthouse: [`lighthouse-laboratory.md`](lighthouse-laboratory.md) y `scripts/lighthouse-targets.mjs`.

## 2. Inventario del estado actual (comprobado el 2026-12-19 sobre `4de96c21`)

### 2.1 Rutas y vistas

`app-root.tsx` enruta `/app/v2*` a `PublicAuditV2Page` (`public-audit-v2/public-audit-v2-page.tsx`), que tiene cuatro estados en una sola vista:

| Estado | Qué muestra hoy |
|---|---|
| Entrada (`idle`, historial) | Tarjeta con eyebrow «Consulta pública · V2», h1 «Informes de auditoría pública», sección «Solicitar análisis» (`PublicAuditV2AdmissionSection`), formulario de historial y lista de informes (fecha, estado, «N de 100»). |
| Análisis en curso | Dentro de «Solicitar análisis», lista «Análisis de esta sesión»: dominio, píldora de estado («En cola», «En curso»…), una línea con la etapa actual («Capturando el tráfico») y enlace «Abrir informe» al terminar. Sondeo cada 5 s, máximo 120 sondeos; en memoria, se pierde al recargar. |
| Cargando / error de informe | h1 «Cargando el informe público V2» o el mensaje de error. |
| Informe | `PublicAuditReportView` (`public-audit-v2/report/public-audit-report.tsx`) dentro de la cabecera y el pie del sitio. |

### 2.2 Datos disponibles

**Trabajo en curso** (`public-audit-v2-admission-api.ts`, respuesta acotada a 8 KiB): `state` (`queued`, `running`, `complete`, `incomplete`, `failed`), `queuedAt`, `startedAt`, `finishedAt`, `progress` = `{ stage, code }` solo de la etapa **actual** (etapas `target_resolution`, `navigation`, `capture`, `consent`, `deterministic_checks`, `luna_analysis`, `assembly`; códigos `started`, `completed`, `partial`, `unavailable`, `failed`), `errorCode` y `reportId`. **No hay historial de etapas ni resultados parciales**: lo único que se sabe de etapas anteriores es que se pasó por ellas. El campo `code` se valida pero la interfaz no lo muestra.

**Informe publicado** (`core/src/public-audit-published-report-v2.ts`, `PublicAuditPublishedReportV2`, que extiende el V1):

| Grupo | Campos | ¿Se muestra hoy? |
|---|---|---|
| Cabecera | `hostname`, `finalHostname`, `finalScheme`, `status`, `summaryCode`, `startedAt`, `completedAt`, `profileVersion`, versiones de reglas, rúbrica y catálogo | Sí (con códigos de versión visibles) |
| Nota | `score` (`state`, `value`, `reasonCodes`, `severityCaps`), `rubric`, `factGroups` | Sí |
| Recorrido | `timeline` (7 etapas con estado y causa), `redirectChain`, `navigationEvents` | Sí, en primer lugar |
| Consentimiento | `consentStates` (4 fases), `observations` | Sí |
| Datos y destinatarios | `dataFlows`, `recipientObservationStatus`, atribuciones en `evidence` | Sí |
| Hallazgos | `findings` (acreditados y candidatos, clasificación, severidad, certeza, fase), `legalConsequences`, `modelAdvisories` | Sí |
| Navegador | `evidence` de tipo `cookie`, `web_storage`, `third_party_request`, `identifier_measurement`, `identifier_transmission` | Sí (dos secciones, antes de elegir y tras rechazar) |
| Mediciones deterministas | `deterministicMeasurements` (DNS, TLS, HTTP, cabeceras por fase) | Sí |
| Cobertura | `coverage`, `diagnostics`, `limitations`, `sources` | Sí |
| Interés legítimo | `legitimateInterestOptions?` (`blockTitle`, `text` aprobados por el dictamen #6) | **No: el dato publicado se ignora** |
| Rendimiento | `performanceMeasurements?` (una fila por perfil) | **No** (bandera apagada; contrato ya en core) |
| Accesibilidad, prácticas abusivas, dimensiones | — | No existen aún en el DTO |

### 2.3 Componentes y estilos

- (Movidos por UI-1 a `public-audit-v2/report/`.) Solo los usa el informe V2 (se pueden cambiar; comprobado con `grep` de importadores): `public-scan-portal/public-audit-report*.{tsx,ts,scss}` (sección, presentador, copy, parser, fixture de pruebas y sus specs) y `public-audit-model-advisory-copy-v2.ts`. `report-evidence-format.ts` y `public-date-format.ts` los usa V1: no se mueven ni se modifican. La tarea UI-1 repite la comprobación antes de mover nada.
- Los usa `/app/` V1 (no se tocan): `report-category-card`, `category-score-ring`, `global-score-ring`, `report-evaluation-header`, `legal-finding-article`, `legal-chip.scss`, `category-details-dialog`, `public-scan-portal.{tsx,scss}` y el resto de secciones del portal V1.
- SCSS de V2: `public-audit-v2-page.scss` (239 líneas), `public-audit-v2-admission.scss` (131), `public-audit-report.scss` (711), `public-audit-report-browser-state.scss` (178). Usan `--ds-*` y no tienen literales de color, pero **no** usan `desarrollo-seguro/styles/_tokens.scss`: tamaños en `rem` propios, pila `system-ui` en lugar de `$font-text`, radios y anchos propios.

### 2.4 Diagnóstico (capturas headless de Playwright, 1440×900 y 390×844, temas claro y oscuro)

Medidas: sin desbordamiento horizontal a 390 px (`scrollWidth === innerWidth` en las 20 capturas) y ninguna petición fuera de `127.0.0.1`. Altura del informe: 6 075 px en escritorio; 8 233 px (completo), 7 211 px (incompleto) y 11 663 px (con estado del navegador) en móvil.

Problemas de legibilidad para personas no técnicas:

1. **Orden técnico, no de lectura.** Tras el resumen, lo primero es «Cronología» (etapas internas, HTTP 301, «rama de rechazo», «carga inicial») y «Navegaciones observadas». Los hallazgos aparecen en el quinto bloque.
2. **Jerga sin traducir.** «Perfil public-audit-v1», «rúbrica versionada», «Mediciones deterministas», «Metadatos de red», «A: 1, AAAA: 0», «HSTS», «CSP», «nosniff», «referrer policy», «1 referencia(s) pública(s)», «Grupo causal», «Penalización por distribución acreditada», «V2» en eyebrows y títulos.
3. **Estados ambiguos.** En «Estados de consentimiento», una fase aparece como «Observado» y a la vez «No hay observaciones publicadas para esta fase». No hay una explicación única de medido / no medido / incompleto / no evaluable.
4. **Errores de presentación.** Las etiquetas de una observación se concatenan sin separador: «Observación con perjuicioObservada» (`public-audit-report-consent-section.tsx`).
5. **Solo texto.** Salvo los iconos de categoría del estado del navegador, no hay diagramas, pictogramas ni recursos visuales (incumple la norma 29). La nota es una cifra pequeña en una caja lateral.
6. **Progreso mínimo.** Una píldora y una línea; no se ve qué pasos quedan, qué ha terminado ni si la etapa actual quedó parcial; el código `partial`/`unavailable`/`failed` de la etapa se descarta.

Desviaciones respecto de la estética del sitio:

7. **Cabecera duplicada.** El informe pinta su propia cabecera con logotipo («Informe público de auditoría») debajo de la cabecera real del sitio, más su propio pie además del pie del sitio.
8. **Navegación por anclas** («Resumen, Cronología, Consentimiento…») dentro del informe. La norma 28 solo admite anclas si el desarrollador lo pide expresamente (ver preguntas abiertas).
9. **Maquetación.** En escritorio, la tarjeta de la vista de entrada (`56rem`) queda pegada a la izquierda con media pantalla vacía; el informe es una columna de tarjetas iguales. No usa la escala tipográfica (`$type-h1`, `$type-h2`, `$type-lead`), los radios ni los mixins (`pointer-glow-card`) de las vistas rediseñadas.
10. **Lighthouse no mide el informe.** `lighthouse-targets.mjs` solo mide `/app/v2/` vacío: el servidor estático del laboratorio no sirve la API, así que el informe y el progreso no tienen gate.

Notas de entorno: en `vite dev` el logotipo de la cabecera no carga (los assets públicos se copian en el build); no es un defecto del producto. El erizo y la hierba (`Meadow`) son fijos y aparecen a media altura en capturas de página completa; es comportamiento aprobado.

## 3. Principios

1. **Lenguaje llano.** Frases cortas, voz activa, segunda persona cuando ayuda («tu navegador»). Cada término técnico imprescindible lleva su explicación llana la primera vez («cookie: un pequeño archivo que la web guarda en tu navegador»). Los códigos internos (versiones, `controlId`, `evidenceRef`, estados HTTP) solo aparecen en «Detalle técnico».
2. **Lo importante primero.** Orden de lectura: veredicto → hallazgos jurídicos acreditados → otros hechos → qué se pudo y qué no se pudo comprobar → detalle técnico y fuentes.
3. **Escaneable.** Cada bloque se entiende leyendo su título, su estado y su frase «Qué significa». Cifras y estados como elementos visuales (fichas, anillos, diagramas de fases), no enterrados en párrafos (norma 29).
4. **Honestidad del estado.** Nunca se presenta como favorable algo no medido, incompleto o no evaluable. Nunca se presenta como incierto algo acreditado (norma 19).
5. **Accesibilidad.** WCAG 2.2 AA en ambos temas salvo la excepción D7; un solo `h1`; jerarquía de encabezados sin saltos; estados con texto (nunca solo color o icono); diagramas con equivalente textual; anuncios de progreso con `aria-live="polite"` solo cuando cambia algo; foco visible; nada esencial depende de hover; `prefers-reduced-motion` desactiva toda animación.
6. **Privacidad y sin terceros.** Sin peticiones externas, fuentes remotas, iconos de librería, analítica ni almacenamiento nuevo en el navegador (el seguimiento de trabajos sigue en memoria salvo decisión contraria). Nunca se muestran valores de cookies, nombres de claves no reconocidas, URLs completas ni identificadores.
7. **Rendimiento.** Lighthouse ≥ 96 en Rendimiento, Accesibilidad y Buenas prácticas, móvil y escritorio, también para el informe (§8). SVG en línea, animación solo con `transform`/`opacity`, sin `backdrop-filter` en elementos grandes animados, sin dependencias nuevas.
8. **SOLID.** Presentadores puros (datos → modelo de vista) separados de componentes (modelo → marcado), copy de interfaz separada de textos jurídicos aprobados, y un estilo SCSS por componente.

## 4. Sistema de componentes (PROPUESTA, se valida con la lámina UI-0)

### 4.1 Arquitectura

```
public-audit-v2/
  report/                      informe (lo que hoy está en public-scan-portal/public-audit-report*)
    blocks/                    un archivo por bloque: <bloque>-block.tsx + <bloque>-presenter.ts + spec
    report-block-registry.ts   lista ordenada de definiciones de bloque
    report-view.tsx            compone cabecera + bloques del registro
  progress/                    análisis en curso: presenter de etapas + componentes
  ui/                          primitivas sin conocimiento del dominio (una por archivo, con su .scss)
  copy/                        copy de interfaz llana (no jurídica), por bloque
  legal-texts/                 reexporta los textos jurídicos aprobados; no contiene redacción nueva
  styles/                      parciales SCSS de V2 que importan _tokens.scss y usan --ds-*
```

Definición de bloque (contrato para todo bloque presente y futuro):

```ts
type ReportBlockDefinition<M> = {
  id: string;                  // estable, kebab-case; también es el id del <section>
  order: number;               // posición en la lectura (§6.2)
  select(report): M | null;    // presentador puro; null = el informe no trae ese dato y el bloque no se pinta
  Component: (props: { model: M }) => JSX.Element;
};
```

Implementación (UI-7): el contrato está en `report/report-block.ts` y el registro en `report/report-block-registry.tsx` (`REPORT_BLOCKS`, `renderReportBlocks`); `report/report-view.tsx` compone la cabecera actual y los bloques del registro, sin cambios visibles.

Añadir un dato nuevo = añadir un presentador, un componente y una entrada del registro. No se tocan los demás bloques ni la vista (principio abierto/cerrado). Un bloque cuyo dato existe pero no se pudo medir **sí** se pinta, con estado «No medido» y su motivo.

### 4.2 Primitivas (`ui/`)

| Primitiva | Uso | Reglas |
|---|---|---|
| `ReportBlock` | Contenedor de bloque: eyebrow, título `h2`, frase «Qué significa», estado del bloque, contenido y pie de detalle técnico. | `section` con `aria-labelledby`. |
| `StateBadge` | Estado de una medición (vocabulario cerrado §4.4). | Texto siempre visible; icono `aria-hidden`. |
| `LevelBadge` | Nivel de un resultado: incumplimiento legal acreditado, pendiente de confirmar, hecho medido, pista de revisión. | El rojo `--ds-danger*` solo para «Hallazgo jurídico acreditado» (D7). |
| `PlainExplainer` | Caja «Qué significa» / «Por qué importa». | Solo copy de `copy/`. |
| `FactCard` | Un hallazgo o hecho: título, nivel, explicación llana, fase, fecha, fuentes y ranura para texto jurídico literal. | El texto jurídico se pasa por la ranura `approvedText` y se pinta sin transformar. |
| `MetricTile` | Cifra con unidad, etiqueta y estado (recuentos, métricas de rendimiento). | Sin cifra cuando el estado no es «Medido». |
| `ScoreRing` | Nota 0-100 o estado «Sin nota» con motivo. | Equivalente textual «N de 100»; nunca «100 %». |
| `PhaseJourney` | Diagrama de las cuatro fases del consentimiento con su estado. | Lista ordenada semántica; el diagrama es decorativo encima de ella. |
| `StageTrack` | Pasos del análisis en curso con su estado. | `ol`; paso actual con `aria-current="step"`. |
| `TechnicalDetails` | Plegable `details/summary` para datos técnicos, en lenguaje técnico (D-UI-6). | Cerrado por defecto (D-UI-8). **Nunca** contiene un incumplimiento legal acreditado ni su texto jurídico (norma 19). |
| `ResponsiveTable` | Tablas de evidencia; en una columna estrecha (hasta 40rem, sea cual sea el ancho de la ventana), filas apiladas con etiqueta por celda. | `th scope`, sin desbordamiento a 390 px ni palabras partidas. |
| `Pictogram` | SVG en línea por concepto (cookie, tercero, candado, reloj, escudo…). | `aria-hidden="true"`, 112×72, trazo 2, acento; rojo solo para infracción (regla 6 de T9). |

Implementado (UI-6a): `public-audit-v2/ui/{report-block,state-badge,level-badge,plain-explainer,technical-details}` con una ficha común (`report-chip`, `chip-icon`) y el copy de estados, niveles y encabezados en `public-audit-v2/copy/`. `resolveReportState` traduce estados internos al vocabulario cerrado y devuelve `null` si no lo reconoce. Se añade el token `--ds-danger-ink` (texto de infracción legible en ambos temas) a `_themes.scss`. `TechnicalDetails` rechaza en ejecución el nivel «incumplimiento legal acreditado». `FactCard`, `MetricTile`, `ScoreRing`, `PhaseJourney`, `StageTrack`, `ResponsiveTable` y `Pictogram` llegan en tareas posteriores (UI-6b y bloques).

### 4.3 Tokens SCSS

- Colores: solo `var(--ds-*)` de `_themes.scss` (y `--ds-screen-*` para zonas «pantalla»). Si falta un token, se añade a `_themes.scss` en ambos temas; ningún literal de color en `public-audit-v2/`.
- Tipografía, espacios, radios, movimiento y ancho: `@use "…/desarrollo-seguro/styles/tokens" as t;` (`t.$font-text`, `t.$type-*`, `t.$space-*`, `t.$radius-*`, `t.$motion-*`, `t.$content-width`). Se eliminan los `rem` y la pila `system-ui` propios.
- Mixins: se reutiliza `_surface-mixins.scss` (`pointer-glow-card`) en lugar de copiar reglas. Un mixin nuevo de V2 vive en `public-audit-v2/styles/`.
- SCSS exclusivo (norma 8); un parcial por componente.

### 4.4 Vocabulario cerrado de estados (copy de interfaz; registro según D-UI-6, textos finales en la lámina UI-0)

| Estado interno | Rótulo | Explicación llana | Señal visual |
|---|---|---|---|
| medido / `measured` / `observed` | Medido | Lo comprobamos y el resultado es el que ves. | Acento |
| no medido (presupuesto, fallo, no implementado) | No medido | No pudimos comprobarlo esta vez. No cuenta ni a favor ni en contra. | Neutro |
| incompleto (`incomplete`, `partial`) | Incompleto | Comprobamos una parte; lo que falta se indica. | Neutro con aviso |
| no evaluable (`not_evaluable`, `unknown`) | No evaluable | La web no permitió comprobarlo (por ejemplo, un muro o un error). No cuenta a favor. | Neutro |
| fallo de etapa (`failed`) | No se completó | Este paso se interrumpió; el motivo se indica. | Neutro con aviso |

Reglas: un estado distinto de «Medido» nunca muestra cifra ni icono de correcto; ninguna explicación dice que el sitio «cumple», «está bien» o «es seguro».

## 5. Textos jurídicos e invariantes de vocabulario

### 5.1 Textos que se muestran literalmente y no se alteran

La interfaz los importa desde su origen y los pinta sin cortarlos, resumirlos ni reformularlos (las «explicaciones llanas» van **aparte**, nunca en su lugar):

- `PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1`, `PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1`, `PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1` y los títulos y descripciones de `FINDING_COPY` (`core/src/public-audit-published-copy-v1.ts`). La separación del bloque común con `removePublicAuditLegalConsequenceBlockV1` y su aparición **una sola vez** en «Normativa y procedimiento» se conservan (criterios a–i de `public-audit-v2-legal-tracker-findings.md`).
- `LEGAL_RECTIFICATION_*` (`public-audit-report-legal-common-block.tsx`) con su enlace.
- Etiqueta «Severidad del informe (criterio interno)» (`FINDING_SEVERITY_LABEL`) y conductas de `LEGAL_CONDUCT_LABELS`.
- Copy de pistas de Luna (`public-audit-model-advisory-copy-v2.ts`).
- `legitimateInterestOptions.blockTitle` y `.text` del informe (dictamen #6).
- Textos futuros de los dictámenes #4, #5, #7, #8 y #9 tal como figuran en sus specs, cuando sus datos lleguen al DTO.

Implementado (UI-2): `public-audit-v2/legal-texts/approved-legal-texts.ts` reexporta estos textos sin redactarlos (su prueba exige identidad con el origen) y `public-audit-v2/test-support/published-vocabulary.ts` comprueba el vocabulario de §5.2 sobre el texto renderizado de cada fixture V2 y de la variante legal (`report/public-audit-report-published-vocabulary.spec.tsx`). `legitimateInterestOptions` y los textos de los dictámenes #4, #5, #7, #8 y #9 se añadirán al reexportador cuando existan en el DTO.

### 5.2 Vocabulario

- Tres niveles distintos, nunca mezclados: **hallazgo jurídico acreditado** (solo para hallazgos `legal` acreditados y confirmados), **pendiente de confirmar** (candidatos), **hecho medido** (observación sin calificación). Los acreditados no se rebajan a «riesgo», «posible», «señal» ni «susceptible de sanción» (norma 19), y nunca se esconden en un plegable.
- Prohibido en todo texto de interfaz nuevo: «ilegal» o «ilegalmente», «vende datos», atribuir a un proveedor un tratamiento no observado, «el proveedor recibió datos» si la petición no se completó, «grave/gravedad» como calificación legal (la severidad es criterio interno), «sanción impuesta».
- Cuantías: la única cifra económica visible es la que ya contiene `PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1`, una vez. La interfaz no calcula, suma, multiplica ni muestra importes por hallazgo, ni cuantías en los bloques de interés legítimo, prácticas abusivas, diseño del consentimiento o accesibilidad.
- Accesibilidad (dictamen #9): en ese bloque, prohibidos «accesible» referido al sitio, «cumple», «certificada» y «100 %»; ni sanciones, ni organismos, ni régimen jurídico.
- Nota: «Evaluación global: N de 100» (D-UI-7, según el dictamen #15), nunca «certificación» ni «sello».
- Registro (D-UI-6): llano en títulos y textos breves; técnico dentro de los plegables. Ninguno de los dos registros puede ir más allá de lo aprobado por el abogado o de lo que se infiere de ello: una explicación llana no añade calificaciones, atribuciones ni consecuencias.
- Progreso: sin porcentajes ni tiempos estimados (no hay base observable); se muestran pasos.

## 6. Estructura de las vistas (PROPUESTA, se valida con la lámina UI-0)

### 6.1 Vista de progreso (D-UI-1, D-UI-2, D-UI-3, D-UI-5)

Desde el 2026-12-24 la lista tiene los cuatro pasos de [`public-audit-v2-progress-steps.md`](public-audit-v2-progress-steps.md), que sustituye a las siete etapas del punto 2.

- **Ruta:** `/app/v2/?audit-job=<id>&audit-host=<dominio>`. Al admitirse una solicitud, la vista «Solicitar análisis» navega a esta URL. Una recarga reanuda el sondeo con el mismo identificador. No se escribe nada en cookies, `localStorage`, `sessionStorage` ni IndexedDB. El identificador y el dominio de la URL se validan como hoy (UUID y `normalizePublicAuditHostname`) antes de consultar la API.
- **Zona pantalla:** el bloque de pasos se pinta como una «pantalla» oscura con los tokens `--ds-screen-*`, en ambos temas.

1. **Cabecera de estado:** dominio, estado llano («En cola», «Analizando», «Terminado», «Terminado con partes sin comprobar», «No se pudo terminar»), hora de inicio y tiempo transcurrido desde `startedAt`.
2. **`StageTrack`:** las siete etapas con un nombre llano y una frase de qué hace cada una. Las etapas anteriores a la actual figuran como «Superado», sin afirmar su resultado, porque el contrato no publica el resultado de las etapas pasadas (D-UI-1). La actual muestra su `code` traducido (`started` → «En curso», `partial` → «Incompleto», `unavailable` → «No disponible», `failed` → «No se completó»). Las siguientes, «Pendiente». Sin porcentajes ni estimaciones de tiempo.
3. **Qué estamos comprobando:** pictograma y explicación llana de la etapa actual.
4. **Al terminar (D-UI-3):** con `complete` o `incomplete`, la vista sustituye la URL por la del informe (`history.replaceState`, para que «Atrás» no vuelva a un análisis terminado) y lo carga sin recargar la página. Al pintarse el informe, el foco pasa a su `h1` (`tabIndex={-1}`) y una región `aria-live="polite"` anuncia «El análisis ha terminado. Se muestra el informe de <dominio>.». Con `failed`, no hay redirección: se muestra el motivo llano (`ERROR_LABELS`) y qué puede hacer la persona (volver a solicitar o consultar el historial).
5. **Seguimiento detenido:** si se alcanza el máximo de sondeos, se muestra el estado y un botón «Seguir comprobando».
6. **Anuncios:** `aria-live="polite"` solo cuando cambia el paso o el estado; nunca en cada sondeo.
7. **Reloj de la cabecera (S3, aprobado por el desarrollador, 2026-12-24):**
   - Mientras el seguimiento está activo, «lleva X s» (o «lleva X min YY s») se recalcula cada 1 s en el navegador. No cambia la frecuencia de las consultas al servidor.
   - Con `finishedAt`, la línea es «Empezó a las HH:MM · terminó a las HH:MM · duró X min YY s» (sin minutos, «duró Y s»), calculada entre `startedAt` y `finishedAt`: no avanza ni depende del reloj del navegador.
   - La línea queda fuera de toda región `aria-live`: el cambio de cada segundo no se anuncia a los lectores de pantalla.
   - Criterios de aceptación: con temporizadores falsos, «lleva» avanza de segundo en segundo con una sola consulta; la región de anuncios no cambia; terminado el trabajo, «duró» no cambia al pasar el tiempo; a 390 y 1440 px no hay desbordamiento horizontal.
8. **Panel en cola (S4, aprobado por el desarrollador, 2026-12-24):** la API no publica la posición en la cola ni cuántos trabajos hay delante, así que el panel no lo afirma. Su texto es «Empezará solo; esta página sigue comprobando.». Criterio de aceptación: con un trabajo `queued` se ve esa frase exacta y ninguna mención a otros análisis.

### 6.2 Vista del informe (orden de bloques)

**Alcance junto a la nota.** El veredicto muestra, justo bajo el título de la nota (también sin cifra), «Solo se ha analizado la página de inicio.» (texto provisional, SP-1). Solo depende de que la portada se observara (véase «Causa del tope de 50 y alcance de la portada»); en lo demás no depende de ningún dato del informe: ninguna versión publicada analiza otras páginas, así que los informes antiguos también lo muestran. No cambia notas ni datos. Cuando un análisis recorra más páginas, el aviso debe depender de un dato publicado.

Sin anclas ni índice dentro del informe (D-UI-4). Los bloques van en secuencia; para acortar la vista, el detalle de cada bloque va en `TechnicalDetails` cerrado por defecto (D-UI-8). Lo que nunca se pliega: el veredicto y los hallazgos jurídicos acreditados con su descargo (norma 19), y el bloque común de «Normativa y procedimiento».

| Orden | Bloque | Datos | Visual |
|---|---|---|---|
| 0 | Cabecera del informe | dominio, destino final, fecha, estado | Título, `StateBadge` |
| 10 | Veredicto | `summaryCode`, `score`, `severityCaps`, recuento por nivel | `ScoreRing` + fichas de recuento. Con `confirmed_legal_violation` no se pinta el título/frase del resumen junto a la nota: decidido por el abogado (dictamen 16, D3), sustituye a la decisión previa UI-9a/UI-10 (T6-1e) |
| 20 | Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro | `findings` legales acreditados + descargo | `FactCard` en rojo D7, siempre desplegadas |
| 30 | Normativa y procedimiento | bloque común literal | Texto literal |
| 40 | Pendiente de confirmar y pistas de revisión | candidatos, `modelAdvisories` | `FactCard` neutras |
| 50 | Recorrido del consentimiento | `consentStates`, `observations` | `PhaseJourney` |
| 60 | Qué guarda tu navegador y a quién se conecta | evidencias de navegador por fase | `MetricTile`, tarjetas de proveedor, `ResponsiveTable` |
| 70 | Datos y destinatarios | `dataFlows` | Lista con pictogramas |
| 80 | Opciones de interés legítimo | `legitimateInterestOptions` | Texto literal + `LevelBadge` «Hecho medido» |
| 90 | Puntuación por dimensiones (futuro) | dimensiones | `ScoreRing` por dimensión (mientras no existan, el resumen «Notas por partes» del veredicto las muestra como «Próximamente») |
| 100 | Rendimiento (futuro) | `performanceMeasurements` | `MetricTile` por métrica y perfil |
| 110 | Accesibilidad (futuro) | comprobaciones | Lista de seis comprobaciones con estado |
| 120 | Prácticas de consentimiento (futuro) | hechos y candidatos | `FactCard` |
| 130 | Seguridad de la conexión | `deterministicMeasurements`, hallazgos técnicos | `StateBadge` por comprobación, detalle en `TechnicalDetails` |
| 140 | Qué se pudo comprobar y qué no | `coverage`, `limitations`, `diagnostics` | Lista medido/no medido |
| 150 | Cómo se hizo | `timeline`, `redirectChain`, `navigationEvents`, rúbrica | `TechnicalDetails` |
| 160 | Fuentes | `sources` | Lista |

#### Resumen de notas por partes (UI-22, decidido por el desarrollador el 2026-12-21)

Bajo el anillo de la nota global, dentro del veredicto (bloque 10), el informe muestra ya las notas por dimensión con un estado estático «Próximamente». Sirve para avanzar la maquetación sin datos reales.

- **Dimensiones (P1, opción B), seis y en este orden (P2, opción A):** Privacidad, Cumplimiento legal, Rendimiento, Accesibilidad, Seguridad, Transparencia. Los nombres de las tres primeras y de accesibilidad son los de [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md). Seguridad y Transparencia no tienen aún especificación; se incluyen por decisión del desarrollador porque el sitio es un piloto `noindex` sin usuarios reales. Donde la spec de puntuación dice «legal» a secas, la interfaz usa «Cumplimiento legal» (coincide con su tabla de dimensiones).
- **Aspecto (P3, opción A), estado propio y neutro:** cada dimensión lleva su nombre, un anillo vacío con borde discontinuo y sin número, y la etiqueta en gris neutro (sin rojo ni ámbar). Etiqueta según el dictamen #15 (decidido por el abogado): «Previsto» para **Seguridad** y **Transparencia**, que no tienen metodología definida; «Próximamente» para las demás. Decidido por el usuario y dictamen #15 (2026-12-22), sustituye a la decisión previa: las otras cuatro dimensiones (Privacidad, Cumplimiento legal, Rendimiento y Accesibilidad) conservan «Próximamente»; la diferencia es solo de texto, con el mismo estilo neutro. El lector de pantalla anuncia «<Dimensión>: próximamente» o «<Dimensión>: previsto». No se reutilizan «Sin nota», «No disponible» ni los estados de `REPORT_STATE_COPY`: quedan reservados para cuando la dimensión exista y no se pueda calcular en un análisis.
- **Relación (P4, opción A, según el dictamen #15):** título «Notas por partes», subtítulo «Dimensiones previstas para futuras versiones de la evaluación.» y una sola frase común, literal: «Todavía no calculamos puntuaciones independientes por dimensión. La nota actual se basa únicamente en las comprobaciones disponibles.» (sustituye, por decisión del abogado, a la frase anterior). Sin ceros ni barras de progreso. No se suma a la ficha «Comprobaciones sin medir» ni a la cobertura. No toca el cálculo, la API ni el DTO. El bloque se pinta siempre, con o sin nota global, y no inventa notas.
- **Futuro (F3):** cuando existan, las notas por dimensión compondrán la nota final según [`public-audit-v2-scoring-dimensions.md`](public-audit-v2-scoring-dimensions.md). Entonces el estado «Próximamente» de cada dimensión se sustituye por su nota o por su estado de §4.4, sin cambiar el lugar del bloque.
- **Criterios de aceptación:** seis dimensiones en el orden exacto; «Previsto» en Seguridad y Transparencia y «Próximamente» en las otras cuatro; nombre accesible «X: próximamente» o «X: previsto»; ningún número dentro del bloque; título, subtítulo y frase literales (dictamen #15); el bloque aparece con y sin nota; no altera las fichas ni la cobertura; vocabulario de §5.2 en verde; rejilla de 3×2 en escritorio y 2×3 en móvil de 390 px sin desbordamiento; sin JS ni imágenes nuevas.

Un enlace al historial del dominio («Ver otros informes de <dominio>») lleva a la vista «Consultar historial»; no es un ancla.

### 6.3 Vistas de entrada (D-UI-10)

Dos vistas separadas, cada una con su `h1` y su URL:

| Vista | Ruta (PROPUESTA) | Contenido |
|---|---|---|
| Solicitar análisis | `/app/v2/` | Qué hace el análisis (pictograma y tres frases llanas), dominio y botón «Auditar», sin ejemplos; los errores de entrada van junto al campo antes de enviar. Sin casilla: frase junto al botón y enlace «Condiciones de uso» (sustituido por dictamen 42 + decisión del usuario; ver [`public-analysis-request-conditions.md`](public-analysis-request-conditions.md)). Al admitirse, navega a la vista de progreso. Sin enlace al historial (decisión del desarrollador, 2026-12-24). |
| Consultar historial | `/app/v2/?audit-host=<dominio>` (formulario sin dominio: `/app/v2/?view=history`) | Formulario de dominio y lista de informes (fecha, estado llano, «Evaluación global: N de 100» o «Sin nota» con motivo). Sin informes: explicación y enlace a «Solicitar análisis». |

La ruta concreta del historial vacío se fija en la lámina UI-0; las rutas con `audit-host`, `audit-report` y `audit-job` no cambian de significado.

**Accesibilidad de `/app/v2/`** (`e2e/public-audit-v2-touch-and-names.spec.ts`): en el móvil, los enlaces y desplegables sueltos (pie, salidas de error, fuentes de los umbrales, frase del sitio) miden al menos 44 px; los enlaces dentro de una frase quedan en línea. El nombre accesible de un enlace a una fuente empieza por su texto visible («Abrir fuente: <título>, enlace externo»). Si la solicitud de análisis falla, el foco vuelve al campo del dominio.

## 7. Criterio de maquetación para datos futuros

Cualquier dato nuevo del informe se formatea así, sin rediseñar:

1. **Un bloque por familia de datos**, con un `id` y un `order` en el registro (§4.1). El orden sigue el principio 2 de §3: legal acreditado antes que hechos; hechos antes que cobertura; detalle técnico al final.
2. **Nivel antes que dato.** Cada resultado declara su nivel (`LevelBadge`) y su estado (`StateBadge`) con el vocabulario cerrado de §4.4. Un estado nuevo exige añadirlo a §4.4 y a su prueba; no se improvisan rótulos.
3. **Tres capas por bloque:** (a) titular y estado; (b) «Qué significa» en lenguaje llano; (c) detalle técnico plegable. El texto jurídico aprobado, si existe, va en la capa (a)/(b) literal, nunca en (c) cuando sea un incumplimiento acreditado.
4. **Cifras como fichas** (`MetricTile`) con unidad y perfil (móvil/escritorio); nada de cifras dentro de párrafos. Sin medición, sin cifra.
5. **Comparaciones como diagramas** (fases, perfiles, antes/después) con lista semántica equivalente.
6. **Ausente ≠ no medido ≠ sin incidencias.** Dato ausente en el DTO: el bloque no se pinta. Dato presente pero no medido: bloque con «No medido» y motivo. «Sin incidencias» solo con el texto aprobado y sus condiciones.
7. **Sin cuantías ni sumas** salvo el bloque común LSSI; sin puntuación en bloques que la spec declara con peso cero (accesibilidad, multi-CMP).
8. **Cada bloque nuevo** llega con: presentador puro y su spec, componente y su spec, fixture DTO que lo active, prueba de vocabulario (§5.2), prueba de textos literales (§5.1), captura 390/1440 en ambos temas y actualización de `doc/`.

## 8. Matriz de pruebas

| Capa | Qué | Dónde / cómo |
|---|---|---|
| Unitarias de presentador | DTO → modelo de vista; estados §4.4; `null` cuando falta el dato; orden del registro | Vitest, `*-presenter.spec.ts` |
| Unitarias de componente | roles, nombres, jerarquía de encabezados, texto de estado visible, `aria-current`, `aria-live` | Vitest + Testing Library |
| Textos literales | cada texto de §5.1 aparece íntegro e igual al origen; bloque común una sola vez | Vitest, `legal-texts.spec.ts` |
| Vocabulario | el texto renderizado de cada fixture no contiene términos prohibidos de §5.2; «€» solo dentro del bloque común | Vitest, utilidad `assertPublishedVocabulary` |
| Chromium real | solicitud → vista de progreso (URL propia, recarga) → apertura automática del informe con foco en el `h1` y aviso `aria-live`; sin anclas en el informe; plegables cerrados por defecto; teclado; tema claro/oscuro; reduced-motion; `scrollWidth === innerWidth` a 390 px; cero peticiones externas | Playwright e2e (`e2e/public-audit-v2-*.spec.ts`), acceso a loopback |
| Capturas | 390 y 1440, claro y oscuro, por vista tocada, revisadas | Playwright con `viewport` (nunca `chrome --window-size`), fuera del repo |
| Lighthouse | `/app/v2/` solicitar análisis, historial, informe con fixture y progreso con fixture (`?audit-job=`, trabajo en `running`); ≥ 96 en Rendimiento, Accesibilidad y Buenas prácticas, móvil y escritorio | `scripts/lighthouse-lab.mjs` en CI y local; requiere que el laboratorio sirva un fixture de API (tarea UI-3) |
| Regresión V1 | `/app/` intacto | `git diff --stat` sin rutas V1 + suite web completa |
| Calidad estática | lint, typecheck, Sonar local | `eslint`, `tsc`, `scripts/run-sonarqube-scan.sh` |

## 9. Criterios de aceptación globales

1. Ningún archivo de `/app/` V1, auditoría privada, worker, API ni core cambia (salvo un token añadido en `_themes.scss`).
2. Una sola cabecera y un solo pie (los del sitio) en todos los estados de `/app/v2/`; un solo `h1` por estado.
2a. Ningún enlace de ancla ni índice dentro del informe (D-UI-4); el detalle técnico, en plegables cerrados por defecto.
2b. Al terminar un análisis, el informe se abre solo, con el foco en su `h1` y un aviso `aria-live` (D-UI-3).
3. Los textos de §5.1 se muestran íntegros; la prueba de vocabulario pasa en todos los fixtures.
4. Un incumplimiento legal acreditado es visible sin interacción en el bloque 20.
5. Cada bloque muestra su estado con el vocabulario de §4.4; nada no medido se presenta como favorable.
6. Sin desbordamiento a 390 px; contraste AA en ambos temas (salvo D7); funciona con teclado y con reduced-motion.
7. Lighthouse ≥ 96 (tres categorías, móvil y escritorio) en entrada, progreso e informe.
8. Cero peticiones externas y ninguna dependencia nueva.
9. `doc/` describe la vista para personas; esta spec y `wanna-bes.md` quedan al día.

## 10. Preguntas abiertas

P1–P10 están resueltas (§0). Pendiente fuera de esta spec: la spec de resultados parciales durante el análisis (D-UI-1, opción B de la versión anterior), que requiere cambios de API y worker. Cualquier duda nueva se plantea una por turno (normas 10 y 11) y no se responde por inferencia.

## 11. Dictamen #15 (dictamen n.º 15, 2026-12-22): textos de notas por partes y nota global

Fuente: [`legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md`](legal-dictamen-15-cierre-reservas-piloto-denominacion-sello.md), apartados B.4 y B.5. Decidido por el abogado; sustituye a las decisiones previas señaladas en D-UI-7 y en la sección 6.2.

| Elemento | Antes | Ahora |
|---|---|---|
| Nombre de la nota global | «Evaluación ética: N de 100» | «Evaluación global: N de 100» (alcance UI-23: nota global del informe, `ScoreRing`, historial y motivo «sin nota»; la filosofía de ética del resto del copy no cambia ahora). Pie: «Resultado basado en las comprobaciones y criterios definidos en la metodología de DesarrolloSeguro.» |
| Estado de Seguridad y Transparencia | «Próximamente» | «Previsto» |
| Estado de las otras cuatro dimensiones | «Próximamente» | «Próximamente». Decidido por el usuario y dictamen #15 (2026-12-22), sustituye a la decisión previa de dejarlo pendiente: «Previsto» solo en Seguridad y Transparencia. Implementado en UI-23 |
| Frase común de «Notas por partes» | «Aún no calculamos estas partes por separado. La nota de este informe no depende de ellas.» | «Todavía no calculamos puntuaciones independientes por dimensión. La nota actual se basa únicamente en las comprobaciones disponibles.» |
| Subtítulo del bloque | ninguno | «Dimensiones previstas para futuras versiones de la evaluación.» |

Reglas: sin ceros, sin barras de progreso y sin puntuaciones ficticias. No se usa el bloque en publicidad como prestación disponible. Las dimensiones previstas no se incluyen en la cobertura ni en las fichas.

Tarea derivada: `UI-23` (sección «Dictamen #15» de la spec de tareas).

### 11.1 Notas por parte publicadas (decidido por el desarrollador, 2026-12-24)

Ya no hace falta esperar a «puntuaciones independientes»: privacidad, cumplimiento legal y rendimiento se calculan en el backend (T5c) y llegan en `scoreV3.dimensions` (F3-1, aditivo y opcional; sin cambio de contrato). Su publicación depende de `DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED` (encendida en `compose.production.yaml` desde 2026-12-24; los informes guardados no la tienen).

- **Con `dimensions` y cifra global visible:** cada una de las tres dimensiones se pinta según su estado: `scored` con el anillo de nota existente (`ScoreRing`, tamaño `sm`, anuncio «Privacidad: 85 de 100»); `not_applicable`, «No aplica»; `not_evaluated`, «No evaluada». Estas dos últimas sin cifra: anillo discontinuo decorativo y estado en texto. Accesibilidad, seguridad y transparencia siguen «Próximamente», «Previsto» y «Previsto», sin cifra.
- **Sin `dimensions`** (informe anterior, bandera apagada) **o con la cifra global oculta por el aviso provisional HTTP (T1):** resumen estático de UI-22/23, sin cifras. Decisión conservadora: no se publican notas por parte si la global se oculta.
- Una dimensión no medida está excluida, nunca es 0; sin barras de progreso adicionales ni cifras ficticias. Los textos de subtítulo y frase con notas son provisionales (DS-1 a DS-3 en `textos-a-comprobar-por-el-abogado.md`).
- **Aceptación:** pruebas de presentador y bloque (con notas, «No aplica», sin dimensiones, cifra oculta, vocabulario publicado); golden sin Luna idéntico; e2e `notas-por-partes` en 390 y 1440, claro y oscuro, sin desbordes; Lighthouse de `v2-report` móvil ≥ 96.

## 12. Dictamen #16 (dictamen n.º 16, 2026-12-22): presentación de la etapa de consentimiento y de la nota global

Fuente: [`legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`](legal-dictamen-16-etapa-consentimiento-evaluacion-global.md). Decidido por el abogado; sustituye a las decisiones previas señaladas en cada punto. Literales en el dictamen; esta sección fija dónde van en la interfaz.

**Consolidación (dictamen 17 §2):** el dictamen n.º 16 prevalece en caso de divergencia textual con dictámenes anteriores sobre los mismos supuestos. No se retiran textos ni se recalculan informes por esta causa.

| Elemento | Antes | Ahora |
|---|---|---|
| Etiquetas de la etapa de consentimiento | Sin mapa de etiquetas | Mapa de la spec de consentimiento, sección 19.1: «No aplica», «Evaluada», «No concluyente» (única para indeterminado) |
| Cobertura en el veredicto | Lista medido/no medido, sin cifras (sección 6, fila «Qué se pudo comprobar y qué no»; UI-14b) | Junto a la nota, «N de M comprobaciones resueltas.» (spec de dimensiones, 16.1). La lista medido/no medido se mantiene como detalle |
| Completitud | No visible como etiqueta | No se muestra como etiqueta; se muestra «Provisional» con la cobertura (spec de dimensiones, 16.2 y 16.3) |
| Texto de nota provisional | «Puntuación provisional calculada con las comprobaciones que se han podido evaluar…» | «Nota calculada con las comprobaciones que se pudieron evaluar.» y el texto ampliado del dictamen, apartado D6 |
| Tope visible | Texto reutilizado del veredicto (`VERDICT_COPY.capsLegalSentence`) y «Severidad del informe (criterio interno)» | Literales de tope 39 y 50 y enlace «Consultar el hallazgo que determina este límite.» (spec de dimensiones, 16.4) |
| Informes antiguos | «rúbrica anterior» | «Metodología anterior», con su texto (spec de dimensiones, 16.6) |
| Nota no disponible | «Nota no disponible con la evidencia actual» | «Sin nota», con texto genérico de respaldo o la causa concreta (spec de dimensiones, 16.7) |

- Textos de «No concluyente»: literales del dictamen, sección C (spec de consentimiento, 19.3). Ningún motivo indeterminado se muestra como hallazgo.
- «Evaluación global: N de 100» y su pie no cambian.
- Criterio de maquetación: la cobertura, el aviso de provisional y el tope van como fichas o textos breves junto a la nota (sección 7); el texto ampliado va en un plegable cerrado por defecto (D-UI-8).
- Pruebas de literalidad y de vocabulario sobre todas las fixtures, con la lista de textos prohibidos de la norma 19.

### T6-1. Nota V3 en el veredicto (implementa la fila «Tope visible», «Provisional», «Informes antiguos» y «Nota no disponible» de esta sección)

Fuente: [`legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`](legal-dictamen-16-etapa-consentimiento-evaluacion-global.md), apartados D1, D3, D4, D5 y D6. Los literales se fijan en `public-audit-v2/copy/score-v3-copy.ts` con su apartado de origen y un test que exige cada literal exacto. Dato de origen: `scoreV3?` del DTO (`core/src/public-audit-published-score-v3-v2.ts`).

#### 12.1 Alcance

Solo el bloque de veredicto (`report/blocks/verdict-*`). No toca core, API, worker ni `/app/` V1. Todos los textos son literales versionados, nunca generados.

#### 12.2 Comportamiento

| Caso | Se pinta |
|---|---|
| Informe con `scoreV3` y `score` numérico | La nota es `scoreV3.score` bajo «Evaluación global» (nombre y pie de UI-23 intactos). La nota V2 no se muestra. |
| Informe con `scoreV3` (con o sin cifra) | El plegable «Cómo se formó la nota» no se pinta: sus penalizaciones son de la rúbrica V2 y no explican la cifra mostrada. |
| `scoreV3.provisional === true` | Chip «Provisional» junto a la nota; texto breve «Nota calculada con las comprobaciones que se pudieron evaluar.»; plegable (`TechnicalDetails`, cerrado) «Qué significa que la nota sea provisional» con el párrafo ampliado D6; si además `appliedCap !== null`, el segundo párrafo D6. Sin sello. |
| `appliedCap` 39 o 50 (V3) | En el recuadro «Límites aplicados por hechos acreditados», el literal D3 con ese valor. No se escribe «incumplimiento legal acreditado» junto a la nota. |
| Informe V2 sin `scoreV3` con tope | El mismo literal D3 con el menor `maximum` de `score.severityCaps` (en V2 solo llegan 39 y 50). Sustituye a la antigua frase «Hay un incumplimiento legal acreditado…». |
| `score === null` | Chip «Sin nota»; causa concreta si hay texto aprobado (`essential_observation_incomplete`, el ya existente); si no (`no_evaluable_dimensions`), el respaldo D5: «No se dispone de resultados suficientes para calcular una nota mediante la metodología aplicable a este análisis.» |
| Informe sin `scoreV3` con nota (antiguo) | Chip neutro «Metodología anterior» junto a la nota V2 y, debajo, el literal D4. |

No se muestran `coverage` (porcentaje) ni `completeness`. Cobertura «N de M comprobaciones resueltas.» (D1) y enlace «Consultar el hallazgo que determina este límite.» (D3, botón con foco programático, sin anclas): ver T6-1c.

#### 12.3 Decisiones del abogado que sustituyen a las previas (norma 32)

Decidido por el abogado (dictamen 16), sustituye a la decisión previa:

- `capsLegalSentence` («Hay un incumplimiento legal acreditado, y eso limita la nota máxima posible.») pasa a ser el literal de tope D3.
- «Rúbrica anterior» pasa a «Metodología anterior» (D4).
- El texto provisional 13.2 pasa al texto breve y ampliado D6.
- «Verificación pendiente» ya no va junto a la nota (el ejemplo aprobado D6 no lo incluye).

#### 12.4 Criterios de aceptación

1. Cada literal D3, D4, D5 y D6 coincide carácter a carácter con el dictamen (test sobre `score-v3-copy.ts` y sobre el DOM).
2. Fixtures: V3 completa sin tope; V3 provisional con tope 39; V3 provisional sin tope; V3 sin nota (cada `unavailableReason`); V2 antiguo con y sin tope.
3. Ni «Rúbrica anterior» ni `capsLegalSentence` quedan en uso; sin anclas en el veredicto.
4. Capturas 390x844 y 1440x900, claro y oscuro, de «provisional con tope 39» y «Metodología anterior»; sin desborde horizontal ni peticiones externas.

### T6-1c. Cobertura y enlace al hallazgo del tope (completa 12.2 una vez en main los campos de T6-0a)

Fuente: dictamen n.º 16, D1 y D3. Decidido por el usuario (2026-12-22). Dato de origen: `scoreV3.resolvedChecks`, `scoreV3.totalChecks` y `scoreV3.appliedCapFindingRef`.

#### Alcance

Solo `report/blocks/verdict-*`, `copy/score-v3-copy.ts`, la primitiva `ui/report-link-button` y un módulo de foco `report/focus-report-target.ts`. No toca core, API, worker, `progress/` ni `/app/` V1.

#### Decisiones

1. **Cobertura.** Literal D1 «N de M comprobaciones resueltas.» (N = `resolvedChecks`, M = `totalChecks`, con punto final), en la misma fila que la etiqueta «Provisional» (si aplica) y antes del texto breve. Solo con `scoreV3` y nota numérica. Con «Sin nota» no se muestra; para ese caso queda **pendiente de confirmar** con el desarrollador si debe mostrarse la cobertura. Nunca como porcentaje: `coverage` sigue sin mostrarse.
2. **Control del hallazgo (opción A).** `<button type="button">` nativo con aspecto de enlace de texto y una flecha ↓ final decorativa (`aria-hidden`), texto literal D3 «Consultar el hallazgo que determina este límite.», dentro del recuadro «Límites aplicados por hechos acreditados» y justo bajo el literal del tope. Sin `href`, sin hash, sin `pushState`: la URL y el historial no cambian (D-UI-4).
3. **Acción.** Busca la tarjeta `legal-finding-<appliedCapFindingRef>`, hace `scrollIntoView({ block: "start" })` con `behavior: "smooth"` salvo con `prefers-reduced-motion: reduce` (`"auto"`) y lleva el foco al título de la tarjeta (`tabIndex = -1`, `focus({ preventScroll: true })`) con un contorno visible.
4. **Cuándo se pinta.** Solo si `appliedCapFindingRef` no es null y corresponde a un hallazgo que el informe pinta como tarjeta legal acreditada (la comprobación se hace en el presentador, con el modelo, no con el DOM). Si no, el control no se pinta.
5. **Módulo.** La lógica de foco y desplazamiento vive en `focus-report-target.ts` (función pura sobre `Document` y preferencia de movimiento), con pruebas propias.

#### Criterios de aceptación

1. Literales D1 y D3 fijados en `score-v3-copy.ts` con su fuente y un test que los exige exactos.
2. Cobertura con y sin «Provisional»; ausente con «Sin nota», con informe sin `scoreV3` y nunca como porcentaje.
3. Control presente con tope y hallazgo legal acreditado; ausente sin tope, con referencia null o con referencia a un hallazgo sin tarjeta legal.
4. Al pulsarlo, el título de la tarjeta recibe el foco, se llama a `scrollIntoView` con `block: "start"` y el `behavior` correcto según `prefers-reduced-motion`, y `location` no cambia; sin `a[href^="#"]`.
5. e2e con capturas 390x844 y 1440x900, claro y oscuro, del veredicto provisional con tope 39 y del estado tras pulsar el control; sin desborde horizontal ni peticiones externas.

### T6-1d. El control del tope también lleva a hechos técnicos acreditados

Decidido por el usuario (2026-12-22, opción B). Amplía la decisión 4 de T6-1c.

#### Decisiones

1. **Destino.** El control «Consultar el hallazgo que determina este límite.» se pinta si `appliedCapFindingRef` apunta a un hallazgo acreditado del informe que sea legal (tarjeta `legal-finding-<id>`) o no legal (tarjeta `technical-finding-<id>`, dentro del plegable de hechos técnicos, cerrado por defecto). Un hallazgo pendiente (`candidate`, `pending-finding-*`) o inexistente no es destino: no se pinta el control. La decisión se toma en el presentador con el modelo (`capFindingTarget: { kind: "legal" | "technical", cardId }`), no con el DOM.
2. **Acción.** `focusReportTarget` abre, de dentro hacia fuera, los `<details>` cerrados que contienen el destino (el plegable técnico es nativo y sin estado de React, así que su propiedad `open` es su API), y después hace scroll (smooth o auto con reduced-motion) y enfoca el título con `preventScroll`. Sin `href`, sin hash y sin cambios de historial.
3. **Responsabilidades.** El presentador decide tipo e id; el módulo de foco solo sabe abrir plegables ancestros y enfocar; ni el control ni el plegable conocen al otro. El id técnico sale de `technicalFindingCardId`, compartido por la tarjeta y el presentador.

#### Criterios de aceptación

1. Presentador: destino legal, técnico, y nulo con hallazgo pendiente, ausente o sin tope.
2. Con destino técnico (fixture validada por el parser real: tope 50 sobre `tls_certificate_expired`), el plegable empieza cerrado; al pulsar se abre y el foco va al título; `scrollIntoView` con `block: "start"` y `behavior` según reduced-motion; la URL y el historial no cambian; sin `a[href^="#"]`.
3. `focusReportTarget` abre plegables anidados y no toca los que no contienen el destino.
4. Con destino legal todo sigue igual (T6-1c).
5. e2e con capturas 390x844 y 1440x900, claro y oscuro, tras pulsar el control con destino técnico (plegable abierto, foco visible), sin desborde horizontal ni peticiones externas.

### T6-1e. Sin «Hallazgo jurídico acreditado» junto a la nota global

Decidido por el usuario (2026-12-22, opción A) con el fundamento del dictamen 16, D3: no se recomienda usar «incumplimiento legal acreditado» directamente junto a la nota global. Decidido por el abogado (dictamen 16, D3), sustituye a la decisión previa UI-9a/UI-10.

#### Decisiones

1. Con `summaryCode === "confirmed_legal_violation"` el veredicto no pinta el título «Hallazgo jurídico acreditado» ni su frase «La evidencia del informe acredita una conducta vinculada a los preceptos legales citados.». El presentador devuelve `summary: null`.
2. Los otros cuatro resúmenes (`audit_complete`, `audit_incomplete`, `audit_failed`, `accredited_findings`) se pintan como hasta ahora. El copy sigue en core, sin cambios.
3. Se mantienen, por la norma 19: el bloque de hallazgos jurídicos acreditados y el recuento por nivel con su ficha «Hallazgo jurídico acreditado».
4. Separación vertical: la explicación en negrita bajo la nota/plegable de «Provisional» lleva margen superior (`$space-xs`), para que no se peguen cuando falta el resumen.

#### Criterios de aceptación

1. Con `confirmed_legal_violation` el veredicto no contiene esa frase ni un `h3` de resumen; el recuento (ficha con su número) y las tarjetas legales siguen presentes.
2. Con los demás `summaryCode` el `h3` y la frase se pintan.
3. e2e con capturas 390x844 y 1440x900, claro y oscuro, de «provisional con tope 39» y «Metodología anterior con tope», sin desborde ni peticiones externas.

### T6-1b. Chip «Metodología anterior» en el historial

Decidido por el usuario (2026-12-22, pregunta 5 = A) con la etiqueta del dictamen 16, D4. Dato: `PublicAuditV2HistoryEntry.methodology: "current" | "previous"`; con `current`, `score` ya es la nota V3.

#### Decisiones

1. Cada entrada con `methodology === "previous"` y nota numérica lleva, junto a «Evaluación global: N de 100», un chip neutro con el texto visible «Metodología anterior»: `ReportChip` tono `na` (gris, ni turquesa ni rojo), la misma variante que el veredicto.
2. El literal se reutiliza de `SCORE_V3_COPY.previousMethodologyLabel`; no se duplica.
3. Con `current` no se pinta nada nuevo.
4. Pendiente de confirmar con el usuario: con `previous` y `score === null` no se pinta el chip (por defecto, sin decidir).
5. Pendiente de decisión del usuario: ubicación en el historial del texto largo D4 («Nota calculada con una versión anterior…»). No se añade al historial en esta tarea.

#### Criterios de aceptación

1. El presentador devuelve `methodologyChip` solo con `previous` y nota; `null` en los demás casos.
2. Pruebas de presentador, de vista y de literal procedente de `SCORE_V3_COPY`; sin anclas.
3. e2e con capturas del historial mixto 390x844 y 1440x900, claro y oscuro, sin desborde ni peticiones externas.

### T6-2. Etapa de consentimiento como cabecera de «Qué pasó antes y después de elegir»

Fuente: [`legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`](legal-dictamen-16-etapa-consentimiento-evaluacion-global.md), apartados A, B y C y matriz 2. Dato: `consentStage?: { status, motive }` (`core/src/public-audit-published-consent-stage-v2.ts`, 18 motivos cerrados). Decidido por el usuario (posición = cabecera del bloque, no del veredicto) y por el abogado (etiquetas y literales).

#### 12.5 Alcance y comportamiento

Solo el bloque `consent-journey` (`report/blocks/consent-journey-*`) y `copy/consent-stage-copy.ts`. No toca el veredicto, core, API, worker ni `/app/` V1. Etiqueta neutra (`ReportChip` tono `na`; ni rojo ni verde de logro); el significado va en el texto.

| Caso | Se pinta |
|---|---|
| Sin `consentStage` (informes antiguos) | El bloque exactamente como antes, sin cabecera |
| `not_applicable` | Cabecera «No aplica» + texto A1; sustituye al recorrido de cuatro fases y a la frase «Probamos la web en cuatro momentos». Se conserva el plegable de observaciones solo si el informe trae observaciones |
| `applicable` | Cabecera «Evaluada» + texto del motivo (B1, B2 o B3) encima del recorrido, que no cambia |
| `indeterminate` | Cabecera «No concluyente» + texto común C + frase del motivo (C1 a C14) encima del recorrido |
| Estado que no corresponde al motivo | No se pinta cabecera (el worker no emite esas combinaciones; no se inventa texto) |

El código del motivo (p. ej. `loads_discordant`) y el estado interno aparecen solo en un `TechnicalDetails` cerrado de la cabecera. B3 conserva su hallazgo candidato «Información sobre cookies no localizada» donde ya se pinte; no se duplica.

#### 12.6 Tabla motivo, etiqueta y literal

| Motivo | Etiqueta | Literal (dictamen 16) |
|---|---|---|
| `no_unexempt_cookies_two_loads` | No aplica | A1, redacción autónoma |
| `consent_control_located` | Evaluada | B1 |
| `unexempt_cookies_normal_flow` | Evaluada | B2 (dos párrafos) |
| `cookie_policy_not_located` | Evaluada | B3 (dos párrafos) |
| `location_not_declared` | No concluyente | común C + C1 (solo el primer literal, decisión MVP) |
| `clean_profile_not_observed` … `consent_control_without_context` (13 motivos) | No concluyente | común C + C2 a C14 en el orden del dictamen |

Los literales viven en `copy/consent-stage-copy.ts` (`Record` exhaustivo sobre el tipo de motivo, con la fuente por motivo) y un test comprueba que cada párrafo aparece tal cual en el dictamen.

#### 12.7 Garantía de «Evaluada»

El dictamen (B) permite «Evaluada» si la arquitectura garantiza que `applicable` solo se emite con la evaluación completa. `decideConsentStage` (`worker/src/public-audit-v2-consent-stage.ts`) devuelve `applicable` únicamente después de descartar ubicación no declarada, el primer problema de cada carga (perfil limpio, interacción, truncado, fallo de observación, carga incompleta, lectura de almacenamiento) y la discordancia entre cargas, que dan `indeterminate`. Lo demuestran los tests del worker `public-audit-v2-consent-stage.spec.ts`: «caso E antes que A: cargas discordantes con control siguen incompletas», «criterio 4: dos cargas con cookies no exentas que no concuerdan dan incompleto, nunca no aplica», «D1: perfil no limpio o con interacción deja incompleto», «D7: sin ubicación EU declarada no hay no aplica», «criterio 8: truncado por tree, dom, budget o time deja incompleto con el límite como detalle», «criterio 8: observation_read_failed deja incompleto y nunca no aplica», «criterio 8: carga incompleta (no llega a load o a la ventana) deja incompleto» y «criterio 9: lista vacía sin marca de completitud de almacenamiento no produce no aplica».

#### 12.8 Criterios de aceptación

1. Cada literal coincide carácter a carácter con el dictamen (test sobre el copy, presentador y DOM) para los 18 motivos.
2. Fixtures por estado y los 18 motivos en un test parametrizado; sin `consentStage`; detalle técnico cerrado; el código del motivo solo en él.
3. Sin vocabulario prohibido (§5.2 y «sin aviso», «sin banner», «cumple», «infracción», «incumplimiento», «riesgo», «sanción») y sin anclas.
4. Capturas 390x844 y 1440x900, claro y oscuro, de «No aplica», «No concluyente» (`loads_discordant`) y «Evaluada» (B2), sin desborde horizontal ni peticiones externas.

## 13. P-1. Panel con trabajo en marcha y avance monótono

Alcance: pantalla de espera V2 (`public-audit-v2/progress/`). No cambia el orden de las etapas ni los textos de las fases (P-3), estilos ni animaciones (P-2), ni el motor.

Problema verificado: el motor publica solo la última pareja `{stage, code}`. Con la etapa actual en `completed`, el presentador no encontraba paso en curso y el panel caía en «En cola / Esperando turno» aunque el trabajo estuviera `running`. Además, un avance con índice menor que el ya visto (hoy `deterministic_checks:completed` → `capture:<code>`) devolvía fases «Superado» a «Pendiente».

Reglas:

1. «En cola / Esperando turno» se muestra solo con `state === "queued"`.
2. Con `state === "running"` y sin paso en curso porque la etapa actual está en `completed`, el panel muestra la última fase completada: eyebrow «En marcha», título = nombre de esa fase, texto «Terminada esta fase. Seguimos con la siguiente; esta página se actualiza sola.» y el pictograma de la fase. No afirma que otra fase esté en curso. Copy aprobado por el usuario, modal 2026-12-22.
3. Con `running` y sin ningún avance publicado todavía, el panel usa el eyebrow «En marcha» y el título «Empezando el análisis» (aprobado por el usuario, modal 2026-12-22), nunca «En cola».
4. Durante la vida de la página, para un mismo `jobId`, el índice de etapa que alimenta al presentador nunca baja: un avance con índice menor que el máximo visto se sustituye por el máximo visto antes de calcular estados. Un avance del mismo índice sí actualiza el código. La memoria vive en un módulo puro y un hook, no en el presentador, y no se guarda nada en el navegador: una recarga parte de lo que diga el servidor.
5. La región `aria-live` no añade anuncios por el estado «En marcha» y no anuncia retrocesos ni se repite.

Criterios de aceptación: pruebas del presentador y de la tarjeta con `running`+`completed` (nunca «En cola»), `queued` («En cola»), `running` sin avance; pruebas del módulo de memoria (sube, no baja, mismo índice actualiza código, cambio de `jobId` reinicia); secuencia real del motor `navigation:started` → `deterministic_checks:completed` → `capture:completed` → `assembly:completed` sin retrocesos en la página; recarga que parte del servidor; e2e con la secuencia; capturas a 390 y 1440, claro y oscuro.

## 14. P-2. Indicador animado por icono

Alcance: pantalla de espera V2 (`public-audit-v2/progress/`, `stage-track`, `progress-glyph`, `progress-visuals`). No cambia el orden de las etapas ni los textos (P-3), ni el motor. Lámina aprobada por el usuario (opción A, 2026-12-22): `references/vista-espera-v2-p2.html` y `.scss`.

Decisiones:

1. Se quita el anillo de tres lados que gira alrededor del icono de la fase en curso. Cada glifo anima su propio dibujo: globo (meridianos en `scaleX`, 2 s), ventana (contenido que entra deslizándose y puntos que laten, 1,8 s), aguja de medidor (barrido ±40°, 1,8 s), traza (amplitud `scaleY`, 1,4 s), galleta (balanceo ±14° y migas escalonadas, 2 s), ojo (pupila y parpadeo, 2 s) y documento (líneas que se escriben, 1,8 s). Solo `transform` y `opacity`, sin layout.
2. La animación se aplica solo al glifo de la fase en curso (`svg.is-animated`).
3. Fondos aclarados, sin literales de color: contenedor de icono inactivo `color-mix(white 9%, transparent)` y fase en curso `color-mix(accent 80%, white)`, como variables locales de `.ds-stage-track`.
4. Glifos por etapa (`STAGE_GLYPHS`): `target_resolution` globo, `navigation` ventana, `capture` traza, `consent` galleta, `deterministic_checks` medidor con aguja, `luna_analysis` ojo, `assembly` documento. Los trazos animados se separan en grupos `a-*` sin cambiar el dibujo.
5. Con `prefers-reduced-motion: reduce` no hay ninguna animación. La fase en curso se distingue por borde, fondo y etiqueta, sin indicador fijo extra.
6. `aria-live` sin cambios; las animaciones no generan anuncios y el SVG sigue siendo decorativo (`aria-hidden`).

Criterios de aceptación: una prueba por etapa con su glifo y su grupo animado; `is-animated` solo en la fase en curso y ninguno sin fase en curso; ausencia del anillo antiguo; e2e con `emulateMedia` que comprueba cero animaciones con `reduce` y la animación del glifo activo sin él; Lighthouse de `v2-progress` por encima de 96 en móvil y escritorio; capturas a 390 y 1440, claro, oscuro y movimiento reducido, sin desbordamiento horizontal ni peticiones externas.

## 15. P-3. Orden canónico de las fases

Alcance: pantalla de espera V2 (`public-audit-v2/progress/`, `public-audit-v2-admission-api.ts` solo en su lista de fases y los tipos que de ella dependen). No cambia los textos de las fases, estilos ni animaciones, ni el motor.

Decisión del usuario (pregunta 1 de la espera, opción A): la interfaz sigue el orden real de ejecución del motor, que fija `PUBLIC_AUDIT_V2_PROGRESS_STAGES` en `core/src/public-audit-v2-progress.ts`:

`target_resolution` → `navigation` → `deterministic_checks` → `capture` → `consent` → `luna_analysis` → `assembly`

Pintadas: Localizar la web, Visitar la web, Hacer mediciones, Anotar qué ocurre, Probar el aviso de cookies, Revisar lo observado, Montar el informe.

Reglas:

1. Una única fuente: la web importa las fases y los códigos de progreso de `@desarrolloseguro/core/public-audit-v2-progress`. `PUBLIC_AUDIT_V2_STAGES` se conserva como reexportación del nombre en `public-audit-v2-admission-api.ts`; no hay lista propia.
2. Excepción registrada (autorizada por el coordinador): para poder importar ese subpath se añade una única entrada `./public-audit-v2-progress` al `exports` de `core/package.json`, con el mismo formato que las demás. No cambia nada más de core.
3. Todo lo que depende del índice (estados «Superado» de las fases anteriores, suelo monótono de P-1, número de paso del aviso `aria-live`) usa el orden canónico. Los glifos y pictogramas son por clave y no cambian.
4. Ningún texto de fase cambia: ninguno hace referencia a otra fase.

Criterios de aceptación: el orden pintado es exactamente el de core; la secuencia que emite el motor (`started` y resultado de cada fase, en orden) avanza fase a fase sin saltos ni retrocesos ni intervención del suelo; `deterministic_checks` completado ya no marca como superadas «Anotar qué ocurre» ni «Probar el aviso de cookies»; fixtures, specs y e2e con el orden canónico; capturas a 390 y 1440, claro y oscuro, con «Anotar qué ocurre» en curso, sin desbordamiento horizontal ni peticiones externas.

## 16. P-3b. Estado final antes de abrir el informe

Alcance: pantalla de espera V2 (`public-audit-v2/progress/`). No cambia el informe, la apertura con foco y aviso (UI-9b), el motor ni `failed`.

Decisión del usuario (2026-12-22): cuando el trabajo termina con informe (`complete` o `incomplete` con `reportId`), la pantalla muestra un momento breve el estado final (7 fases «Superado» y el panel «Terminado / Informe listo») antes de abrir el informe automáticamente.

Reglas:

1. Duración: 1500 ms, constante `FINAL_STATE_HOLD_MS`. El usuario dijo «un momento breve» sin cifra: **1500 ms, valor por defecto pendiente de confirmar**.
2. Con `prefers-reduced-motion` la espera es la misma: no es una animación y no se añaden animaciones.
3. Solo se aplica a la transición en vivo: la página vio el trabajo en cola o en marcha y después terminado. Si el primer estado observado de ese trabajo ya es terminado (recarga o enlace antiguo), se abre en el acto, como antes.
4. El enlace «Abrir el informe» sigue disponible durante la espera; un clic principal sin modificadores abre el informe en el acto (sin recargar) y cancela el temporizador. Con modificadores o clic medio sigue el enlace normal.
5. No se añaden anuncios `aria-live`; el aviso «El análisis ha terminado…» sale una sola vez, al abrir.
6. El temporizador se limpia al desmontar y al cambiar de trabajo; la apertura ocurre una sola vez por trabajo.
7. `failed`: sin cambios.

Criterios de aceptación: con temporizadores falsos, running a complete muestra 7 «Superado» y «Informe listo» y abre a los 1500 ms (no antes); pulsar el enlace abre en el acto y no hay segunda apertura; carga ya terminada abre de inmediato; al desmontar no queda temporizador; e2e de progreso y recorrido integrado esperan la espera; capturas del estado final a 390 y 1440, claro y oscuro, sin desbordamiento horizontal ni peticiones externas.
## 17. F1. Bloque de rendimiento («Cuánto tarda en cargar»)

Alcance: bloque del informe V2 que pinta `performanceMeasurements` (`PublicAuditPerformanceMeasurementV1`, core). **Registrado en F1b** (`report-block-registry.tsx`, orden 100 = `PERFORMANCE_BLOCK_ORDER`, §6.2): se pinta solo si el informe trae `performanceMeasurements` con al menos una fila. Los textos B1-B11 de la Consulta 13 B, el texto global del bloque y el texto asociado a la puntuación están **aprobados por el dictamen n.º 18** ([`legal-dictamen-18-textos-accesibilidad-rendimiento.md`](legal-dictamen-18-textos-accesibilidad-rendimiento.md)); decidido por el abogado (dictamen n.º 18), sustituye a F1 Q4/Q6 y a los textos provisionales. La lista [`textos-a-comprobar-por-el-abogado.md`](textos-a-comprobar-por-el-abogado.md) ya no tiene pendientes de este bloque. El presupuesto de tiempo de la etapa (Q7) queda del lado del motor. Código: `public-audit-v2/report/blocks/performance-*`, copy en `copy/performance-copy.ts`.

Decisiones del usuario (2026-12-22):

1. **Copy:** se reutiliza el del bloque 100 de la lámina UI-0 (título, «Qué significa», perfiles, FCP, LCP, CLS, TBT, «Peso transferido»). Eyebrow «Rendimiento».
2. **Puntuación técnica (0–100):** solo en el detalle técnico (`TechnicalDetails` cerrado), con el rótulo B6 y, junto a ella, el texto «Esta puntuación corresponde a la medición técnica de rendimiento del perfil y no equivale a la Evaluación global de DesarrolloSeguro.»; sin anillo, chip, color ni tamaño destacados, y sin reutilizar `ScoreRing` ni los estilos del veredicto.
3. **Unidades adaptativas** con formateador puro y coma decimal: ms si el valor redondeado es menor de 1000; s con un decimal desde 1 s; `transferBytes` en MB (1 MB = 1 000 000 bytes) con un decimal desde 1 MB y dos por debajo (evita «0,0 MB»); CLS sin unidad, dos decimales (tres si hace falta para no mostrar cero).
4. **Sin umbrales** ni calificación de bueno o malo.
5. **Estado del bloque:** «Medido» (los dos perfiles medidos), «Incompleto» (uno; con su explicación de §4.4), «No medido» (ninguno). Cada perfil es «Medido» o «No medido».
6. **Comparativa** de barras móvil/escritorio solo con los dos perfiles medidos. Misma escala por métrica (móvil y escritorio comparten máximo, origen en cero, sin mínimo artificial ni umbrales visuales); si falta el valor de una métrica en un perfil, esa fila no se pinta (nunca una barra de longitud cero); la barra es decorativa (`aria-hidden`) y cada cifra va en texto con el nombre del perfil.
7. Sin `performanceMeasurements` (o lista vacía) el presentador devuelve `null`: el bloque no se pinta. Una métrica sin valor se muestra «Sin dato» (tarjeta, detalle técnico), nunca cero ni «—».

Textos aprobados (dictamen n.º 18, `PERFORMANCE_APPROVED_COPY`, literales): texto global visible bajo el título («Mediciones realizadas en condiciones de prueba…»), B1 y B2 (limitación de cada perfil), B3 y B4 (causas de no medición), B5 (TTFB: `responseStart − startTime` de la entrada de navegación, verificado en el motor), B6 (rótulo y texto asociado de la puntuación), B7-B9 (títulos), B10 (pie de unidades, sin nombres del contrato) y B11 (nota de escala, visible bajo la comparativa solo cuando hay barras). Las barras solo se pintan con los dos perfiles medidos. El MB es decimal (1 MB = 1 000 000 bytes) y el redondeo es solo de presentación.

Detalle técnico: tabla de valores numéricos por perfil con rótulos en español (nunca nombres de campos del contrato: `transferBytes`, `score`, `null` solo existen en documentación interna), cerrada por defecto, en lenguaje técnico.

Criterios de aceptación: pruebas del formateador, del presentador (ambos, uno, ninguno, presupuesto, fallo, métricas `null`, ausente), del bloque, del copy contra la lámina UI-0, de registro (orden 100; se pinta con y no sin `performanceMeasurements`) «Sin dato» con métrica nula, ausencia de fila de comparativa cuando falta un valor, texto B6 en el detalle técnico, texto global y ausencia de nombres del contrato en el DOM; e2e aislado (`e2e/harness/performance-block.html`) en 390 y 1440, claro y oscuro, sin desbordamiento horizontal ni peticiones externas; el bloque entra en el chunk del informe (no en los de página).

## 18. F2. Bloque de accesibilidad («Comprobaciones automáticas de accesibilidad»)

Alcance: bloque del informe V2 que pinta `accessibilityMeasurements` (`PublicAuditAccessibilityMeasurementV1`, core). **Registrado** con orden 110 (§6.2), entre el interés legítimo (80) y la seguridad de la conexión (130). Código: `public-audit-v2/report/blocks/accessibility-*`, copy en `copy/accessibility-copy.ts`. Peso cero (dictamen n.º 9): ningún anillo, número ni nota, y el resumen «Notas por partes» sigue mostrando «Próximamente».

Decisiones del usuario (modal del 2026-12-22):

1. **Q1.** Se itemizan solo las incidencias confirmadas y las comprobaciones «No evaluada», más el texto global aprobado. Las comprobaciones sin incidencia no tienen fila.
2. **Q2.** El chip de incidencia es neutro (`ReportChip` tono `na`, rótulo «Hecho medido»), sin tick ni icono de visto bueno.
3. **Q3.** ~~Todos los textos jurídicos del bloque van siempre visibles, no plegados.~~ Sustituida: decidido por el abogado (dictamen n.º 18), sustituye a la decisión previa. Plegado parcial según A11 (ver abajo).
4. **Q4.** En el MVP no se muestra la causa de que algo quede sin evaluar.
5. **Q5.** «No evaluada» por comprobación y «No medido» por perfil. El bloque es «Medido» (ambos perfiles), «Incompleto» (uno) o «No medido» (ninguno).
6. **Q6.** Se mantienen las teselas de recuento (`MetricTile`) de las incidencias con recuento.
7. **Q7.** Una comprobación no completada en un perfil medido figura «No evaluada». ~~Un candidato no confirmado cuenta como pendiente y usa el texto A5, inferido de `noIssuesPublished`.~~ Sustituida: decidido por el abogado (dictamen n.º 18), sustituye a la decisión previa; el contrato no distingue los candidatos, así que no se publica nada sobre pendientes (hueco del motor, abajo).
8. **Q8.** Pictograma `checks` (ventana con seis filas de comprobación y una discontinua).
9. **Q9.** Dos columnas (móvil y escritorio) que se apilan por debajo de 820 px.
10. **Q10.** La frase de peso cero (A8) se publica. Aprobada con el literal del dictamen n.º 18 (decidido por el abogado (dictamen n.º 18), sustituye a la decisión previa de texto provisional).

Dictamen n.º 18 (Consulta 13 A, 2026-12-22; [`legal-dictamen-18-textos-accesibilidad-rendimiento.md`](legal-dictamen-18-textos-accesibilidad-rendimiento.md)). Prevalece sobre los textos provisionales A1-A11 y sobre las decisiones previas del desarrollador (norma 32). Los textos van en `ACCESSIBILITY_D18_APPROVED_COPY`; ya no hay textos provisionales de este bloque y su sección de [`textos-a-comprobar-por-el-abogado.md`](textos-a-comprobar-por-el-abogado.md) queda sin pendientes.

- **A1:** el rótulo superior pasa a «Comprobaciones de accesibilidad»; se mantiene el título aprobado del dictamen n.º 9 (`block_title`, «Comprobaciones automáticas de accesibilidad»). Decidido por el abogado (dictamen n.º 18), sustituye a la decisión previa («Accesibilidad básica»).
- **A2:** los seis nombres de la lista cerrada, cada uno con su criterio WCAG (3.1.1, 2.4.2, 1.1.1, 4.1.2, 4.1.2, 1.4.4). Para formularios, «Nombre accesible de los campos de formulario»: el motor (`worker/src/public-audit-v2-accessibility-check-form-field-name.ts`) exige un nombre accesible utilizable (label, aria-label o aria-labelledby), no solo la existencia de la etiqueta. Sustituye a los nombres llanos provisionales. Se muestran en las filas «No evaluada» y en el plegable de método.
- **A3:** sin la frase de «demás comprobaciones»; sin filas favorables ni marcas de verificación. Sustituye a la decisión previa.
- **A4:** «En las comprobaciones evaluadas de este perfil no se ha publicado ninguna incidencia.», solo si el perfil está medido, no tiene incidencias confirmadas y tiene al menos una comprobación evaluada (estado distinto de `not_evaluated`). Un perfil no medido muestra solo «No medido» y su explicación. El texto global del dictamen n.º 9 («sin incidencias») se conserva con su condición.
- **A5 (hueco del motor):** los estados publicados son `confirmed_issue`, `no_issue_published` y `not_evaluated`; `unconfirmed_issue` no se publica y `no_issue_published` lo incluye. La interfaz no puede contar ni nombrar comprobaciones pendientes de revisión: se retira la inferencia basada en `noIssuesPublished` falso sin hechos y no se muestra nada sobre pendientes («cuando corresponda»). Los literales A5 (frase por comprobación y recuento singular y plural) están en el copy, sin pintar, para cuando el motor publique el estado. Sustituye a la decisión previa (Q7, texto A5 provisional). Efecto en la puntuación: ninguno.
- **A6:** el contexto jurídico y metodológico común aparece una sola vez, no por perfil; el perfil solo muestra su identificación, incidencias, «No evaluada», A4 y «No medido».
- **A7:** concordancia determinista de singular y plural (sustantivo, verbo, artículo y adjetivo) de los literales con recuento, sin «(s)»: «Se ha detectado 1 campo de formulario para el que…» frente a «Se han detectado 2 campos de formulario para los que…»; las etiquetas de las fichas de recuento también concuerdan. En «enlaces y botones» el verbo concuerda con el total (1 en total: «Se ha detectado»). Se conserva el verbo «detectado» del dictamen n.º 9.
- **A8:** «Estas comprobaciones son informativas y no modifican la puntuación de la Evaluación global.», justo después del texto consolidado. La rúbrica V3 no usa accesibilidad (comprobado en el motor): la nota global no queda provisional por este bloque.
- **A9:** «Observado el» solo en perfiles medidos, con la zona horaria (UTC); nunca con la fecha de un intento fallido, tampoco en el detalle técnico.
- **A10:** «Se comprueba la presencia de una declaración de idioma, no la validez de su código ni su correspondencia con el contenido de la página.» Limitación esencial, siempre visible. Un `lang` inválido no produce incidencia.
- **A11, plegado parcial** (decidido por el abogado (dictamen n.º 18), sustituye a la decisión previa Q3). Siempre visibles: el texto consolidado y A8, el alcance jurídico, el alcance de la página, el texto común, las limitaciones con A10, la revisión y rectificación y el enlace «Solicitar revisión o rectificación» (destino `LEGAL_RECTIFICATION_HREF_V1`, el del procedimiento del informe). En un desplegable nativo cerrado, accesible por teclado, «Metodología y alcance de las comprobaciones»: el desarrollo del método (las seis comprobaciones con su criterio). Los literales del dictamen n.º 9 no se pueden partir sin reescribirlos, así que van enteros a la vista; el desplegable no contiene ningún texto jurídico indispensable.
- El nombre del contrato (`transferBytes`, `score`, `null`) no sale en ningún texto visible, tampoco en el detalle técnico: los campos y estados se rotulan en español técnico y los valores ausentes como «Sin dato».

Regla del usuario (2026-12-22): un texto sin aprobar por el abogado no bloquea la tarea; los provisionales van con la marca `PROVISIONAL` y en la lista única. Aquí el dictamen n.º 18 los aprobó todos, luego no queda ninguno. El vocabulario prohibido (dictamen n.º 9 y «cumple», «infracción», «riesgo», «sanción», cuantías) se comprueba sobre todo el copy del bloque.

Textos por perfil: A4 (con su condición) o nada. Un perfil «No medido» no lleva texto de causa ni fecha. Con un solo perfil medido, el perfil no medido queda identificado por su nombre y «No medido».

Detalle técnico (`TechnicalDetails` cerrado, registro técnico, sin nombres del contrato): por perfil versión de la medición, versión de la referencia, estado, instante de la observación (solo si se midió), «todas las comprobaciones sin incidencia» y una tabla comprobación, estado, variante, recuentos y criterios WCAG relacionados. El contrato no incluye `evidenceRef`; no se inventa.

Criterios de aceptación: sin el dato el presentador devuelve `null` y no se pinta; un recuento ausente en una incidencia confirmada lanza error (no se rellena); los literales aprobados coinciden con la spec de accesibilidad y con el dictamen n.º 18; la sección de la lista del abogado queda sin pendientes y sin marca `PROVISIONAL` en el código; concordancia 1/N; A4 solo con al menos una comprobación evaluada; nada sobre pendientes; plegable cerrado con su título y lo esencial fuera; enlace de revisión; fecha solo en perfiles medidos; vocabulario prohibido en verde; encabezados h2, h3 (perfil), h4 (comprobación) en orden; sin anclas propias; e2e en 390 y 1440, claro y oscuro, con el plegable cerrado y abierto, sin desbordamiento horizontal ni peticiones externas.

## P-4. Brillo de fase en curso e indicador de transición

Alcance: pantalla de espera V2 (`public-audit-v2/progress/`). No cambia ningún texto, el orden de las fases (P-3), el estado final (P-3b), el motor ni `/app/` V1. Decisión del usuario 2026-12-23, sustituye la regla de un solo foco en la fase en curso.

Problema: entre fases (trabajo en marcha, fase actual terminada, ninguna en curso) el panel mostraba «Terminada esta fase…» sin ninguna actividad visible y parecía bloqueado; en las fases largas solo se animaba el icono.

Decisiones:

1. **Fase en curso:** un brillo turquesa de marca (`--ds-screen-accent`, token de la zona pantalla, siempre oscura) da la vuelta completa al contorno del `li.ds-stage-track__step`, como una luz corta, una vuelta cada 2,5 s, continua y sin parpadeo. La animación del icono se mantiene: conviven icono y brillo. El panel de la fase en curso no lleva punto pulsante en el eyebrow «Qué estamos comprobando»: el usuario lo retiró (modal 2026-12-23), y el brillo y el icono son sus únicos indicadores de movimiento.
2. **Transición (ninguna fase en curso y el análisis sigue):** barra fina indeterminada en el panel derecho, bajo el texto de la transición; sin brillo en la lista. La barra es el único movimiento de la transición. Incluye «Empezando el análisis» (en marcha sin avance publicado), que tiene el mismo aspecto de bloqueo.
3. **`prefers-reduced-motion: reduce`:** fase en curso con borde turquesa fijo de 2 px; transición con la barra en puntos fijos. Siguen visibles y no hay ninguna animación.
4. **Datos:** `ProgressView.motion` (`stage` con la fase, `transition`, `none`) lo calcula el presentador: `stage` y `transition` solo con el trabajo en `running`; en cola, `complete`, `incomplete` y `failed` es `none` y no se anima nada (ni brillo, ni icono, ni barra). El texto del panel en cola no cambia.
5. **Técnica (solo SCSS, `var(--ds-*)`):** el brillo es un `span` decorativo `aria-hidden` dentro del paso, absoluto, con borde de 2 px recortado por máscara (`mask-composite`), por el que corre un pseudo-elemento con `offset-path` (velocidad uniforme por el perímetro; un gradiente cónico girado iba muy desigual en cajas anchas). Sin `mask-composite` u `offset-path` queda el borde fijo. No altera tamaño ni posición del paso (CLS 0). La barra es un `span` `aria-hidden` con un tramo que se desplaza con `transform: translateX`. Sin `aria-live` nuevos.
6. **Contraste:** el turquesa `#5ff2de` frente al fondo del paso y del panel (`#121c1b` a `#172524`) da 11,5:1 a 12,6:1, igual en claro y oscuro (la zona pantalla no cambia de tema).

**Ampliación P-4b (decisión del desarrollador 2026-12-24: el siguiente paso aparece «En curso»; el agente principal recomendó un indicador genérico por no inventar progreso):** cuando el último evento publicado de una fase es `completed`, el trabajo sigue `running` y existe una fase siguiente, esa fase se muestra «En curso» (estado visible y accesible «En curso», brillo, icono animado, `aria-current="step"`, panel «Qué estamos comprobando» con su texto) en lugar de «Pendiente» sin ningún paso en curso. Reglas: (a) solo con `job.state === "running"`; nunca en cola, `complete`, `incomplete` ni `failed`; (b) si la fase publicada es la final (`assembly`) no hay «siguiente»: sigue la transición con la barra fina y el texto «Terminada la última fase. Estamos dejando el informe listo; esta página se actualiza sola.» (copy provisional); (c) es un estado derivado de la etapa publicada, que ya es monótona (`hold-stage-floor`): el `started` real de esa fase u otro evento prevalece y nunca retrocede; (d) con movimiento reducido, borde fijo; (e) la barra de transición solo aparece sin avance publicado o tras la fase final, porque con siguiente fase la lista ya muestra actividad; (f) el anuncio `aria-live` incluye «Paso N de 7: …, en curso» una vez por cambio de paso, idéntico entre sondeos. Sustituye en lo contrario al punto 2.

Criterios de aceptación: pruebas del presentador (`motion`) y de la lista y el panel (fase en curso: brillo e icono y ninguna barra; transición: barra y ningún brillo ni icono animado; terminado, fallido y en cola: nada); e2e con recuento de `document.getAnimations()` (en curso: brillo e icono, sin punto pulsante en el panel; transición: solo la barra; reduced-motion: 0); capturas a 390 y 1440, claro y oscuro, sin desbordamiento ni peticiones externas; Lighthouse de `v2-progress` y `v2-report` por encima de 96.

## P-5. «Nota no disponible»: lista de observaciones que bloquean la nota

Decisión del desarrollador (modal 2026-12-24). Alcance: bloque de veredicto del informe V2; no cambia la cobertura, la nota ni el motor. Complementa `public-audit-v2-observation-causes.md`.

Problema: con nota no disponible solo se mostraba la primera entrada de `coverage.unobserved` y las causas nuevas caían en «Causa técnica registrada».

Reglas:

1. **Elementos.** Sección «Qué faltó para calcular la nota» (`h3`, lista `ul` semántica, `role="status"`): una entrada por observación esencial no completada, con el control en negrita y la causa llana. No depende del color.
2. **Derivación (`selectBlockingObservations`).** Todas las entradas de `coverage.unobserved` más la medición `DS-HDR-01` de `deterministicMeasurements.observations` si no está observada y trae `causeCode`, sin duplicar el control. Sin dato no se inventa nada.
3. **Orden.** Consentimiento (`DS-CONSENT-01`), cabeceras (`DS-HDR-01`), resto por orden de cobertura.
4. **Etiquetas.** Causa llana (texto principal) en `copy/blocking-observation-copy.ts` para las `headers_*` y `consent_browser_*` nuevas y las legacy `headers_metadata_unavailable` y `consent_observation_failed`. Rótulo técnico en `CAUSE_LABELS`, dentro de un plegable cerrado.
5. **Causa desconocida.** Texto llano «No se pudo completar esta comprobación.»; nunca el código crudo ni «Causa técnica registrada» como texto principal; sin rótulo técnico.
6. **Respaldo.** Sin ninguna entrada se conserva el bloque anterior «Etapa/Causa».
7. **Vocabulario.** Sin «cumple/incumple/vulnerable/infracción/ilegal»; ninguna causa culpa al sitio. Textos provisionales listados para el abogado.

Criterios de aceptación: pruebas de presentador y vista (consentimiento y cabeceras, solo una, legacy, desconocida, orden, plegable cerrado, sin código crudo); golden de Luna regenerado; e2e a 390 y 1440 sin desbordamiento (`scrollWidth === innerWidth`) y solo host local; Lighthouse de `v2-report` móvil medido por el nodo antes del PR.

## Aviso «Rúbrica anterior» y filas de Seguridad de la conexión (mac/informe)

- El aviso «Rúbrica anterior» sale solo si el informe lleva `scoreV3` y su `rubricVersion` escrita no es `CURRENT_PUBLIC_AUDIT_RUBRIC_VERSION` (`web/.../report/blocks/current-rubric.ts`, hoy `public-audit-rubric-v2`). No depende de banderas ni de la presencia de la clave `security`. Al activar la rúbrica con Seguridad (mac/seguridad, `public-audit-rubric-v3`) esa constante pasa a v3 en el MISMO cambio que hace que el worker publique v3; desde entonces los informes v2 pasan a mostrar el aviso y los v3 no. Si worker y web no se despliegan juntos, hay una ventana en la que los informes nuevos mostrarían el aviso: desplegar ambos a la vez.
- Seguridad de la conexión: una comprobación medida al cargar la página sigue «Medido» aunque las fases de rechazar no se capturen (`capture_observation_incomplete`) o aceptar/retirar no se ejecuten en esta versión (`accept_withdraw_not_executed_in_version`). Era presentación, no dato: el informe completo traía esas fases como `unknown` por diseño.

### Legibilidad del informe con informes reales (mac/informe, 2026-12-25)

- Corregido en el motor (ronda 2): la captura «antes de elegir» la hacen las dos ramas (`reject` y `accept_withdraw`) con la misma línea base; el proyector de mediciones (`browserEvidenceRows`) solo publica cookies, almacenamiento y peticiones de esa fase para la rama `reject`. La web ya no pliega repeticiones (adivinarlas podía ocultar datos reales).
- «Lo más importante» (bajo la nota): hasta 3 puntos de más a menos grave, cada uno con «Qué pasa» y «Qué hacer»; las cabeceras de seguridad ausentes se agrupan en un punto; sin hallazgos se dice. Sin vocabulario sancionador ni «jurídico» para hechos técnicos. Textos provisionales.
- Rendimiento: cada cifra se valora (Buena / Mejorable / Mala) con los umbrales públicos de web.dev y Lighthouse (FCP 1800/3000, LCP 2500/4000, CLS 0.1/0.25, TBT 200/600 en móvil y 150/350 en escritorio, TTFB 800/1800 ms; el peso transferido no se valora) y una frase de significado. Sustituye a la decisión previa «sin umbrales» (Q2), por decisión del coordinador. Una sola presentación móvil y escritorio, sin comparación repetida.
- «La norma»: los identificadores de evidencia pasan al detalle técnico. Cobertura: la columna «No medido o incompleto» solo aparece si hay huecos. Fuentes: se oculta si está vacía.
- Fases «Tras aceptar» y «Tras retirar»: una sola línea indicando que no forman parte de esta versión y no afectan a la nota.
- Rúbrica vigente: constante `PUBLIC_AUDIT_CURRENT_RUBRIC_VERSION` en core (`public-audit-current-rubric.ts`), compartida por worker y web. Al activar Seguridad (mac/seguridad, rúbrica v3) se cambia en ese único punto; worker y web deben desplegarse juntos.
- Con cifras publicadas, las partes sin medir (Accesibilidad, Seguridad, Transparencia) se muestran en una línea de etiquetas, no como tarjetas vacías; sus textos no cambian.
- Informe completo con nota provisional: distintivo «Observación completa; nota provisional» (literal del dictamen 52; en la lista para el abogado).
- Los hechos técnicos acreditados ocupan todo el ancho de la rejilla; sin hallazgos legales ya no dejan media pantalla en blanco.
- Fixtures reales anonimizados en `web/e2e/fixtures/real-reports/` y e2e `public-audit-v2-real-report-readability.spec.ts` (1280, 390 y 320; claro y oscuro).
## Espera en cola y recuperación (mac/cola)

- Contrato aditivo del trabajo (`GET .../jobs/<jobId>`): clave opcional `queueAhead` (entero 0 a 1000), solo con `state = queued`; cuenta análisis por delante, nunca dominios. La web la acepta ausente (API antigua) y la API puede añadirla sin romper webs antiguas que tolerasen claves extra: la web nueva sí las tolera. Pendiente en la API: requiere una función SQL nueva (migración) porque `ds_api` solo ejecuta funciones.
- Web: «Hay N análisis por delante» / «Eres el siguiente», sin minutos; explica que se puede dejar la página abierta o volver con el enlace.
- Dos consultas seguidas fallidas (red o 5xx) muestran «No conseguimos consultar el estado ahora» y se sigue reintentando; sin ningún estado leído se muestra error con «Volver a intentarlo» cuando el seguimiento se detiene. Informe con 5xx o sin red: mensaje distinto del 404 y botón de reintento.

## Coherencia entre bloques (nodo/AUTO1, 2026-12-25)

Solo presentación: no cambia datos publicados, contratos, cálculo ni notas, y vale para informes ya guardados. Caso de
referencia: informe `0f41bd10` de `desarrolloseguro.org` (`report-coherence-fixture-0f41bd10.json`). No se redacta texto
jurídico nuevo: se reutilizan literales existentes o se retira la frase que no se puede sostener.

1. Cobertura solo dice «Ninguna fase quedó a medias: todas se completaron.» si **todas** las fases de la cronología están
   completas. El análisis asistido omitido sigue siendo un límite conocido y no una fase sin medir, pero impide esa frase.
2. La cifra «Comprobaciones sin medir» no se muestra cuando vale 0 y el mismo informe tiene algo sin medir o sin ejecutar:
   una señal de Transparencia `not_measured`, un perfil de accesibilidad sin medir o la limitación
   `accept_withdraw_not_executed_in_version`. No se inventa otro recuento.
3. Transparencia «No aplica» no muestra «N de M comprobaciones aplicables medidas.» ni, sin declaración, «No hemos podido
   leer la declaración de socios de este sitio.».
4. Con la etapa de consentimiento «no aplica», las fases posteriores sin observación (`capture_observation_incomplete` o
   `accept_withdraw_not_executed_in_version`) se muestran en el detalle técnico como «No aplica». Un fallo con otra causa
   se sigue mostrando.
5. Con etapa «no aplica» por `no_unexempt_cookies_two_loads`, aviso visible (`consentNotice.visible = yes`) sin opciones y
   sin nota de aviso, no se usa el literal A1 («ni mecanismos destinados a gestionarlo»): se usa el de indicios de aviso ya
   publicado (`consent_notice_signals_observed`), seguido de las dos frases comunes.
6. El límite `accept_withdraw_not_executed_in_version` dice en «Alcance» las dos fases («Tras aceptar y Tras retirar el
   consentimiento») en lugar de «Toda la auditoría».

`recipientObservationStatus` de V2 es la constante `unknown` (la V2 no publica `dataFlows`); «No se observaron conexiones a
terceros» sale de la evidencia `third_party_request` y de la captura completa, y no se cambia.

## Coherencia entre resumen y bloques (nodo/AUTO1, segunda tanda, 2026-12-25)

- «Lo más importante» (H2): una cabecera de seguridad que existe pero no protege no se cuenta entre las que «el servidor no envía»; se explica con el mismo texto que ya usa su detalle. No cambian textos ni puntuación.
- «Notas por partes» (M2): Accesibilidad y Transparencia dicen «Incompleto» cuando su bloque lo dice.
- Transparencia (M5): sin aviso visible (`consentNotice.visible = "no"`) no se afirma que no se pudo leer la declaración de socios.


## Lote 12: lo que lee primero quien abre el informe

- Bajo los puntos de «Lo más importante», un apartado aparte de Transparencia dice que rechazar en el primer paso exige pagar (opción de pago sin opción de rechazo) y el número de socios declarados a partir de 251 (primer tramo de `TR-C1`). Manda la cifra del aviso; si no enseña ninguna, la de la lista técnica. No son hallazgos, no califican y no cambian la nota.
- Si rechazar exige pagar, la causa publicada `consent_reject_option_not_located` se explica por el pago.
- «Comprobaciones sin medir» suma las comprobaciones de la nota que no se pudieron hacer (no las de peso cero).
- Las «clave no reconocida #n» salen ordenadas por número. Ninguna tarjeta de «Notas por partes» lleva la etiqueta «Medida».

## Informe en móvil (375 px)

- La hierba y el erizo no tapan el informe (ver `meadow-hedgehog.md`).
- Los enlaces «Analizar otra web» y «Volver a analizar esta» van separados y,
  como «Solicitar revisión o rectificación», miden al menos 44 px de alto.
- La unidad «de 100» de los anillos pequeños y medianos se pinta a 12 unidades
  del `viewBox` (al menos 12 px en pantalla) sin salirse del anillo.
- El sitio sirve `/favicon.ico`, derivado del logotipo actual (`favicon.svg`).
- A 375 y 1280 px, `scrollWidth === innerWidth`.
- No cambian textos, motor ni puntuación.

- «Lo más importante» (H2, 2026-12-26): con cabeceras presentes que no protegen, ni el título dice «Falta(n)» ni la acción «las añade»; hay textos propios para «no es suficiente» y para el caso mixto.

## Informes reales del 2026-12-26 (INFORME6)

Solo presentación; no cambia notas ni el informe guardado.

- «Normativa y procedimiento» se pinta si hay un hallazgo jurídico acreditado, con o sin `legalConsequences`.
- Tope 39: se muestra el literal del dictamen 40 B3 (`CAP_TEXT_39`) y, debajo, el texto de criterio del dictamen 44, 3.
- El botón de rechazo se nombra con el texto de `consentClicks` cuando todas las cargas registran el mismo; sin él,
  «Rechazar» (`report/blocks/after-reject-wording.ts`).
- El tope 50 y la nota de los dos hechos solo dicen «instalándose o transmitiéndose» después del rechazo cuando hay un
  hallazgo que acredita instalación (`tracking_storage_appears_after_reject`) o transmisión
  (`tracking_identifier_after_reject`). Con `tracking_storage_persists_after_reject` solo, dicen que seguían presentes.
- Fuentes: los metadatos de revisión y licencia en inglés se muestran en español; un valor no previsto, tal como viene.

## Causa del tope de 50 y alcance de la portada (INT13, 2026-12-26)

Solo presentación; no cambia notas ni el informe guardado.

- La frase del tope de 50 nombra la causa publicada (`appliedCap.reason`); en informes sin motivo, la del hallazgo al
  que apunta el tope (`report/blocks/cap-sentence.ts`). Todos los literales son aprobados:
  - certificado TLS: dictamen 34 E3 (`TLS_CAP_TEXT_V1`);
  - rechazo no respetado: dictamen 44, 2 (o INF6-1 si solo consta presencia);
  - deber de información: dictamen 40 B3 (`CAP_TEXT_50_INFORMATIVE`);
  - cualquier otra causa o sin hallazgo: genérico del dictamen 16 D3.
- «Solo se ha analizado la página de inicio.» no sale si la portada no se observó: observación esencial fallida, una
  comprobación de navegación sin observar o la etapa de navegación fallida.
- «Notas por partes» en móvil (320–390 px) no parte palabras: dos columnas mientras quepa «Transparencia» entera y una
  si no (`e2e/public-audit-v2-unscored-cards.spec.ts`).

- Los nombres de servidor de «Datos y destinatarios» se parten en sus puntos (`ui/host-name.tsx`), no a mitad de etiqueta, en
  móvil de 320 px (`e2e/public-audit-v2-unscored-cards.spec.ts`).
