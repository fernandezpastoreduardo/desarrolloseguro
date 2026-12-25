# Diagnósticos operativos y límites de cobertura v1

## Alcance de T03-D

Proveer un contrato pequeño y versionado para explicar por qué una etapa o
control no pudo observarse, y qué límite resultó. No añade campos al sobre
T03-A ni persiste datos; T12 integrará estos registros con `stages` y
`coverage`. No admite texto de excepción, URL, respuesta, secreto ni contenido
aportado libremente por el sitio.

## Forma

- Cada diagnóstico contiene `stage`, código allowlisted, efecto (`stage_failed`,
  `stage_skipped`, `coverage_gap` o `essential_observation_failed`) y opcionalmente un `controlId`
  validado para las dos clases de cobertura.
- `stage_skipped` solo admite la etapa `luna_analysis` con el código `assisted_analysis_not_available`, sin
  `controlId`. Marca una omisión por diseño, no un fallo; el código de omisión no vale con ningún otro efecto.
- Cada límite contiene un código allowlisted y alcance (`run`, `phase` o
  `control`), con identificador de fase/control solo cuando corresponda.
- Se permite más de una causa por ejecución para conservar causas simultáneas;
  se rechazan duplicados, exceso de cardinalidad y relaciones inválidas.
- Los códigos explican fallos concretos de etapa, observación de red/navegador,
  consentimiento, saneamiento, fuente o Luna. El catálogo no afirma hallazgos
  ni gravedad legal.
- Un fallo esencial se marca explícitamente; T03-E impedirá que produzca una
  nota numérica publicable. El contrato solo representa el estado.

## Aceptación

1. TDD: fixtures válidos para cada tipo de diagnóstico y límite.
2. Rechazo de códigos/etapas/clases desconocidas, datos extra, causa de
   cobertura sin control, duplicados, lista excesiva y texto libre sensible.
3. Las causas y límites sobreviven parseo como objetos allowlisted; no se
   incorporan valores no admitidos.
4. No se conecta a ejecución, API, Luna, storage ni filas históricas en T03-D.
5. Suite Core, typecheck, lint, build y SonarQube local pasan.

## Resultado de T03-D

Implementación: `apps/desarrollo-seguro/core/src/public-audit-diagnostics-v1.ts`.
El fixture se escribió antes del módulo; no se pudo observar la fase roja
cronológica porque el checkout local carece de Vitest y Docker estuvo bloqueado
hasta autorizar el acceso al laboratorio. La primera ejecución allí detectó que
el fixture omitía `policyVersion`; corregido, el test dirigido pasó 2/2.
Pasaron Core completo (49 archivos/697 pruebas), typecheck, lint y build de todo
el workspace. `pnpm quality:sonar` completó cobertura de todos los paquetes y
SonarQube Community local indicó `QUALITY GATE STATUS: PASSED`.

El contrato no se conecta aún al sobre persistido, la API, Luna ni el worker.
No se instalaron dependencias; los casos no acreditan todavía observabilidad
real de cada causa en ejecución.
