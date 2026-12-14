# Broker efímero de inspección de consentimiento por Luna v1

## Alcance de T10-H2

Autorizar una única petición validada `inspect_consent_ui` para que un caller
que ya posee el contexto Chromium del run produzca la captura acotada de
T08-G.2. El broker devuelve la proyección en memoria al caller y no realiza la
segunda inferencia ni integra jobs, API o composición del worker.

## Contrato

- Entradas: respuesta completa de Luna, run original, registro de fuentes,
  señal `AbortSignal` y callback privilegiado de captura que recibe únicamente
  el `runId` ya validado, la fase constante `before_consent` y la señal.
- El broker valida la señal y vuelve a parsear la respuesta con
  `parsePublicAuditLunaResponseV1` contra el run y registro antes de llamar al
  callback. Un objeto tipado no sustituye la validación en runtime.
- `toolRequest: null` devuelve `no_request`. Cualquier petición distinta de
  `inspect_consent_ui` devuelve `unsupported_request` sin invocar el callback;
  las solicitudes de fuentes siguen perteneciendo al broker específico de
  fuentes.
- La captura se puede solicitar una sola vez por ejecución del broker. Nunca
  recibe URL, host, selector, texto, script, acción, fase elegible, run ID
  proporcionado por Luna ni argumentos adicionales.
- Si la señal ya está cancelada, el callback no se llama. Si se cancela durante
  la captura, su resultado se descarta y se devuelve `cancelled`. Un fallo del
  callback devuelve un código categórico y nunca incluye excepción libre.
- Captura `failed` se mapea a `capture_unavailable`; captura `complete` o
  `incomplete` se devuelve en memoria, incluidos sus límites explícitos y PNG
  opcional. El broker no serializa, registra, persiste ni transmite el PNG.
- El caller conserva la responsabilidad de que el callback esté ligado a la
  página aislada del mismo `runId` y de no usar páginas privadas. Este módulo no
  comprueba aislamiento de Chromium ni egress.
- No se altera ni se reutiliza el broker de fuentes, el parser, instrucciones de
  producción, transporte de OpenAI, ciclo de inferencia, persistencia, API o
  auditoría privada.

## Aceptación TDD

1. `null`, petición de captura, solicitud no compatible y cancelación tienen
   resultados explícitos y verifican llamadas del callback.
2. Solo se llama al callback después de validar la respuesta exacta; se le
   pasan el `runId` del run y `before_consent`, nunca valores controlables por
   Luna.
3. Cancelación durante captura descarta imagen y nodos. Fallos no exponen texto
   de excepción; estados incompletos conservan su causa y no se marcan completos.
4. No añade dependencias, modelo, transporte, logging ni persistencia. Pruebas
   Worker/Core afectadas, typecheck, lint y Sonar pasan.
5. Documentar el contrato disponible y sus límites en `doc/`; no retirar nada
   de `wanna-bes.md`.
