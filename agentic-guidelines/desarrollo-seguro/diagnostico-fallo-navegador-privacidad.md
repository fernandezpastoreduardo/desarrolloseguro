# Diagnóstico del fallo de observación de privacidad con navegador

Estado: especificación de la tarea T6 (rama `noche/T6`). Implementa la norma 6 de `AGENTS.md`.

## Problema

En `apps/desarrollo-seguro/worker/src/docker-runtime-coordinator-runner.ts`, la etapa `privacy_browser_observation`
registra como `executor_application_failed` cualquier error de `observePrivacy` que no sea un código ya catalogado.
Eso oculta la causa real (navegador, red/proxy de egreso, configuración de imágenes o salida del navegador) y
dificulta el diagnóstico de la ejecución.

## Alcance

- Clasificar los errores de la operación de observación de privacidad del procesador con navegador en códigos
  **catalogados y seguros**, según la fase donde ocurren.
- Emitir el diagnóstico de la etapa `privacy_browser_observation` con ese código.
- No exponer mensajes, URLs, cabeceras, cookies ni trazas internas: solo códigos de la lista cerrada.

Fuera de alcance: cambiar el comportamiento de la observación en éxito, cambiar las reglas de evaluación de
privacidad, cambiar los límites de presupuesto o de tiempo, y cualquier otra etapa del ejecutor.

## Fases de la observación

| Fase | Qué abarca |
| --- | --- |
| `network_setup` | Creación de la red interna, arranque del proxy de egreso, conexión de alias y espera de `privacy_proxy_ready`. |
| `browser_run` | Ejecución del contenedor del navegador. |
| `browser_output` | Lectura y validación de la salida JSON del navegador y escritura de diagnósticos seguros. |
| `proxy_stats` | Parada del proxy y lectura de sus estadísticas. |

## Códigos y comportamiento

1. Un error cuyo mensaje ya es un código catalogado de diagnóstico (p. ej. `docker_runtime_unavailable`,
   `docker_command_timeout`, `executor_response_too_large`, `executor_response_invalid`) conserva ese código.
2. `request_aborted` no es un fallo de observación: se propaga como cancelación de la petición. La ejecución
   no continúa con una observación parcial ignorada.
3. `privacy_runtime_images_missing` (imágenes de navegador o proxy sin configurar) → `privacy_runtime_config_missing`.
4. `privacy_proxy_ready_timeout` → `privacy_proxy_unavailable`.
5. Cualquier otro error no catalogado se clasifica por fase:
   - `network_setup` y `proxy_stats` → `privacy_proxy_unavailable` (red/proxy de egreso).
   - `browser_run` → `privacy_browser_run_failed` (navegador).
   - `browser_output` → `executor_response_invalid` (salida no válida).
6. `executor_application_failed` queda solo como respaldo defensivo si la fase no es reconocible; no debe
   aparecer en la observación de privacidad con una fase conocida.

La observación sigue siendo no fatal para la ejecución (comportamiento actual): el diagnóstico se emite por
stderr con la etapa `privacy_browser_observation` y el informe base se conserva.

## Contrato

- Nuevos códigos en `SCAN_FAILURE_DIAGNOSTIC_CODES` (`core`): `privacy_browser_run_failed`,
  `privacy_proxy_unavailable`, `privacy_runtime_config_missing`.
- Migración `096_privacy_observation_failure_diagnostics.sql`: amplía la lista de códigos admitidos por
  `public.ds_fail_scan` parcheando su definición vigente (la de la 093, que ya admite `checkFailure`), sin copiar la
  función entera, para no perder parches anteriores.
- Sin cambios en etapas, en el formato de `RuntimeDiagnosticEvent` ni en la API pública.

## Criterios de aceptación

- Pruebas de módulo del clasificador: cada rama de la tabla anterior, incluidos los casos de cercanía de nombre
  (un mensaje casi igual a un código no se acepta).
- Pruebas de recorrido en el runner: para cada código de observación, `runner.execute` termina con éxito,
  emite exactamente el diagnóstico esperado y no contiene URL, cookie ni texto del error original.
- `request_aborted` interrumpe la ejecución con `request_aborted`.
- La lista de códigos de `core` y la migración coinciden (prueba de persistencia existente que recorre todos los códigos).
- Sin dependencias nuevas, sin cambios en `doc/` de producto salvo la referencia operativa de códigos si existe.
