# Projector de mediciones deterministas V2

## Objetivo y límites

El Worker proyecta `PublicAuditCaptureDeterministicFactsV2` y `PublicAuditNavigationEventsV1` ya validados a `PublicAuditDeterministicMeasurementsV1`. El proyector es puro: no captura, consulta red, puntúa, persiste ni llama a Luna. No cambia los contratos Core ni la captura V1.

Entrada: hechos V2, eventos de navegación V1 derivados por una frontera confiable y `startedAt`/`completedAt` del mismo run. Salida: mediciones que el parser Core valida de nuevo usando esos mismos hechos y eventos como contexto.

## Reglas de proyección

- Proyectar DNS, TLS, HTTP y cabeceras solo desde hechos presentes; conservar valores, secuencias, fase, branch, checkpoint, host y tiempo. Para completar DNS se requiere evidencia de cada hostname observado en sus solicitudes del checkpoint; para TLS, de cada hostname HTTPS observado. Un redirect `Location` solo añade su destino esperado cuando el redirect consta como seguido. Hosts de subrecursos forman parte de DNS/TLS, no de HTTP/headers.
- Mapear `after_withdrawal` a fase de medición `withdrawn`. Mantener `accepted` separado.
- Emitir como máximo una observación por control y fase. Solo es `observed` cuando existe evidencia para todos los branch/checkpoints requeridos y la fuente y checkpoint correspondientes constan completos. Si no, usar `unknown`, el motivo declarado por la fuente o `required_evidence_missing`, y el tiempo del checkpoint solo si está disponible. No rellenar hechos ni atribuirles un resultado.
- HTTP solo para documentos principales. La solicitud inicial se marca `initial`; redirecciones HTTP y sus destinos se enlazan mediante sus secuencias y hechos de red. Una navegación documental solo se marca `document_navigation` cuando existe evento de navegación coincidente por branch/fase/checkpoint/secuencia, destino y respuesta. Un hecho que no se pueda correlacionar queda fuera de evidencia proyectada; si eso impide cobertura, la observación es desconocida.
- No inferir un error de producto por fallo interno de captura. Un HTTP 404 observado sigue siendo una respuesta HTTP completada con su código; la rúbrica decidirá después si existe perjuicio acreditado.
- Los UUID de referencias son deterministas, distintos por tipo y fuente, y se derivan de una representación canónica de identidad/secuencia del hecho, no de contenido sensible.
- Rechazar entrada inválida, timestamps fuera del run, referencias duplicadas o salida que el parser Core no acepte. No ocultar fallos mediante valores por defecto.

## Aceptación y pruebas

1. TDD: pruebas cubren DNS/TLS/HTTP/cabeceras, mapeo de withdrawal, secuencias y tiempos, estabilidad/ausencia de colisiones de referencias, y cobertura de hosts destino solicitados frente a subrecursos de terceros.
2. Pruebas de límites cubren sources/checkpoints incompletos, causa explícita y evidencia ausente, sin fabricar observaciones.
3. Pruebas de redirección y navegación documental cubren correlación exacta; eventos ambiguos o sin correspondencia no se convierten en evidencia.
4. La salida completa se valida con `parsePublicAuditDeterministicMeasurementsV1` frente al mismo FactsV2 y NavigationEventsV1.
5. Se ejecutan las pruebas focalizadas del Worker y `git diff --check`; no se añaden dependencias ni se cambia persistencia.

## Fuera de alcance

Captura/correlación CDP y el nuevo `PublicAuditNavigationFactsV2` requieren su propia especificación y aprobación antes de implementarse. La rama de visión de Luna sigue bloqueada hasta validar saneamiento de píxeles, límite global y deadline.
