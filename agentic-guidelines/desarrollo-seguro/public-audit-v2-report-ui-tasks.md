# V2: troceo y briefs de la interfaz del informe

Plan de ejecución de [`public-audit-v2-report-ui.md`](public-audit-v2-report-ui.md) (la «spec»). Estado: **decisiones del desarrollador incorporadas** (D-UI-1 a D-UI-10, spec §0, 2026-12-19). El orden lo elige el agente según la norma 33 de `AGENTS.md`. Las tareas visuales esperan además a que el desarrollador apruebe la lámina UI-0 (D12 de `site-redesign-escaner-vivo.md`). Cada tarea es un PR pequeño con código, pruebas y documentación juntos.

## Qué puede empezar ya

Estas tareas no dependen de la lámina UI-0 y pueden empezar ya, en paralelo:

- **UI-0**: lámina. Solo toca `references/`.
- **UI-3**: Lighthouse del informe y del progreso. Solo toca `scripts/`.
- **UI-4**: separador de etiquetas en el consentimiento.
- **UI-T1**: estabilizar el test de progreso. Solo toca un spec.

En cuanto se fusione UI-4:

- **UI-1**: mover el informe a `public-audit-v2/report/`.

En cuanto se fusione UI-1, también en paralelo y todavía sin lámina:

- **UI-2**: textos jurídicos y vocabulario bajo prueba.
- **UI-7**: registro de bloques.
- **UI-8**: presentador del progreso.

Con la lámina aprobada: UI-5 → (UI-6a ∥ UI-6b) → vistas y bloques → UI-17.

## Orden recomendado

1. **UI-4 y UI-T1**: arreglos pequeños que dejan la base estable para mover archivos.
2. **UI-3**: da gate de Lighthouse al informe y al progreso antes de cambiar su aspecto, con línea base medida.
3. **UI-0**: en paralelo; el orquestador la presenta al desarrollador.
4. **UI-1**: aísla V2 de V1 antes de rediseñar.
5. **UI-2, UI-7 y UI-8**: blindaje jurídico, contrato de bloques y modelo del progreso. No cambian el aspecto.
6. **UI-5, UI-6a y UI-6b**: tras aprobar la lámina.
7. **UI-9a y UI-9b**: progreso con URL propia y apertura automática. Es lo más visible para el objetivo.
8. **UI-10 y UI-11**: veredicto y legal, lo más importante del informe.
9. **UI-12, UI-13, UI-14a, UI-14b y UI-15**: resto de bloques. Se fusionan de uno en uno porque comparten el registro.
10. **UI-16a y UI-16b**: vistas de entrada separadas.
11. **UI-17**: cierre integrado.
12. **F1–F4**: cuando exista su dato.

## Dependencias y paralelismo

| Tarea | Resumen | Depende de | Paralelo con | Decisiones aplicables |
|---|---|---|---|---|
| UI-0 | Lámina de solicitud, historial, progreso e informe | — | todas hasta UI-5 | D-UI-1 a D-UI-10 |
| UI-T1 | Estabilizar el test de progreso de `public-audit-v2-admission-section.spec.tsx` | — | UI-0, UI-3, UI-4, UI-1 | — |
| UI-4 | Separador de etiquetas en «Estados de consentimiento» | — | UI-0, UI-3, UI-T1 | — |
| UI-3 | Lighthouse: fixtures de API y objetivos del informe y del progreso | — | todas hasta UI-17 | D-UI-2 |
| UI-1 | Mover los módulos solo-V2 del informe a `public-audit-v2/report/` | UI-4 | UI-0, UI-3, UI-T1 | — |
| UI-2 | Textos jurídicos reexportados; pruebas de literalidad y vocabulario | UI-1 | UI-7, UI-8 | D-UI-6 |
| UI-7 | Registro de bloques (mismo DOM) | UI-1 | UI-2, UI-8 | — |
| UI-8 | Presentador puro del progreso | UI-1 | UI-2, UI-7 | D-UI-1 |
| UI-5 | Base SCSS sobre `_tokens.scss` | UI-0 aprobada, UI-1 | UI-2, UI-7, UI-8 | D-UI-5 |
| UI-6a | Primitivas de texto y estado | UI-5 | UI-6b | D-UI-6, D-UI-8 |
| UI-6b | Primitivas visuales | UI-5 | UI-6a | D-UI-5, D-UI-7 |
| UI-9a | Vista de progreso con URL propia y zona pantalla | UI-6a, UI-6b, UI-8 | bloques del informe | D-UI-1, D-UI-2, D-UI-5 |
| UI-9b | Apertura automática del informe con foco y aviso | UI-9a | bloques del informe | D-UI-3 |
| UI-10 | Cabecera y veredicto; fuera la cabecera, el pie y las anclas propios | UI-6a, UI-6b, UI-7 | UI-9a, UI-12…UI-16b | D-UI-4, D-UI-7 |
| UI-11 | Incumplimientos legales, normativa y pendientes de confirmar | UI-2, UI-10 | UI-12…UI-16b | D-UI-6, D-UI-8 |
| UI-12 | Recorrido del consentimiento | UI-6a, UI-6b, UI-7 | resto de bloques | D-UI-6 |
| UI-13 | Estado del navegador | UI-6a, UI-6b, UI-7 | resto de bloques | D-UI-8 |
| UI-14a | Datos y destinatarios; seguridad de la conexión | UI-6a, UI-6b, UI-7 | resto de bloques | D-UI-6, D-UI-8 |
| UI-14b | Cobertura, «Cómo se hizo» y fuentes | UI-6a, UI-7 | resto de bloques | D-UI-8 |
| UI-15 | Opciones de interés legítimo | UI-2, UI-6a, UI-7 | resto de bloques | D-UI-9 |
| UI-16a | Vista «Solicitar análisis» | UI-6a, UI-6b, UI-9a | bloques del informe | D-UI-10 |
| UI-16b | Vista «Consultar historial» | UI-6a, UI-6b | UI-16a, bloques | D-UI-7, D-UI-10 |
| UI-17 | Recorrido integrado, Lighthouse, limpieza y `doc/` | todas | — | todas |
| F1–F4 | Rendimiento, accesibilidad, dimensiones, prácticas de consentimiento | UI-17 y su dato en core | entre sí | — |

Notas de paralelismo:

- UI-11 a UI-15 añaden una línea cada una a `report-block-registry.ts`. Se fusionan de una en una y cada una rebasa sobre la anterior.
- UI-4 va antes de UI-1 porque ambas tocan `public-audit-report-consent-section.tsx`.
- UI-T1 toca `public-audit-v2/public-audit-v2-admission-section.spec.tsx`, que UI-1 no mueve. UI-16a reescribirá esa vista, pero el arreglo debe aterrizar antes para que la suite deje de fallar de forma intermitente.
- UI-16a y UI-16b tocan `public-audit-v2-page.tsx` y `public-audit-v2-routes.ts`. Se fusionan en secuencia.

## Preámbulo común de todos los briefs

El orquestador pega este bloque **antes** de cada brief. El subagente ejecutor (Sonnet, esfuerzo medio) no ve la conversación.

```text
Trabajas en el monorepo de DesarrolloSeguro.org (TypeScript, React 19, Vite, Vitest, Playwright, SCSS).
Tu worktree es aislado; usa rutas absolutas dentro de él. Antes de empezar:
1. Lee AGENTS.md completo. Mandan sus normas: 3 (SOLID, un archivo por responsabilidad), 8 (solo SCSS),
   9 (ninguna dependencia nueva, nada de pnpm install), 10 (si algo afecta a producto, interacción o resultado
   visual y no está decidido, PARA y pregunta al orquestador), 17 (tarea pequeña), 19 (los incumplimientos
   acreditados no se rebajan ni se esconden), 25 (imágenes optimizadas), 28 (secciones = vistas; sin anclas),
   29 (vistas con recursos visuales con significado), 30 (navegador solo headless), 31 (tests y fixtures al
   día con copy y estilos en la misma tarea).
2. Lee agentic-guidelines/desarrollo-seguro/public-audit-v2-report-ui.md (la «spec»), en especial §0
   (decisiones D-UI-1 a D-UI-10, ya cerradas: no las reabras) y este archivo de tareas.
3. NO toques: /app/ V1 (public-scan-portal.tsx y cualquier archivo que importe), auditoría privada
   (internal-audit-*, processor-auditor-*), apps/desarrollo-seguro/{api,worker,persistence}, core
   (salvo que tu brief lo diga), Grumphya ni otros servicios. No despliegues. No hagas push ni PR salvo que
   el brief lo pida. Nada de `git add -A`: añade solo tus archivos.
4. Textos jurídicos (spec §5.1): se importan de su origen y se muestran literalmente. No los redactes, no los
   resumas, no los «aclares». Vocabulario prohibido en spec §5.2. Registro (D-UI-6): títulos y textos breves
   en lenguaje llano; lo que va en plegables, en lenguaje técnico; nada que vaya más allá de lo aprobado
   por el abogado.
5. Entorno: node en ~/.nvm/versions/node/v24.20.0/bin (antepónlo al PATH). Si el worktree no tiene
   node_modules, enlázalos desde el checkout principal como indica AGENTS.md («Dependencias en worktrees
   aislados»): node_modules raíz como directorio real con enlaces por entrada (salvo
   .pnpm-task-run-state-v1). En cada apps/desarrollo-seguro/<paquete>/node_modules, directorio real con
   enlaces por entrada, salvo @desarrolloseguro/*, que deben apuntar a los paquetes de TU worktree.
   Compila core antes de typecheck, vite o vitest:
   (cd apps/desarrollo-seguro/core && ./node_modules/.bin/tsc -p tsconfig.json).
   No ejecutes `pnpm install`, `pnpm exec` ni `pnpm -r` si faltan paquetes: informa del bloqueo.
6. Verificación web (desde apps/desarrollo-seguro/web, una vez sobre el estado final):
   ./node_modules/.bin/vitest run src
   ./node_modules/.bin/tsc --noEmit
   ./node_modules/.bin/eslint src e2e --max-warnings=0
   ./node_modules/.bin/vite build && node scripts/build-public-site-assets.mjs
   Desde la raíz: node scripts/test-public-site-pages.mjs
   e2e afectados: ./node_modules/.bin/playwright test e2e/<archivo> (con acceso a loopback desde el
   primer intento; si falta el navegador, instálalo con el binario del propio paquete).
7. Capturas: Playwright con viewport {width:390,height:844} y {width:1440,height:900}, colorScheme light y
   dark, guardadas FUERA del repo. En móvil, comprueba document.documentElement.scrollWidth === innerWidth.
   Comprueba que no hay peticiones a hosts distintos de 127.0.0.1. Nunca `chrome --window-size`. No cambies
   la ventana visible del usuario.
8. Docker solo efímero (--rm) y limpio al terminar; nada de prunes globales.
9. Commits pequeños terminados en «Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>». La
   documentación (doc/ y la spec) va en el mismo commit que el código al que se refiere. Los hooks de
   Git abren loopback y Chromium: haz commit con acceso a loopback desde el primer intento.
10. Informe final: qué cambiaste (rutas), resultado de cada comando de verificación, capturas (rutas
   absolutas) y cualquier duda sin resolver. No des por buena una tarea con un comando en rojo.
```

## Briefs por tarea

### UI-0 · Lámina de las vistas V2

- **Objetivo:** prototipo estático para que el desarrollador apruebe la dirección visual antes de implementar (D12). El orquestador se lo presenta.
- **Archivo:** nuevo `agentic-guidelines/desarrollo-seguro/references/vista-informe-v2-v1.html`. Prototipo autocontenido: el CSS y el JS en línea están permitidos solo en `references/`.
- **Dirección (D-UI-5):** lenguaje de `references/vista-informe-v1.html` (anillos, fichas, tarjetas) y tokens §8 de `site-redesign-escaner-vivo.md`. Sin ventanas modales para lo legal. «Zona pantalla» oscura (`--ds-screen-*`) para los pasos del progreso, en ambos temas.
- **Contenido:**
  1. Vista «Solicitar análisis» y vista «Consultar historial», separadas (D-UI-10).
  2. Vista de progreso (spec §6.1): siete pasos en estados «Superado», «En curso», «Incompleto», «Pendiente» y «No se completó». Una variante «terminado» que muestra el aviso de apertura del informe.
  3. Vista de informe con los bloques de la spec §6.2 en orden, **sin índice ni anclas** (D-UI-4), con:
     - un incumplimiento legal acreditado siempre visible, en rojo D7;
     - un pendiente de confirmar;
     - el recorrido de las cuatro fases;
     - fichas de cookies y terceros;
     - el bloque de interés legítimo;
     - un bloque «No medido»;
     - un bloque futuro de rendimiento;
     - «Evaluación global: N de 100» (D-UI-7);
     - detalle técnico en plegables cerrados (D-UI-8).
  4. Estados vacío y de error.
  5. Botón de tema; ancho móvil y de escritorio.
- **Copy:** títulos y textos breves en lenguaje llano; el contenido de los plegables, en técnico (D-UI-6). Los textos jurídicos se copian literalmente de `apps/desarrollo-seguro/core/src/public-audit-published-copy-v1.ts` y de `public-audit-v2-legitimate-interest-options.md` (texto de la pieza A). Cada rótulo nuevo de interfaz se marca con `<!-- copy nuevo -->`.
- **Datos:** solo dominios `*.example`, con la etiqueta visible «Ejemplo».
- **Aceptación:** abre sin red; contraste AA anotado al final del archivo, como en T1 del rediseño; ninguna `<a href="#…">` dentro del informe.
- **Verificación:** capturas 390/1440 × claro/oscuro con Playwright; ninguna petición externa.
- **No tocar:** nada fuera de `references/`.

### UI-T1 · Estabilizar el test de progreso

- **Problema:** `apps/desarrollo-seguro/web/src/public-audit-v2/public-audit-v2-admission-section.spec.tsx`, caso «shows progress from request to a finished report without leaving /app/v2/», falla a veces bajo carga y pasa aislado.
  - **Causa probable:** el sondeo usa temporizadores reales con `intervalMs: 10`. El estado `running` («Capturando el tráfico») solo dura un intervalo antes de que el siguiente `loadJob` devuelva `incomplete`, mientras que `findByText` comprueba cada 50 ms. Con carga, el estado intermedio puede no llegar a verse.
- **Objetivo:** que el test sea determinista sin cambiar el comportamiento del producto.
- **Pasos:**
  1. Confirma la causa (por ejemplo, ejecutando el caso con carga simulada o con `--sequence.repeat`, o razonando sobre los tiempos) y descríbela en el informe.
  2. Sustituye los `mockResolvedValueOnce` encadenados por promesas controladas desde el test (*deferred*): cada `loadJob` queda pendiente hasta que el test lo resuelva, y solo después de comprobar «Capturando el tráfico» el test libera la respuesta `incomplete`.
  3. Alternativa válida: `vi.useFakeTimers({ shouldAdvanceTime: false })` y `vi.advanceTimersByTimeAsync(intervalMs)` entre aserciones.
  4. Revisa con el mismo criterio los demás casos de ese archivo y de `use-public-audit-v2-jobs.spec.tsx` que dependan de temporizadores reales, y corrígelos igual si tienen la misma carrera.
- **Prohibido:** sleeps arbitrarios, subir `timeout`, `retry` o aumentar `intervalMs` como único arreglo, y cambiar código de producción (salvo que demuestres un fallo real del hook; en ese caso, para y avisa).
- **Aceptación:**
  - el caso pasa 50 veces seguidas con `./node_modules/.bin/vitest run src/public-audit-v2/public-audit-v2-admission-section.spec.tsx --sequence.repeat=50` (o el mecanismo equivalente de la versión instalada);
  - también pasa dentro de `vitest run --coverage` completo;
  - el informe incluye los tiempos antes y después.

### UI-4 · Separador de etiquetas en «Estados de consentimiento»

- **Objetivo:** corregir «Observación con perjuicioObservada». Las etiquetas de resultado, estado y causa de una observación se concatenan sin separador en `apps/desarrollo-seguro/web/src/public-scan-portal/public-audit-report-consent-section.tsx`.
- **Pasos:** prueba roja que exija que el texto accesible de cada observación separe resultado, estado y causa (por ejemplo, con « · » o con elementos separados); arreglo mínimo; sin cambiar el copy de `public-audit-report-copy.ts`.
- **Aceptación:** la prueba pasa; solo cambian ese componente y su prueba; captura del bloque en móvil.

### UI-3 · Lighthouse del informe y del progreso con fixtures

- **Objetivo:** dar gate ≥ 96 al informe y a la vista de progreso. Hoy solo se mide `/app/v2/` vacío porque el servidor del laboratorio no sirve la API.
- **Archivos:**
  - `scripts/lighthouse-static-server.mjs` y `scripts/lighthouse-targets.mjs`;
  - sus specs (`scripts/lighthouse-lab.spec.mjs` y los que correspondan);
  - fixtures JSON en `scripts/fixtures/`;
  - `agentic-guidelines/desarrollo-seguro/lighthouse-laboratory.md`.
- **Fixtures:**
  - un informe V2 válido, generado a partir de `publicAuditReportV2Fixture("browser-state")` de `apps/desarrollo-seguro/web/src/public-scan-portal/public-audit-report-test-fixture.ts` (o su nueva ruta tras UI-1) y validado con `parsePublicAuditPublicReportV2` en un test;
  - un trabajo en estado `running` con `progress: { stage: "capture", code: "started" }` que valide el parser de `public-audit-v2-admission-api.ts`.
- **Comportamiento del servidor:**
  - responde **solo** a `GET /api/desarrollo-seguro/v1/public-audit-v2/reports/<id del fixture>` y a `GET …/domains/example.org/jobs/<id del fixture>`, con `Cache-Control: no-store`;
  - cualquier otra ruta `/api/` sigue en 404;
  - el laboratorio sigue con `--network none`.
- **Objetivos nuevos de Lighthouse:**
  - `v2-report`: `/app/v2/?audit-report=<id>&audit-host=example.org`;
  - `v2-progress`: `/app/v2/?audit-job=<id>&audit-host=example.org`. Desde UI-9a esta URL pinta la vista de progreso.
- **Aceptación:**
  - tests del servidor: rutas servidas, ruta no servida y cabeceras;
  - laboratorio local en Docker (comando de `lighthouse-laboratory.md`) con `v2`, `v2-report` y `v2-progress` en móvil y escritorio, y puntuaciones anotadas como línea base;
  - si un objetivo queda hoy por debajo de 96, **no** lo silencies ni lo pases a informativo: informa de las causas al orquestador, que decide.
- **No tocar:** el servidor de producción ni la API.

### UI-1 · Mover el informe V2 a `public-audit-v2/report/`

- **Objetivo:** que todo lo exclusivo de V2 viva bajo `apps/desarrollo-seguro/web/src/public-audit-v2/`, para cambiarlo sin riesgo para V1.
- **Pasos:**
  1. Repite el `grep` de importadores de la spec §2.3 y confirma que ningún archivo de V1 importa los módulos a mover.
  2. Haz `git mv` de `public-scan-portal/public-audit-report*` (tsx, ts, scss, specs y fixture) y de `public-audit-model-advisory-copy-v2.ts` a `public-audit-v2/report/`, conservando los nombres.
  3. Actualiza los imports, incluidos los de `public-audit-v2/*.ts(x)` y sus specs.
  4. Sin cambios de lógica, copy ni estilos.
- **Aceptación:**
  - `git diff -M --stat` solo muestra renombrados y cambios de import;
  - el mismo número de pruebas en verde antes y después (anota ambas cifras);
  - `public-scan-portal.tsx` y los componentes de V1 sin cambios.
- **No tocar:** `report-evidence-format.ts`, `public-date-format.ts` ni ningún módulo que use V1.

### UI-2 · Textos jurídicos y vocabulario bajo prueba

- **Objetivo:** blindar la spec §5 antes de rediseñar.
- **Archivos:**
  - nuevo `public-audit-v2/legal-texts/approved-legal-texts.ts`: solo reexporta constantes existentes de core y de `report/`, sin redactar nada; y su `approved-legal-texts.spec.ts`;
  - utilidad de prueba `public-audit-v2/test-support/published-vocabulary.ts` y su spec;
  - pruebas que renderizan la vista del informe con cada fixture V2 (`complete`, `incomplete`, `grave-cap`, `critical-cap`, `unknown-destination`, `browser-state`) y con la variante legal de `public-audit-report-legal-finding.spec.tsx`.
- **La utilidad falla si:**
  - el texto renderizado contiene «ilegal», «vende datos», «sanción impuesta», «susceptible de sanción» o «posible incumplimiento»;
  - aparece «€» fuera de `PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1`;
  - con consecuencias legales, el bloque común no aparece exactamente una vez.
- **Aceptación:** todas las pruebas pasan sobre el código actual. Si alguna falla, es un hallazgo: informa y no lo corrijas sin preguntar.

### UI-7 · Registro de bloques

- **Objetivo:** introducir el contrato `ReportBlockDefinition` de la spec §4.1 sin ningún cambio visible.
- **Archivos:**
  - `public-audit-v2/report/report-block-registry.ts` y su spec;
  - `public-audit-v2/report/report-view.tsx`, que compone la cabecera actual y los bloques del registro;
  - adaptación de `public-audit-report.tsx` para delegar en él.
- **Pasos:** envuelve cada sección actual en una definición (`id`, `order`, `select`, `Component`) con el **orden actual**. `select` devuelve `null` cuando la sección hoy no se pinta (por ejemplo, estado del navegador sin evidencia).
- **Aceptación:**
  - pruebas del registro: ids únicos, orden estable, `null` → no se pinta;
  - el DOM del informe con cada fixture es idéntico al anterior (comparación de `container.innerHTML` antes y después).

### UI-8 · Presentador del progreso

- **Objetivo:** modelo puro «trabajo → pasos» para la vista de progreso.
- **Archivos:** `public-audit-v2/progress/progress-presenter.ts` (con su spec) y `public-audit-v2/progress/progress-copy.ts`.
- **Reglas (spec §6.1, D-UI-1):**
  - siete pasos en el orden de `PUBLIC_AUDIT_V2_STAGES`;
  - los anteriores al actual, «Superado», sin afirmar resultado;
  - el actual traduce `code` según la spec §4.4;
  - los siguientes, «Pendiente»;
  - `queued` → todos «Pendiente»;
  - `complete` e `incomplete` → señal `openReport` con `reportId`;
  - `failed` → motivo llano de `ERROR_LABELS` y sin señal de apertura;
  - sin porcentajes ni estimaciones de tiempo; el tiempo transcurrido se calcula solo desde `startedAt`.
- **Copy:** nombres de paso y frase por paso en lenguaje llano (D-UI-6). Son propuesta hasta la lámina aprobada: márcalos como tales en el informe.
- **Aceptación:** tabla de casos que cubre cada `state` × `code` × etapa y cada `errorCode`.

### UI-5 · Base SCSS

- **Estado:** implementada. Alias en `public-audit-v2/styles/_report-tokens.scss` (espacio, tipografía, formas, anchos y punto de corte de la lámina, todos sobre `t.$*`); las vistas de entrada se centran en `$reading-width`; sin `rem`, sin pila `system-ui` propia y sin colores literales en `public-audit-v2/`.
- **Objetivo:** V2 sobre los tokens del sitio (spec §4.3), con los valores de la lámina aprobada.
- **Archivos:**
  - `public-audit-v2/styles/_report-tokens.scss`, con alias de V2 sobre `t.$*` si hacen falta;
  - `public-audit-v2-page.scss`, `public-audit-v2-admission.scss` y `report/*.scss`;
  - si falta un color, `desarrollo-seguro/styles/_themes.scss`, en ambos temas.
- **Pasos:** sustituye los `rem` y la pila `system-ui` propios por `t.$font-text`, `t.$type-*`, `t.$space-*` y `t.$radius-*`; centra los contenedores de las vistas de entrada.
- **Aceptación:**
  - `grep -E '#[0-9a-fA-F]{3,8}|rgba?\(' apps/desarrollo-seguro/web/src/public-audit-v2` no devuelve nada;
  - no queda ninguna pila `system-ui` propia;
  - capturas antes y después;
  - `node scripts/test-public-site-pages.mjs` y la suite web en verde.

### UI-6a · Primitivas de texto y estado

- **Archivos:** `public-audit-v2/ui/{report-block,state-badge,level-badge,plain-explainer,technical-details}.{tsx,scss,spec.tsx}`.
- **Reglas:**
  - spec §4.2 y §4.4;
  - `LevelBadge` usa `--ds-danger*` solo para «Incumplimiento legal acreditado»;
  - `TechnicalDetails` está cerrado por defecto (D-UI-8) y una prueba comprueba que rechaza un modelo de nivel legal acreditado;
  - el copy sale de `public-audit-v2/copy/`.
- **Aceptación:** pruebas de rol, nombre, jerarquía y texto visible por estado; captura de un catálogo de primitivas en ambos temas, con una página de prueba temporal fuera del repo.

### UI-6b · Primitivas visuales

- **Archivos:** `public-audit-v2/ui/{score-ring,metric-tile,pictogram,responsive-table}.{tsx,scss,spec.tsx}`.
- **Reglas:**
  - `ScoreRing`: SVG con texto «Evaluación global: N de 100» (D-UI-7) y estado «Sin nota» con su motivo; sin «%»;
  - `MetricTile`: sin cifra si el estado no es «Medido»;
  - pictogramas: SVG en línea, `aria-hidden`, 112×72, trazo 2;
  - `ResponsiveTable`: apila las filas a 390 px sin desbordar.
- **Aceptación:** pruebas; capturas 390/1440; animaciones desactivadas con `prefers-reduced-motion`.
- **Estado:** implementada. `public-audit-v2/ui/` añade `ScoreRing` (con `score-ring-geometry.ts`), `MetricTile` (unión discriminada `measured` / `not-measured`), `Pictogram` (con `pictogram-shapes.tsx`, los 13 dibujos de la lámina, tonos `accent` y `bad`) y `ResponsiveTable` (celdas con `data-label`, apilado bajo 820 px). Aún no las usa ninguna vista.

### UI-9a · Vista de progreso con URL propia

- **Objetivo:** el progreso es una vista con URL `/app/v2/?audit-job=<id>&audit-host=<dominio>` (D-UI-2), con zona pantalla (D-UI-5) y solo pasos (D-UI-1).
- **Archivos:**
  - `public-audit-v2-routes.ts`: `buildJobHref` y lectura de `audit-job`;
  - `public-audit-v2-page.tsx`: estado de página nuevo;
  - `public-audit-v2/progress/*`: componentes `StageTrack` y vista, y un hook de sondeo de **un** trabajo reutilizando la lógica de `use-public-audit-v2-jobs.ts`, sin duplicarla;
  - `public-audit-v2-request-form.tsx` o su sustituto: al admitirse, navega a la vista de progreso;
  - e2e `e2e/public-audit-v2-progress.spec.ts`;
  - `doc/public-audit-v2-admission.md`.
- **Reglas:**
  - spec §6.1;
  - el `id` y el dominio de la URL se validan antes de llamar a la API; si no son válidos, mensaje de error y enlace a «Solicitar análisis»;
  - una recarga reanuda el sondeo;
  - nada en cookies ni en almacenamiento del navegador;
  - `aria-live="polite"` solo cuando cambia el paso o el estado;
  - paso actual con `aria-current="step"`;
  - límite de sondeos con botón «Seguir comprobando».
- **Aceptación:**
  - e2e con API simulada que recorre `queued` → `running` (varias etapas y códigos) → `failed`, con recarga a mitad;
  - teclado y reduced-motion;
  - capturas;
  - el e2e de `public-portal.spec.ts` que afirma «Capturando el tráfico» o «Análisis de esta sesión» se actualiza en la misma tarea;
  - el objetivo Lighthouse `v2-progress` de UI-3 queda ≥ 96.
- **Estado:** UI-9a aprobada por el desarrollador (2026-12-21): un análisis fallido muestra los siete pasos como «Sin información»; copy nuevo de la lámina aprobado; los literales #8a1d0e/#9c2414 pasaron a tokens (refactor previo a UI-17): `--ds-danger-ink` (chip/estado: #ffb9ae en oscuro, #8a1d0e en claro, ya existente) y `--ds-danger-text` (texto grande e iconos: #ff6a55 en oscuro, #9c2414 en claro, nuevo en `_themes.scss`). Una spec impide literales hexadecimales en los .scss de public-audit-v2/.
- **Decisiones aprobadas por el desarrollador (2026-12-21):**
  - UI-10: el chip «Completo» usa tono neutro, sin check.
  - UI-13: las dos fases del estado del navegador comparten título y se distinguen por el eyebrow; el nombre accesible incluye el eyebrow.
  - UI-11: los hechos acreditados no legales van en un plegable cerrado «Otros hechos acreditados (N)».
  - UI-14a: una conexión es «Medido» si su certeza es `confirmed` e «Incompleto» si no.
  - UI-15: sin explicación llana aparte (opción a); el bloque va como en la lámina b80 y la spec §6.2.
  - UI-16a (aceptadas por el orquestador): ruta `/app/v2/?view=history` y enlace «Consultar informes anteriores».

### UI-9b · Apertura automática del informe

- **Objetivo:** al terminar el análisis, el informe se abre solo y de forma accesible (D-UI-3).
- **Archivos:** `public-audit-v2/progress/*`, `public-audit-v2-page.tsx`, componente de cabecera del informe (o el `h1` actual si UI-10 no se ha fusionado) y e2e.
- **Reglas:**
  - con `complete` o `incomplete`, `history.replaceState` a la URL del informe (`buildReportHref`) y carga sin recargar la página;
  - al pintarse, foco en el `h1` del informe (`tabIndex={-1}`, sin contorno de foco persistente si la lámina lo indica);
  - región `aria-live="polite"` con «El análisis ha terminado. Se muestra el informe de <dominio>.»;
  - la región de aviso permanece montada y solo anuncia tras cargar el informe validado; una apertura manual no mueve el foco ni anuncia;
  - si falla la carga, se presenta el error sin anunciar un informe mostrado;
  - con `failed` no hay redirección;
  - «Atrás» no vuelve a un análisis terminado.
- **Aceptación:** e2e: `running` → `incomplete` → URL del informe, `document.activeElement` es el `h1` y el aviso existe una vez; prueba unitaria del aviso; capturas.

### UI-10 · Cabecera del informe y veredicto

- **Archivos:** `report/report-view.tsx`, `report/blocks/verdict-*`, `public-audit-v2-page.tsx`, y las specs y e2e de la página.
- **Reglas:**
  - se eliminan la cabecera con logotipo, el pie, el enlace de salto y la **barra de anclas** propios del informe (D-UI-4); quedan la cabecera y el pie del sitio;
  - el veredicto usa `ScoreRing` con «Evaluación global: N de 100» (D-UI-7), el título y la descripción de `resolvePublicAuditSummaryCopyV1` sin cambios, una explicación llana aparte y fichas con el recuento por nivel;
  - los topes por severidad llevan «Severidad del informe (criterio interno)»;
  - enlace «Ver otros informes de <dominio>» a la vista de historial.
- **Aceptación:**
  - un solo `h1`, una sola cabecera y un solo pie;
  - cero `a[href^="#"]` dentro del informe (prueba);
  - pruebas de nota disponible y de nota no disponible con motivo;
  - prueba de vocabulario (UI-2) en verde.
- **Estado:** implementada. `report-view.tsx` ya no pinta cabecera con logotipo, enlace de salto, barra de anclas ni pie; solo `VerdictBlock` (`report/blocks/verdict-*`: presentador puro, cabecera con el único `h1` enfocable, `ScoreRing`, explicación llana, fichas de recuento y topes por severidad) y los bloques. Los `order` del registro siguen la spec §6.2. El enlace «Ver otros informes de <dominio>» pasa a UI-14b (bloque de fuentes, según la lámina); `public-audit-v2-page.tsx` no se toca porque ya enfoca el `h1`.

### UI-11 · Incumplimientos legales, normativa y pendientes de confirmar

- **Archivos:** `report/blocks/legal-findings-*`, `report/blocks/legal-procedure-*`, `report/blocks/pending-findings-*` y sus specs. Retira la sección de hallazgos antigua cuando quede sin uso.
- **Reglas:**
  - spec §5 y criterios (a)–(i) de `public-audit-v2-legal-tracker-findings.md`;
  - tarjetas legales siempre visibles (nunca plegadas), en rojo D7, con descargo, fecha y condiciones de medición;
  - el bloque común aparece una vez;
  - candidatos y pistas de Luna con su texto exacto y «no forma parte de la puntuación»;
  - «Cómo se formó la nota» va en `TechnicalDetails` cerrado, en lenguaje técnico.
- **Aceptación:** pruebas de literalidad y vocabulario en verde; las pruebas actuales de hallazgos legales siguen en verde, o se actualizan en la misma tarea sin cambiar ningún texto jurídico.
- **Estado:** implementada. `PublicAuditReportFindingsSection` pinta los bloques `legal-findings`, `legal-procedure` y `pending-findings` (`report/blocks/`) sobre `ReportBlock` y `FactCard` (nuevo en `ui/`), más dos plegables cerrados (otros hechos acreditados no legales y «Cómo se formó la nota»). Fuentes citadas como texto, sin anclas. Falta registrar los bloques en `report-block-registry.tsx` (otro PR).

### UI-12 · Recorrido del consentimiento

- **Archivos:** `report/blocks/consent-journey-*` y sus specs.
- **Reglas:**
  - `PhaseJourney` con las cuatro fases y su estado llano (spec §4.4);
  - resuelve la ambigüedad «Observado» + «No hay observaciones publicadas» con un texto llano que distinga «fase observada sin resultados publicables» de «fase no observada»; el texto exacto sale de la lámina aprobada;
  - el detalle por observación va en `TechnicalDetails`.
- **Aceptación:** lista semántica equivalente al diagrama; pruebas por estado de fase.
- **Textos aprobados por el usuario (2026-12-21), literales.** Pies de fase: `before_consent` «Entramos sin tocar nada.»; `rejected` «Pulsamos «Rechazar» y miramos qué sigue activo.»; `accepted` «Pulsamos «Aceptar».»; `withdrawn` «Retiramos el consentimiento ya dado.». Textos de estado: fase observada sin resultados publicables «Probamos esta fase, pero no hay resultados que podamos publicar.»; fase no observada «No pudimos probar esta fase esta vez. No cuenta ni a favor ni en contra.». Correspondencia: `unavailable` y `blocked` se tratan como fase no observada («No medido»).
- **Estado:** implementada. `report/blocks/consent-journey-*` (presentador puro con mapeo exhaustivo de `PHASE_STATES`, bloque sobre `ReportBlock`, SCSS y specs); `public-audit-report-consent-section.tsx` queda como punto de entrada. Cuatro fases en `ol`; `unavailable` y `blocked` se muestran como «No medido» y `observed` sin observaciones como «Medido», con los textos aprobados; detalle por observación en `TechnicalDetails` cerrado.

### UI-13 · Estado del navegador

- **Archivos:** `report/blocks/browser-state-*` (a partir de `public-audit-report-browser-state-*`) y sus specs.
- **Reglas:**
  - fichas de totales con `MetricTile`;
  - tarjetas de proveedor reconocido;
  - los no reconocidos, sin atribuirles finalidad;
  - la tabla, en `ResponsiveTable` dentro de un `TechnicalDetails` cerrado;
  - nunca valores ni nombres de claves no reconocidas;
  - los textos actuales de privacidad quedan intactos.
- **Aceptación:** las pruebas actuales del estado del navegador siguen en verde, o se actualizan sin cambiar textos; sin desbordamiento a 390 px.
- **Estado:** implementada. `PublicAuditReportBrowserStateSection` compone piezas nuevas de `report/blocks/browser-state-*` dentro de `ReportBlock` (título y «Qué significa» del b60, fase en el eyebrow): `MetricTile` para totales, tarjetas de proveedor reconocido, no reconocidos solo en recuento, tabla en `ResponsiveTable` dentro de `TechnicalDetails` cerrado y textos de privacidad literales. El diagrama SVG de la lámina se omite: el DTO no aporta la relación sitio-tercero por fase sin inventarla.

### UI-14a · Datos y destinatarios, y seguridad de la conexión

- **Archivos:** `report/blocks/data-flows-*`, `report/blocks/connection-security-*` y sus specs.
- **Reglas:**
  - titular llano: qué es un destinatario y qué comprueba cada medición (DNS, certificado, respuesta del servidor, cabeceras), con estado por comprobación;
  - los códigos (`A`, `AAAA`, HTTP, nombres de cabecera) solo dentro de `TechnicalDetails` cerrado, en lenguaje técnico (D-UI-6, D-UI-8).
- **Aceptación:** pruebas por estado; vocabulario en verde.
- **Estado:** implementada. `report/blocks/data-flows-*` y `connection-security-*` (presentador puro, bloque sobre `ReportBlock`, SCSS y specs) más `check-row-list` (filas medido/no medido); `public-audit-report-data-section.tsx` y `-measurements-section.tsx` quedan como puntos de entrada. Las citas de fuente son texto sin ancla; DNS, A/AAAA, HTTP y cabeceras solo en el detalle técnico cerrado.

### UI-14b · Cobertura, «Cómo se hizo» y fuentes

- **Archivos:** `report/blocks/coverage-*`, `report/blocks/method-*`, `report/blocks/sources-*` y sus specs.
- **Reglas:**
  - «Qué se pudo comprobar y qué no» como lista medido/no medido;
  - cronología, redirecciones, navegaciones y versiones de reglas y rúbrica dentro de `TechnicalDetails` cerrado;
  - fuentes con enlace externo `rel="noopener noreferrer"` y aviso de sitio externo.
- **Aceptación:** pruebas; el texto de límites conocidos no cambia.
- **Estado:** implementada (feat/v2-report-ui-14b): bloques coverage-*, method-* y sources-* sobre `ReportBlock`; cronología, redirecciones, navegaciones y versiones en `TechnicalDetails` cerrado; fuentes con `noopener noreferrer`, aviso de sitio externo y enlace al historial.

### UI-15 · Opciones de interés legítimo

- **Objetivo:** mostrar ya `legitimateInterestOptions` en su bloque (D-UI-9). No depende de la bandera: el bloque se pinta cuando el informe trae el campo; la activación en producción la gestiona el orquestador.
- **Archivos:** `report/blocks/legitimate-interest-*`, sus specs y un fixture con `legitimateInterestOptions`.
- **Reglas:**
  - `blockTitle` y `text` literales del informe;
  - nivel «Hecho medido» y fase «Estado inicial del aviso de cookies»;
  - eyebrow «Opciones del aviso», `blockTitle` literal como título, `LevelBadge` «Hecho medido», fase «Estado inicial del aviso de cookies» y `text` literal, como en la lámina b80 y la spec §6.2;
  - sin explicación llana aparte (decisión del desarrollador, 2026-12-21, opción a) y sin calificación ni consecuencia añadidas;
  - sin cuantías ni precepto;
  - `select` devuelve `null` si el campo no existe.
- **Aceptación:** prueba de literalidad contra el texto de la pieza A del dictamen #6 en `public-audit-v2-legitimate-interest-options.md`; vocabulario en verde.
- **Estado:** implementada (feat/v2-report-ui-15b): bloque `legitimate-interest` (order 80) con presentador puro, `LevelBadge` «Hecho medido» y fase; título y texto literales del informe; sin el campo no se pinta; fixture `legitimate-interest`.

### UI-16a · Vista «Solicitar análisis»

- **Archivos:** `public-audit-v2-page.tsx`, `public-audit-v2-routes.ts`, `public-audit-v2-admission-section.tsx`, `public-audit-v2-request-form.tsx`, sus SCSS y specs, y `e2e/public-portal.spec.ts`.
- **Reglas (D-UI-10, spec §6.3):**
  - vista propia con su `h1`;
  - pictograma y tres frases llanas sobre qué hace el análisis;
  - sin casilla de autorización (retirada por decisión del desarrollador; la API mantiene `authorized: true` como constante);
  - al admitirse, navega a la vista de progreso (UI-9a);
  - enlace a «Consultar historial»;
  - sin «V2» visible en eyebrows ni títulos;
  - se retira la lista «Análisis de esta sesión».
- **Aceptación:** los e2e y specs que afirman los textos antiguos se actualizan en la misma tarea; capturas.
- **Estado:** implementada. `/app/v2/` abre `PublicAuditV2RequestView` (h1 «Mira qué hace una web con tus datos», tres pasos con pictograma, formulario de dominio sin casilla de autorización (retirada por #287) y enlace «Consultar informes anteriores» a `/app/v2/?view=history`, ruta nueva `view=history` en `public-audit-v2-routes.ts`). Al admitirse navega a la vista de progreso. La vista de historial actual sigue en `public-audit-v2-page.tsx` hasta UI-16b, sin «V2» en el eyebrow y sin la sección de solicitud.

### UI-16b · Vista «Consultar historial»

- **Archivos:** `public-audit-v2-page.tsx` (o un componente de historial extraído), `public-audit-v2-routes.ts`, sus SCSS y specs.
- **Reglas (D-UI-10, spec §6.3):**
  - vista propia con su `h1` y la ruta fijada en la lámina;
  - formulario de dominio;
  - lista con fecha, estado llano y «Evaluación global: N de 100» o «Sin nota» con su motivo (D-UI-7);
  - sin informes: explicación y enlace a «Solicitar análisis»;
  - las rutas con `audit-host` y `audit-report` no cambian.
- **Aceptación:** pruebas de vacío, error y lista; e2e del recorrido historial → informe; capturas.
- **Estado:** implementada. `/app/v2/?view=history` y `?audit-host=` abren `PublicAuditV2HistoryView` (h1 «Consulta el historial de una web», formulario «Buscar informes», lista con fecha y hora de Madrid, estado llano y «Evaluación global: N de 100» o «Sin nota · no se pudo comprobar lo suficiente», vacío con enlace a «Solicitar análisis»). Presentador puro y copy en `copy/history-view-copy.ts`; `public-audit-v2-page.tsx` solo carga datos. Rutas sin cambios. El historial no trae códigos de motivo de nota, así que el motivo es la frase única de la lámina.

### UI-17 · Integración, Lighthouse, limpieza y documentación

- **Objetivo:** cerrar el rediseño con el recorrido completo (norma 21).
- **Pasos:**
  1. e2e integrado solicitar → progreso → apertura automática del informe → historial, en ambos temas y con reduced-motion;
  2. Lighthouse `v2`, historial, `v2-progress` y `v2-report` ≥ 96 en móvil y escritorio;
  3. eliminar clases, SCSS y componentes huérfanos;
  4. documentación: `doc/public-audit-v2-report-view.md` (nuevo, para personas) y actualización de `doc/public-audit-v2-read-only-entry.md`, `doc/public-audit-v2-admission.md` y `doc/public-audit-v2-browser-state-view.md`;
  5. marcar la spec como implementada;
  6. Sonar local.
- **Aceptación:** criterios globales de la spec §9.
- **Estado:** implementada (feat/v2-report-ui-17). e2e integrado `public-audit-v2-journey.spec.ts` (solicitar, progreso, apertura automática con foco y aviso, historial, informe; claro y oscuro; con y sin reduced-motion). Lighthouse: `v2-history` nuevo y bloqueante (100); CLS del informe corregido (79 a 96 en móvil) reservando el alto de pantalla durante la carga; `v2-progress` bloqueante en 96; `v2-report` sigue informativo (96, una ejecución de 95) porque el LCP lo fija la cadena HTML, JS y API (ver `lighthouse-laboratory.md`). Limpieza: SCSS huérfano de la página y del informe, seis secciones que solo delegaban (registradas ahora con los componentes de `blocks/`), el re-export del presentador del navegador y dos funciones de copy sin uso. Documentación: `doc/public-audit-v2-report-view.md` (nuevo) y actualizadas la de entrada de solo lectura, admisión y estado del navegador.

### UI-18 · Seguir la etapa activa durante el análisis

- **Objetivo:** que la etapa activa no se salga de la vista mientras el análisis avanza y que parezca viva (no atascada).
- **Archivos:** `progress/use-follow-active-stage.ts` (hook nuevo), `progress/stage-track.tsx` y `.scss`, sus specs, `e2e/public-audit-v2-progress.spec.ts` y `doc/public-audit-v2-report-view.md`.
- **Reglas:**
  - «Focus» se interpreta como mantener la etapa activa **visible**, no como mover el foco del teclado. Un cambio de foco automático y repetido en cada etapa interrumpiría al lector de pantalla y a quien navega con teclado (WCAG 3.2.1 y 3.2.2, cambios de contexto inesperados); el anuncio ya lo hace la región `aria-live`. El hook nunca toca `document.activeElement`.
  - Al cambiar la etapa activa se llama a `scrollIntoView({ block: "nearest", behavior })`: `"smooth"` salvo con `prefers-reduced-motion: reduce`, que usa `"auto"`. Con `nearest` no se mueve si ya está visible por completo.
  - No se desplaza si hubo scroll manual (rueda, táctil o teclas de desplazamiento) en los últimos 3 s, ni en la primera pintura.
  - La etapa activa lleva `aria-current="step"` (ya lo tenía) y un spinner: anillo SCSS con `var(--ds-screen-accent)`, `aria-hidden="true"`, sin texto nuevo. Con reduced-motion no gira: queda un anillo parcial fijo.
- **Aceptación:** pruebas del hook (desplaza al cambiar, no tras scroll manual, `auto` con reduced-motion, no mueve el foco) y del spinner (solo en la activa, `aria-hidden`); e2e a 390x844 que avanza varias etapas y comprueba que la activa queda en el viewport y que el foco no se mueve; en reduced-motion el spinner no tiene animación; capturas a 390 y 1440 en claro y oscuro.
- **Estado:** implementada (feat/v2-report-ui-18). Hook `useFollowActiveStage` aplicado en `StageTrack`, spinner con anillo de acento sobre el icono de la etapa activa y `scroll-margin-block` para no quedar bajo la cabecera fija. Pruebas unitarias y e2e en móvil; la guía de progreso de `doc/public-audit-v2-report-view.md` lo describe.

### P-1 · Pantalla de espera: nunca «En cola» con el trabajo en marcha y sin retrocesos de fase

- **Objetivo:** que la tarjeta de la pantalla de espera no diga «En cola» con el análisis en marcha y que las fases superadas no retrocedan.
- **Archivos:** `progress/progress-presenter.ts`, `progress/stage-now.tsx`, `progress/progress-copy.ts`, `progress/progress-page.tsx`, módulo y hook de memoria monótona nuevos en `progress/`, sus specs y `e2e/public-audit-v2-progress.spec.ts`.
- **Reglas y aceptación:** spec §13 (P-1).
- **Estado:** implementada (feat/v2-progress-p1-running-panel). «En cola» solo con `queued`; `running` sin paso en curso muestra la última fase completada («En marcha»); el índice de fase nunca baja durante la vida de la página (módulo `hold-stage-floor` y hook). Copy aprobado por el usuario, modal 2026-12-22.

### P-2 · Pantalla de espera: indicador de actividad animado por icono

- **Objetivo:** sustituir el anillo giratorio por la animación propia de cada glifo de fase y aclarar los fondos del contenedor del icono.
- **Archivos:** `progress/progress-glyph.tsx`, `progress/progress-glyph-motion.scss` (nuevo), `progress/stage-track.tsx` y `.scss`, sus specs y `e2e/public-audit-v2-progress.spec.ts`.
- **Reglas y aceptación:** spec §14 (P-2); lámina `references/vista-espera-v2-p2.html`.
- **Estado:** implementada (feat/v2-progress-p2-icon-animation). Anillo eliminado; glifos con grupos `a-*` animados solo en la fase en curso (`svg.is-animated`), sin animación con movimiento reducido; fondos aclarados con `color-mix` sobre tokens.

### UI-21 · Reducir lo que se descarga antes del primer pintado en las vistas V2

- **Objetivo:** dar margen real al Rendimiento móvil de `v2-progress` y `v2-report` (LCP simulado de 2,7 s fijado por la descarga del paquete JS de 178 kB y por el SVG del isotipo que el JS pedía al arrancar, no por la API: diagnóstico de UI-19, #314), y pasar `v2-report` a bloqueante.
- **Archivos:** `web/index.html` (precarga del isotipo); `web/src/app-root.tsx` (V1 en su propio paquete); `web/src/public-audit-v2/report/public-audit-report-chunk.ts` y `load-report-chunk.ts` (paquete del informe: vista y validador), `public-audit-v2-page.tsx` y `public-audit-v2-api.ts` (lo piden a la vez que los datos); `web/src/spa-boot/` (guion de arranque y plugin de Vite); `web/vite.config.ts`; `scripts/lighthouse-static-server.mjs` (envía la CSP generada) y su spec; `scripts/lighthouse-targets.mjs` y su spec; `lighthouse-laboratory.md`; `doc/ci-cd.md`.
- **Reglas:** sin dependencias nuevas, mismo comportamiento y copy; V1 no empeora; cada cambio se mide en intercalado y se descarta el que empeore otra vista; la CSP generada no admite `'unsafe-inline'` ni `'self'` en scripts. Los paquetes diferidos no cargan bajo esa CSP si cuelgan de un `<script type="module">` del HTML (Chromium los considera insertados por el analizador): el guion de arranque crea el módulo de entrada y los diferidos de su ruta, con integridad, y así los admite `'strict-dynamic'`.
- **Aceptación:** entrada de las vistas V2 sin informe de 178 a 89 kB (gzip); las 20 ejecuciones móviles de `v2-progress` y `v2-report` con al menos 96 en Rendimiento, Accesibilidad y Buenas prácticas; V1, `v2` y `v2-history` sin empeorar; el laboratorio envía la CSP y no hay errores de consola; pruebas del guion de arranque y del plugin; e2e de web en serie en verde.
- **Estado:** implementada (perf/v2-report-ui-21). Entrada de 178 a 89 kB gzip; LCP móvil de `v2-progress` 2,72 s a 2,27 s (98) y de `v2-report` 2,72 s a 2,50 s (97); `v2-report` pasa a bloqueante y termina la excepción de 2026-12-19. Descubierto y resuelto: la CSP de producción bloquea los paquetes diferidos colgados de un módulo del HTML, y el laboratorio no la enviaba (ahora sí). Ver `lighthouse-laboratory.md`.

### UI-20 · Copy del paso 1 de «Solicitar análisis»

- **Objetivo:** la casilla de autorización se retiró en #287; el texto del paso 1 («Confirmas que puedes pedirlo y empezamos.») quedó desfasado.
- **Archivos:** `copy/request-view-copy.ts`, su spec de literalidad, la lámina `references/vista-informe-v2-v1.html` (con nota «copy actualizado 2026-12-21, aprobado por el usuario»).
- **Reglas:** el texto del paso 1 es literalmente «Indicas el dominio y empezamos» (aprobado por el usuario, sin punto final); el título «1. Nos dices el dominio» no cambia.
- **Aceptación:** prueba de literalidad; e2e public-portal y journey en verde; capturas 390 y 1440 en claro y oscuro.
- **Estado:** implementada (feat/v2-report-ui-20). Paso 1 con el literal aprobado; no había otra mención en `doc/` ni en tests previos.

### UI-22 · Resumen «Notas por partes» con estado «Próximamente»

- **Objetivo:** mostrar ya, bajo la nota global del veredicto, las notas por dimensión con un estado estático «Próximamente», para avanzar la maquetación sin datos reales.
- **Archivos:** `report/blocks/dimension-summary-*` (modelo puro, componente, scss, spec), `copy/dimension-summary-copy.ts`, composición en `report/blocks/verdict-block.tsx`, specs del veredicto y del informe, la lámina `references/vista-informe-v2-v1.html/.scss` (copy marcado «copy aprobado 2026-12-21») y `doc/public-audit-v2-report-view.md`.
- **Reglas:** decisiones P1-P4 del 2026-12-21 recogidas en la spec §6.2 («Resumen de notas por partes»): seis dimensiones en orden fijo, anillo discontinuo vacío y «Próximamente» neutro, nombre accesible «X: próximamente», título y frase literales, sin tocar cálculo, API ni DTO, sin sumar a «Comprobaciones sin medir» ni a la cobertura, se pinta siempre.
- **Aceptación:** pruebas de orden, etiqueta, nombre accesible, ausencia de números, literales, con y sin nota, fichas intactas y vocabulario; capturas 390 y 1440 en claro y oscuro; Lighthouse de `v2-report` sin bajar respecto a main.
- **Estado:** implementada (feat/v2-report-ui-22). `DimensionSummaryBlock` (modelo estático de seis dimensiones, copy literal, SCSS con tokens) compuesto en el veredicto tras el cuerpo con el anillo global; sin tocar DTO, cálculo ni API. Lámina y `doc/` actualizadas.

### UI-23 · Copy del dictamen #15 en la nota global y en «Notas por partes»

- **Objetivo:** aplicar en la interfaz V2 el dictamen #15 (B.4 y B.5): «Evaluación global» en la nota global y el copy nuevo de «Notas por partes».
- **Archivos:** `ui/score-ring.tsx`, `copy/verdict-copy.ts`, `copy/history-view-copy.ts`, `copy/dimension-summary-copy.ts`, `report/blocks/verdict-block.tsx`, `dimension-summary-*`, sus specs y e2e, `test-support/published-vocabulary.ts`, la lámina `references/vista-informe-v2-v1.html/.scss` (copy del dictamen #15, 2026-12-22) y `doc/`.
- **Reglas:** decidido por el usuario y dictamen #15, sustituye a la decisión previa. Nota global: «Evaluación global: N de 100» (título del veredicto, etiqueta y anuncio del `ScoreRing`, motivo «sin nota», historial) con el pie literal «Resultado basado en las comprobaciones y criterios definidos en la metodología de DesarrolloSeguro.» bajo la nota (solo con nota). Notas por partes: subtítulo «Dimensiones previstas para futuras versiones de la evaluación.»; frase «Todavía no calculamos puntuaciones independientes por dimensión. La nota actual se basa únicamente en las comprobaciones disponibles.»; «Previsto» en Seguridad y Transparencia, «Próximamente» en Privacidad, Cumplimiento legal, Rendimiento y Accesibilidad, mismo estilo neutro; sin ceros, barras ni números; nombre accesible «X: próximamente» o «X: previsto». No se toca la filosofía de ética del resto del copy ni `/app/` V1. Sin conflicto con el dictamen.
- **Aceptación:** pruebas de literalidad; «evaluación ética» en la lista de vocabulario prohibido de la interfaz V2 y comprobada sobre todas las fixtures; e2e en verde; capturas 390 y 1440 en claro y oscuro; Lighthouse de `v2-report` y `v2-history` móvil ≥ 96.
- **Estado:** implementada (feat/v2-report-ui-23).

### T6-1 · Nota V3 en el veredicto del informe

- **Objetivo:** mostrar `scoreV3` bajo «Evaluación global» con los textos del dictamen n.º 16 (D3, D4, D5, D6) y sustituir `capsLegalSentence` y «Rúbrica anterior».
- **Archivos:** `copy/score-v3-copy.ts` (y su spec), `copy/verdict-copy.ts`, `report/blocks/verdict-*` (presentador, cabecera, bloque, scss, specs), fixtures de `report/public-audit-report-test-fixture.ts` y `e2e/`.
- **Reglas:** spec §12. Sin tocar core, API, worker ni `/app/` V1; cobertura y enlace al hallazgo solo cuando existan `resolvedChecks`/`totalChecks`/`appliedCapFindingRef` en el DTO.
- **Aceptación:** spec §12.4.
- **Estado:** implementada (feat/v2-report-t6-1-score-v3): nota V3 con «Provisional», literales D3/D4/D5/D6 versionados, «Metodología anterior» y «Sin nota»; cobertura y enlace al hallazgo en T6-1c.

### T6-1c · Cobertura y enlace al hallazgo del tope

- **Objetivo:** mostrar «N de M comprobaciones resueltas.» (D1) junto a la nota y el control «Consultar el hallazgo que determina este límite.» (D3) en el recuadro de límites.
- **Archivos:** `copy/score-v3-copy.ts` (y spec), `report/blocks/verdict-*`, `report/focus-report-target.ts`, `ui/report-link-button.*`, `ui/fact-card.scss` (contorno de foco del título), `report/blocks/legal-findings-block.tsx`, fixtures y e2e.
- **Reglas:** spec §12, T6-1c. Sin tocar core, API, worker, `progress/` ni `/app/` V1.
- **Aceptación:** spec §12, T6-1c.
- **Estado:** implementada (feat/v2-report-t6-1c-coverage-cap-link): cobertura en cifras y botón con foco programático al título del hallazgo que determina el tope.

### T6-1d · El control del tope también lleva a hechos técnicos

- **Objetivo:** que «Consultar el hallazgo que determina este límite.» se pinte y funcione también cuando el tope viene de un hecho técnico acreditado, abriendo antes el plegable técnico.
- **Archivos:** `report/blocks/verdict-*`, `report/blocks/technical-finding-card-id.ts`, `technical-findings-details.tsx`, `report/focus-report-target.ts` (y specs), fixture `verdict-technical-cap-fixtures.ts` y e2e del veredicto.
- **Reglas:** spec §12, T6-1d. Sin tocar `consent-journey-*`, core, API, worker, `progress/` ni `/app/` V1.
- **Aceptación:** spec §12, T6-1d.
- **Estado:** implementada (feat/v2-report-t6-1d-cap-link-technical): el presentador elige destino legal o técnico (pendiente o inexistente, ninguno) y el módulo de foco abre los `<details>` cerrados antes de enfocar el título.

### T6-1e · Sin «Incumplimiento legal acreditado» junto a la nota

- **Objetivo:** quitar del veredicto el resumen «Incumplimiento legal acreditado» y su frase, junto a la nota global (dictamen 16, D3).
- **Archivos:** `report/blocks/verdict-*` y sus specs, `verdict.scss`, specs del veredicto, spec §12 T6-1e.
- **Reglas:** spec §12, T6-1e. Se mantienen el recuento por nivel y el bloque legal (norma 19). Sin tocar core, API, worker, `progress/` ni `/app/` V1.
- **Aceptación:** spec §12, T6-1e.
- **Estado:** implementada (feat/v2-report-t6-1e-verdict-level-statement): `summary` es `null` con `confirmed_legal_violation`, el recuento y el bloque legal siguen, y la explicación bajo la nota gana margen superior.

### T6-2 · Etapa de consentimiento en «Qué pasó antes y después de elegir»

- **Objetivo:** mostrar `consentStage` como cabecera del bloque del recorrido, con las etiquetas y literales del dictamen n.º 16 (A, B, C).
- **Archivos:** `copy/consent-stage-copy.ts` (y su spec), `report/blocks/consent-journey-*`, `e2e/public-audit-v2-consent-stage.spec.ts`, `e2e/support/report-shots.ts`.
- **Reglas:** spec §12 (T6-2). Sin tocar veredicto, core, API, worker ni `/app/` V1.
- **Aceptación:** spec §12.8.
- **Estado:** implementada (feat/v2-report-t6-2-consent-stage): cabecera «No aplica» (sustituye al recorrido), «Evaluada» y «No concluyente» con los 18 literales versionados y el código del motivo en un plegable técnico.

### F1–F4 · Bloques futuros

Cada uno sigue el criterio de la spec §7 y empieza solo cuando su dato exista en `PublicAuditPublishedReportV2`:

- **F1 · Rendimiento:** `performanceMeasurements`, según la spec del laboratorio.
- **F2 · Accesibilidad:** dictamen #9, peso cero, vocabulario prohibido propio.
- **F3 · Dimensiones:** según la spec de puntuación, bajo «Evaluación global», con «Metodología anterior» para los informes viejos (dictamen 16, D4).
- **F4 · Prácticas de consentimiento y diseño multi-CMP:** dictámenes #3–#8, sin cuantías.

Cada brief se redacta cuando se aborde, copiando el preámbulo común.

## Preguntas abiertas

P1–P10 están resueltas por el desarrollador (spec §0, D-UI-1 a D-UI-10). Queda fuera de este plan la spec de resultados parciales durante el análisis (D-UI-1), que requiere API y worker. Cualquier duda nueva se plantea una por turno (normas 10 y 11).

Nota de proceso: el plan se entrega en commits solo de documentación por petición expresa del orquestador (fase de planificación previa al código, norma 6). Es una excepción a la norma de no crear commits solo de documentación.

## Dictamen #15 · tareas derivadas

Fuentes: dictamen n.º 15 y su anexo. Cada tarea se especifica antes de implementarse (norma 6) y se ejecuta en PR propio.

| Tarea | Contenido | Dependencias | Notas |
|---|---|---|---|
| UI-23 | Copy: «Previsto» para Seguridad y Transparencia (resto «Próximamente», pendiente de decisión), frase nueva de «Notas por partes», subtítulo, «Evaluación global» en `ScoreRing`, veredicto, historial y lámina; pruebas de literalidad y vocabulario; capturas 390 y 1440. | UI-22 | Planificador Opus y ejecución Sonnet, según indicación del coordinador. |
| SEAL-1 | Widget fail closed, ficha «Estado del sello no verificable», panel privado y denominaciones (sección «Dictamen #15» de `footer-verified-badge.md`). | Verificación de token en servidor | Pruebas por estado; sin imagen alternativa. |
| LUNA-P | Piloto de Luna: modalidades A (sintética) y B (regiones anónimas); evaluación de interés legítimo previa al primer tratamiento; tabla de condiciones (sección 16 de la spec de Luna). C no se activa. | LV5d, evaluación del proveedor | Recorrido integrado en modalidades A y B. |
| TXT-NC | Textos «no concluyente» (rechazo sin contexto, sección 18 de la spec de consentimiento) y «origen indeterminado» de acceso restringido (sección 18 de la spec de política de cookies). | NA2c | Penalización 0; completitud incompleta. |
| TTP-1 | `ttp` inerte en el catálogo hasta verificar la fuente oficial (sección 8 de la spec de catálogo). | Verificación documental independiente | Mantener `_ttp` separado. |
| LV5d | Userinfo de URL (analizador estructurado, eliminación o `[USERINFO ENMASCARADO]`, antes de persistir, registrar o enviar a Luna), DNI/NIE (`[DNI ENMASCARADO]`, `[NIE ENMASCARADO]`, letra no excluyente), fuga de correo en URL sin barra final. | LV5b | Sección 8.2 de la spec de Luna; pruebas de extremo a extremo. |

## Dictamen #16 · cambios de copy y tareas derivadas

Fuente: [`legal-dictamen-16-etapa-consentimiento-evaluacion-global.md`](legal-dictamen-16-etapa-consentimiento-evaluacion-global.md). Decidido por el abogado; sustituye a las decisiones previas de la spec de interfaz (sección 12). Ninguna tarea de este apartado está implementada ni empezada. Su orden lo decide el agente según la norma 33 cuando se aborden.

- **UI-10 (veredicto):** tope 39 y 50 con su literal y enlace; cobertura «N de M comprobaciones resueltas.»; «Provisional» con el texto breve; «Sin nota» con texto genérico. Sustituye «Severidad del informe (criterio interno)» en el tope visible y la reutilización de `capsLegalSentence`.
- **UI-14b (cobertura):** cobertura en el veredicto; la lista medido/no medido queda como detalle.
- **TXT-NC (textos «no concluyente»):** literales de la sección C del dictamen n.º 16 (spec de consentimiento, 19.3), que sustituyen los textos de la sección 18.2 de esa spec.
- **UI-16b y F3:** «Metodología anterior» sustituye «rúbrica anterior»; «Sin nota» sustituye «Nota no disponible» y la frase «no se pudo comprobar lo suficiente» cuando no hay causa concreta.
- **Pruebas:** literalidad de cada texto nuevo, mapa de etiquetas de 19.1 de la spec de consentimiento, y vocabulario prohibido sobre todas las fixtures. Capturas 390 y 1440 en claro y oscuro cuando se toque una vista.
