# Sesión capture-only del processor público v1

## Alcance

Implementar el puerto `capture.open` de `createPublicAuditProcessorV1` sobre el
cliente capture-only y el análisis bridge existente. La sesión debe separar el
ready de transporte del resultado final, ejecutar rechazo y aceptación/retirada
en serie y esperar la respuesta saneada del coordinator tras el cleanup.
Utiliza los contratos de
[`public-audit-capture-only-runtime-composition-v1.md`](public-audit-capture-only-runtime-composition-v1.md)
y [`public-audit-capture-target-url-correlation-v1.md`](public-audit-capture-target-url-correlation-v1.md).

Este incremento no reclama trabajos, crea Pools, compone Luna, añade rutas de
API, persiste resultados ni activa servicios. No cambia la auditoría privada,
ni las reglas de consentimiento o el límite de red. La URL conserva las
restricciones actuales del parser capture-only.

## Contrato de lifecycle

- `open()` crea el request capture-only con la tupla recibida del processor y
  el `targetUrl`/hostname del trabajo; inicia el cliente asíncrono y devuelve
  una sesión sin esperar a la captura completa.
- `waitUntilReady(signal)` resuelve una sola vez cuando el cliente valida el
  mensaje `ready` completo. Proyecta los campos que el processor exige y
  rechaza IDs/hostname cruzados. Antes de ready, un fallo/cancelación rechaza
  esta espera.
- Tras ready, el cliente ejecuta el análisis bridge existente: primero
  `reject`, después `accept_withdraw`, con los mismos
  `analysisId`, `runId`, `requestId`, hostname y URL. La decisión visual de
  consentimiento se inyecta por un puerto; este módulo no implementa ni
  sustituye Luna.
- `finish(signal)` espera el resultado terminal validado por el cliente, solo
  después del cleanup del coordinator, y devuelve al processor los hechos
  deterministas saneados que este espera. No devuelve bytes de screenshot,
  páginas, cookies, contenido de formulario ni URL.
- `close()` es idempotente. Si la operación sigue activa, cancela bridge y
  cliente y espera el settled dentro de la gracia existente de 5 s; si se
  agota, falla cerrado y no ofrece resultado. Si ya terminó correctamente,
  no cancela ni invalida el resultado entregado.
- Cada Promise de lifecycle rechaza errores de etapa/código acotados, sin URL,
  secretos, errores del proveedor o texto arbitrario.

## Presupuestos y progreso

- La fecha límite de capture-only no supera los 435 s del runtime ni la señal
  cancelable del processor; la captura no puede continuar tras cancelación,
  timeout o pérdida de lease.
- Ambas ramas comparten la misma instancia de presupuesto bridge de 16 MiB.
  El transporte terminal conserva sus límites de 4 KiB/4 KiB/2 MiB.
- El puerto emite progreso de `consent` allowlisted para inicio y resultado
  complete/partial/unavailable de las dos ramas, sin publicar IDs sensibles,
  URL, screenshot o contenido de página.
- Un `run()` con rama ausente/incompleta entrega la cobertura/código real del
  resultado agregado; no se interpreta como consentimiento inexistente ni como
  cero tracking.

## Aceptación TDD

1. Unitarias cubren ready y resultado correctos, secuencia de ramas y tupla
   exacta, ready/resultado inválidos o cruzados, doble wait/finish, error antes
   o después de ready, timeout, cancelación, pérdida de lease, cleanup
   colgado, cierre repetido y rechazo de resultados tardíos.
2. Prueba de integración con sockets Unix reales recorre `open` → `ready` →
   ambas ramas bridge → cleanup → `finish`, y demuestra que ningún resultado
   llega antes de cleanup ni se acepta tras fallo de limpieza.
3. La cuota 16 MiB se comparte de verdad por ambas ramas; al excederla el
   capturador se cierra con cobertura incompleta y causa específica.
4. No se llama al runner legacy, stores privados, auditor Grumphya, evaluación
   de certificación o socket genérico. Las suites actuales privadas/genéricas
   permanecen verdes sin cambios funcionales.
5. Typecheck, lint, build y suites locales unitarias/contract/integración
   relevantes pasan. Documentación humana final en `doc/` tras verificar el
   comportamiento.
