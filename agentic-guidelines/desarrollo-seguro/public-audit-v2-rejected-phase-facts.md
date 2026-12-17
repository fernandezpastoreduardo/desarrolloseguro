# Hechos de navegador en la fase `rejected` (V2, paso 2b-i)

Paso 2b-i de la observación V2 tras rechazar el consentimiento (ver [`public-audit-v2-consent-reject-observation.md`](public-audit-v2-consent-reject-observation.md)).
Alcance: **solo el paquete core** (`apps/desarrollo-seguro/core/src`). No cambia el worker, el coordinador, el informe publicado ni las reglas causales.

## Regla

Los hechos de navegador (cookies, almacenamiento web y peticiones a terceros) se admiten en dos fases, cada una con su checkpoint propio:

| Fase | Checkpoint | Hechos de navegador |
| --- | --- | --- |
| `before_consent` | `initial` | Permitidos (sin cambios). |
| `rejected` | `after_action` | Permitidos (nuevo). |
| `accepted`, `after_withdrawal` | — | Prohibidos: las listas deben llegar vacías. |

- Las reglas de `before_consent` no se debilitan: `browserLoadComplete`, `networkComplete`, unicidad, topes (400 por lista y rama) y el formato de cada hecho son idénticos.
- `browserLoadComplete` se evalúa por fase: un `pending` de tercero solo es válido si la carga de esa fase es incompleta.
- Una fila de medición de navegador (`cookie`, `web_storage`, `third_party_request`) solo es válida si su par fase/checkpoint es uno de los dos de la tabla y coincide exactamente con un hecho de la misma fase.
- La evidencia publicada de navegador acepta filas `before_consent`/`initial` y `rejected`/`after_action`. Cualquier otro par se rechaza.

## Fuera de alcance

- Ninguna regla causal nueva. Las reglas existentes (p. ej. `tracker_storage_before_choice_v1`) siguen exigiendo `before_consent`/`initial`.
- Ningún hallazgo nuevo sobre `rejected` (pasos 3 a 5).
- No se produce evidencia `rejected` en el pipeline: el procesador aún no la anota (paso 2b-ii o posterior).
- El worker (p. ej. `public-audit-published-evidence-projector-v2.ts`) mantiene su restricción a `before_consent` hasta su paso propio.

## Criterios de aceptación

1. `parsePublicAuditBrowserBeforeChoiceFactsV2` acepta listas no vacías en `rejected` con checkpoint `after_action` y rechaza las mismas listas en `accepted`, `after_withdrawal` y `rejected` sin `after_action` o sin hora conocida.
2. Un hecho de `rejected` con `observedAt` distinto del checkpoint `after_action` se rechaza.
3. En `rejected`, `pending` con carga completa se rechaza; con carga incompleta se acepta.
4. Las filas de medición con `rejected`/`after_action` se emparejan contra los hechos de `rejected`; las de `before_consent`/`initial` no cambian; un par incoherente (p. ej. `rejected`/`initial`) se rechaza aunque exista un hecho equivalente.
5. La evidencia publicada acepta filas de navegador en `rejected`/`after_action` y rechaza `accepted`/`after_reload`.
6. Las salidas existentes (fixtures de `before_consent`, informes publicados actuales) no cambian: tests existentes del core en verde sin modificar sus expectativas salvo las que documentan explícitamente la restricción anterior.
7. Worker: `tsc --noEmit` y `vitest run src` sin rupturas por tipos del core.

## Decisión: orden del tiempo por rama (2026-12-17)

`validateTimeline` exigía un orden no decreciente de los checkpoints **entre ramas**. Eso choca con el diseño: la rama
`accept_withdraw` reutiliza la única observación inicial (`before_consent`/`initial`, instante T0) tomada **antes** del clic,
y la rama `reject` tiene su `after_action` en T1 > T0. El orden entre ramas no es una invariante.

- Decidido por el coordinador: el orden no decreciente se exige **dentro de cada rama**. Core lo aplica en
  `public-audit-capture-deterministic-facts-v2.ts` (`validateTimeline`).
- Tests en core: un orden decreciente dentro de una rama sigue siendo inválido; una rama `reject` con `after_action` posterior
  al `initial` reutilizado por `accept_withdraw` valida.

## Paso 2b-ii: publicación de la fase `rejected` (worker)

Cuando la lectura posterior al clic llega como `afterReject.status === "applied"`, el informe publica sus hechos en la fase `rejected`.
Sin esa lectura (flag apagado o cualquier otro estado), el informe es idéntico al de antes.

- **Anotador**: `annotateAfterRejectWithRecognition` aplica las mismas reglas que la observación previa (`firstParty`, `recognition`).
  Las listas son el delta posterior al clic.
- **Procesador**: pasa `browserAfterReject` (con el instante `observedAt` de la lectura) solo si el estado es `applied`.
- **Ventana del run**: la lectura posterior al clic ocurre después de la medición de red, pero el procesador mide la ventana
  `[startedAt, completedAt]` sobre la red. Core rechaza evidencia fuera de esa ventana. Decisión: el `completedAt` del run pasa a ser
  `max(completedAt de red, instante de la lectura tras el clic)`. Ningún otro instante cambia; `startedAt` no cambia.
- **Bundle**: la fase `rejected` tiene el checkpoint `after_action` completo, sus listas anotadas y `browserLoadComplete` según
  `pageLoad`. Red, DNS, TLS y cabeceras quedan incompletas con la causa `capture_observation_incomplete` (no se miden tras el clic).
  `captureComplete` sigue en falso.
- **Proyectores**: la evidencia y las medidas de navegador se aceptan en `before_consent`/`initial` y `rejected`/`after_action`.
- **Agregado**: `consentStates.rejected` es `observed` solo si hay lectura tras el clic. El estado, la etapa de consentimiento y la
  cobertura no cambian: faltan aceptar y retirar.
- **Presentación**: la vista de navegador se filtra por fase. La sección de «Antes de elegir» no muestra filas `rejected`, y
  una sección «Tras rechazar» se dibuja solo si hay filas de esa fase.

### Criterios de aceptación del paso 2b-ii

1. Con `afterReject` aplicado, la fase `rejected` aparece en la evidencia publicada y en `consentStates.rejected` (recorrido en
   `public-audit-after-reject-journey-v2.spec.ts`); el informe valida con `parsePublicAuditPublishedReportV2`.
2. Sin `afterReject`, el agregado es byte a byte el fixture compartido (mismo recorrido).
3. Estados distintos de `applied` no publican nada en `rejected`.
4. La vista separa las dos fases y no mezcla filas (tests de presentación).

### Pendiente

- Validación con Chromium real del clic y del flag activo en el entorno de laboratorio (aún no ejecutada).
- Hallazgos legales sobre `rejected` (pasos 3 a 5): no incluidos.
