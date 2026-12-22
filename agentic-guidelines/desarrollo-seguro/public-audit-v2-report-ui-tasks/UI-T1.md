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
