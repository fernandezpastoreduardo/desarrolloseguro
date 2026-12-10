# Coordinación de inspección visual de consentimiento v1

## Alcance de T10-H5

Componer el broker de consentimiento T10-H2 y el cliente visual T10-H4 después
de la primera respuesta de auditoría. Ejecutar como máximo una captura y una
inferencia visual por respuesta; no construir un loop de agente ni integrarse
con jobs, persistencia, API o informe.

## Comportamiento

- Entrada: respuesta ya obtenida de Luna, run, catálogo, `AbortSignal`, callback
  de captura ligado por el caller al Chromium aislado del run y cliente que
  interpreta captura.
- Delegar validación de la respuesta al broker, que revalida el contrato y
  vincula `runId`/`before_consent` antes de llamar a captura.
- `no_request`, `unsupported_request`, `cancelled` y `capture_unavailable` se
  devuelven sin llamar a interpretación.
- Captura `incomplete` se devuelve como `capture_incomplete` con su causa; no se
  transmite al modelo. Solo `complete` produce una inferencia adicional.
- Cancelar después de captura descarta bytes y no invoca el cliente visual. Si
  se cancela durante el transporte, no hay reintento y el resultado es
  `cancelled`.
- Interpretación válida devuelve solo el objeto estructurado saneado, nunca la
  imagen. Un fallo del cliente se presenta como código categórico
  `interpretation_unavailable`; no se exponen excepciones ni datos del proveedor.
- No se cambia ni amplía la respuesta de auditoría original, no se incorporan
  interpretaciones como evidencia del informe y no se ejecuta control alguno.
  El consumidor futuro decidirá si usa el resultado para seleccionar un
  control determinista de consentimiento.

## Aceptación TDD

1. Tests cubren cada resultado del broker y verifican ausencia/presencia de la
   llamada visual esperada.
2. Solo captura completa llega a Luna visual. Cancelación en cada frontera
   descarta la imagen. Ninguna salida devuelve PNG, error libre o response body.
3. La composición hace una llamada de captura e interpretación como máximo por
   invocación; no llama a la API de auditoría inicial ni repite tool requests.
4. No añade dependencias. Pruebas Worker, typecheck, lint, suite afectada,
   cobertura y Sonar pasan; documentar después en `doc/`.
