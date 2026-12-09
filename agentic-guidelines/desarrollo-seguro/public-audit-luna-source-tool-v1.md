# Broker de recuperación de fuentes para Luna v1

## Alcance de T10-F

Ejecutar una única respuesta válida `retrieve_registered_source` mediante el
lector de fuentes públicas registradas. El broker es un límite de autorización
entre una solicitud de modelo y el lector; no acepta destinos de red, no vuelve
a invocar Luna y no ejecuta todavía solicitudes `recheck_control`.

## Contrato

- La entrada contiene la respuesta completa de Luna, el run original, el
  registro de fuentes y una señal de cancelación.
- El broker vuelve a validar la respuesta con
  `parsePublicAuditLunaResponseV1` contra el run y registro antes de decidir una
  acción. No confía en un objeto simplemente tipado por TypeScript.
- `toolRequest: null` devuelve `no_request` sin invocar el lector.
- `retrieve_registered_source` invoca una sola vez el lector existente,
  derivando `runSources` del run original y pasando solo `sourceRef`, `version`,
  esas referencias y la señal. El broker nunca acepta o construye una URL,
  hostname, path, query o headers.
- Una referencia desconocida, huérfana, de otra versión o argumentos
  adicionales se rechazan antes de cualquier red. La comprobación de referencia
  se repite aunque el parser ya la haya hecho.
- Una solicitud `recheck_control` produce `unsupported_request` sin ejecutar
  red en este incremento; la etapa determinista de rechecks tendrá su contrato
  propio y no usa navegador/proveedor por instrucción de Luna.
- La respuesta es un resultado discriminado `no_request`, `source_retrieved`,
  `source_unavailable` o `unsupported_request`. No guarda ni registra texto.
- La cancelación antes de comenzar no invoca el lector; cancelación durante la
  lectura se transmite al lector y conserva el código de cancelación.
- No se crea un bucle, segundo request de modelo, presupuesto agregado,
  persistencia, logger ni consumidor de producción.

## Aceptación TDD

1. `null`, `retrieve_registered_source`, `recheck_control` y cancelación tienen
   resultados explícitos y verifican el número de llamadas al lector.
2. Referencias y versiones se ligan al run y catálogo exactos; el lector recibe
   únicamente los campos permitidos y nunca un destino proporcionado por Luna.
3. Respuestas modificadas, campos extra, fuente no registrada o datos de otro
   run fallan antes de cualquier llamada al lector.
4. Fallos de recuperación no exponen cuerpo, error de red, URL ni texto de la
   fuente. El extracto recuperado solo se entrega al llamador en memoria.
5. Suite Worker/Core afectada, typecheck, lint y build pasan; documentar el
   resultado en `doc/` tras verificarlo. No se toca la auditoría privada.

## Fuera de alcance

Rechecks deterministas, reintentos, ciclos de Luna, límite global de tokens,
presupuesto de egress, selección automática de fuentes, composición del worker,
jobs, persistencia, API o informes.
