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

### [UI-0 · Lámina de las vistas V2](public-audit-v2-report-ui-tasks/UI-0.md)

### [UI-T1 · Estabilizar el test de progreso](public-audit-v2-report-ui-tasks/UI-T1.md)

### [UI-4 · Separador de etiquetas en «Estados de consentimiento»](public-audit-v2-report-ui-tasks/UI-4.md)

### [UI-3 · Lighthouse del informe y del progreso con fixtures](public-audit-v2-report-ui-tasks/UI-3.md)

### [UI-1 · Mover el informe V2 a `public-audit-v2/report/`](public-audit-v2-report-ui-tasks/UI-1.md)

### [UI-2 · Textos jurídicos y vocabulario bajo prueba](public-audit-v2-report-ui-tasks/UI-2.md)

### [UI-7 · Registro de bloques](public-audit-v2-report-ui-tasks/UI-7.md)

### [UI-8 · Presentador del progreso](public-audit-v2-report-ui-tasks/UI-8.md)

### [UI-5 · Base SCSS](public-audit-v2-report-ui-tasks/UI-5.md)

### [UI-6a · Primitivas de texto y estado](public-audit-v2-report-ui-tasks/UI-6a.md)

### [UI-6b · Primitivas visuales](public-audit-v2-report-ui-tasks/UI-6b.md)

### [UI-9a · Vista de progreso con URL propia](public-audit-v2-report-ui-tasks/UI-9a.md)

### [UI-9b · Apertura automática del informe](public-audit-v2-report-ui-tasks/UI-9b.md)

### [UI-10 · Cabecera del informe y veredicto](public-audit-v2-report-ui-tasks/UI-10.md)

### [UI-11 · Incumplimientos legales, normativa y pendientes de confirmar](public-audit-v2-report-ui-tasks/UI-11.md)

### [UI-12 · Recorrido del consentimiento](public-audit-v2-report-ui-tasks/UI-12.md)

### [UI-13 · Estado del navegador](public-audit-v2-report-ui-tasks/UI-13.md)

### [UI-14a · Datos y destinatarios, y seguridad de la conexión](public-audit-v2-report-ui-tasks/UI-14a.md)

### [UI-14b · Cobertura, «Cómo se hizo» y fuentes](public-audit-v2-report-ui-tasks/UI-14b.md)

### [UI-15 · Opciones de interés legítimo](public-audit-v2-report-ui-tasks/UI-15.md)

### [UI-16a · Vista «Solicitar análisis»](public-audit-v2-report-ui-tasks/UI-16a.md)

### [UI-16b · Vista «Consultar historial»](public-audit-v2-report-ui-tasks/UI-16b.md)

### [UI-17 · Integración, Lighthouse, limpieza y documentación](public-audit-v2-report-ui-tasks/UI-17.md)

### [UI-18 · Seguir la etapa activa durante el análisis](public-audit-v2-report-ui-tasks/UI-18.md)

### [P-1 · Pantalla de espera: nunca «En cola» con el trabajo en marcha y sin retrocesos de fase](public-audit-v2-report-ui-tasks/P-1.md)

### [P-2 · Pantalla de espera: indicador de actividad animado por icono](public-audit-v2-report-ui-tasks/P-2.md)

### [P-3 · Pantalla de espera: orden canónico de las fases](public-audit-v2-report-ui-tasks/P-3.md)

### [P-3b · Pantalla de espera: estado final antes de abrir el informe](public-audit-v2-report-ui-tasks/P-3b.md)

### [P-4 · Pantalla de espera: brillo de la fase en curso e indicador de transición](public-audit-v2-report-ui-tasks/P-4.md)

### [UI-21 · Reducir lo que se descarga antes del primer pintado en las vistas V2](public-audit-v2-report-ui-tasks/UI-21.md)

### [UI-20 · Copy del paso 1 de «Solicitar análisis»](public-audit-v2-report-ui-tasks/UI-20.md)

### [UI-22 · Resumen «Notas por partes» con estado «Próximamente»](public-audit-v2-report-ui-tasks/UI-22.md)

### [UI-23 · Copy del dictamen #15 en la nota global y en «Notas por partes»](public-audit-v2-report-ui-tasks/UI-23.md)

### [T6-1 · Nota V3 en el veredicto del informe](public-audit-v2-report-ui-tasks/T6-1.md)

### [T6-1c · Cobertura y enlace al hallazgo del tope](public-audit-v2-report-ui-tasks/T6-1c.md)

### [T6-1d · El control del tope también lleva a hechos técnicos](public-audit-v2-report-ui-tasks/T6-1d.md)

### [T6-1e · Sin «Incumplimiento legal acreditado» junto a la nota](public-audit-v2-report-ui-tasks/T6-1e.md)

### [T6-1b · Chip «Metodología anterior» en el historial](public-audit-v2-report-ui-tasks/T6-1b.md)

### [T6-2 · Etapa de consentimiento en «Qué pasó antes y después de elegir»](public-audit-v2-report-ui-tasks/T6-2.md)

### [F1 · Bloque de rendimiento, sin registrar](public-audit-v2-report-ui-tasks/F1.md)

### [F1b · Registro del bloque de rendimiento](public-audit-v2-report-ui-tasks/F1b.md)

### [F2 · Bloque de accesibilidad, registrado](public-audit-v2-report-ui-tasks/F2.md)

### [F1–F4 · Bloques futuros](public-audit-v2-report-ui-tasks/F1-F4.md)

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

## [Dictamen #16 · cambios de copy y tareas derivadas](public-audit-v2-report-ui-tasks/dictamen-16.md)
