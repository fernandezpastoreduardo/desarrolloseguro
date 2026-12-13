# Runner ejecutable del rechazo LAB V2

## Objetivo y límites

Añadir una función y CLI para ejecutar un único recorrido de rechazo de la
captura pública V2 contra la fixture HTTPS sintética del LAB. La función
construye la imagen efímera fijada a la imagen ya disponible, crea identidad y
presupuesto por análisis, compone runtime/bridge, ejecuta el host-flow real con
Luna y limpia recursos e imagen de ese run. No acepta hostname, URL, proxy,
egress, Docker args ni scripts desde CLI/IA.

La clave OpenAI se obtiene solo del entorno del proceso anfitrión, se valida en
memoria y nunca se copia al entorno Docker, argumentos, logs ni resultado. La
CLI emite exclusivamente un diagnóstico allowlisted y resumen saneado. El
runner no publica evidencia ni persiste datos. Si falta la clave, imagen base o
daemon, falla antes del run con etapa/código estable. Un error de cleanup
mantiene sentinel/imagen cuando no se pueda demostrar ownership/ausencia.

## Contrato

1. `runPublicAuditExecutorV2RejectLab` acepta señal/cancelación y puertos de
   prueba inyectables; genera tres UUID distintos; usa target exclusivamente
   `scan-<runId>.example.net`, perfil `public-audit-v1`, branch `reject`, cuota
   única de 16 MiB y deadline acotado.
2. Construye el cliente Luna V2 `gpt-6-luna` con esfuerzo `high`, reserva del
   mismo ledger y `fetch` predeterminado. No registra prompt, imagen, clave,
   request/response ni error del proveedor.
3. Garantiza en `finally` cierre del mismo runtime y retiro de la imagen solo
   después de confirmar containers/redes ausentes y comprobar la etiqueta/ID
   exactos de imagen de ese run. Fallos de cleanup se reflejan como fallo y no
   quedan ocultos por el resultado de captura.
4. CLI de una sola ejecución: no modifica producción, no hace push, no navega a
   dominio externo y no conserva evidencia bruta. `OPENAI_API_KEY` solo queda
   disponible en el proceso host; el cliente Docker mantiene su allowlist de
   entorno. El exit code es cero solo si Luna/fixture confirman el rechazo,
   la acción queda aplicada, el checkpoint posterior está completo y los
   hechos saneados acreditan la solicitud inicial HTTPS y la navegación
   documental posterior, tras la acción, dentro del mismo hostname sintético
   fijado, con respuesta 200. La fixture usa un formulario GET y no un redirect
   HTTP; el contrato saneado elimina rutas, por lo que la verificación
   demuestra el origen/destino de navegación y su estado, no la ruta exacta.
   Usa atribución, secuencias, estado HTTP y hosts estructurados; no acepta un
   host arbitrario ni expone URL/host en el resumen. Una ejecución terminal sin rechazo
   confirmado, sin esos hechos o con cobertura posterior incompleta da
   `capture_observation_incomplete` y exit code distinto de cero.
5. Pruebas de contrato e integración con builder, runtime, cliente Luna y
   cleanup inyectados verifican orden, identidad/presupuestos compartidos,
   manejo de falla, redacción y no filtración de la clave. Comprobar que el
   comando invoca la función y solo imprime el resultado safe.

## Validación

Ejecutar pruebas focales, build, lint, typecheck, suite LAB y `git diff --check`.
El smoke con daemon/Chromium real se considera pendiente hasta que Docker sea
accesible; esta especificación no autoriza ampliar el alcance a dominios reales.
