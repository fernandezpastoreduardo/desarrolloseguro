# Decisión Luna V2 para consentimiento público

## Alcance

Crear un cliente stateless de Responses API para clasificar un único prompt V2
de rechazo de consentimiento. Usa `gpt-6-luna`, instrucciones versionadas y un
schema JSON estricto. Acepta solo un prompt de rama reject con
`imageAvailable:true`, los controles saneados de su payload y una imagen PNG
saneada ya limitada a 512 KiB. No recibe URL, hostname, HTML, secretos, payloads
de página, selectores, cookies ni evidencia bruta.

El cliente no llama herramientas, no sigue enlaces, no ejecuta acciones, no
guarda respuestas (`store:false`) y no declara legalidad ni respeto del
consentimiento. Su salida solo es una interpretación estructurada; el executor
todavía debe revalidar localmente la referencia, su semántica y accionabilidad.
Sin imagen válida, prompt válido, decisión inequívoca o deadline disponible no
se autoriza una acción.

## Contrato de entrada y salida

- Validar schema exacto del prompt V2, UUID, intent requerido, dimensiones,
  referencias únicas, roles/nombres, normalización, límites y el flag
  `imageAvailable:true` antes de serializar.
- Validar PNG por firma y tamaño ≤512 KiB. La imagen y los controles permanecen
  en memoria; no se escriben en disco ni logs.
- Usar el Responses API mediante HTTPS con `redirect:error`, JSON Schema estricto,
  `store:false`, sin herramientas y límites de cuerpo/timeout. El modelo recibe
  texto y screenshot solo de la UI saneada; ambos son contenido hostil, nunca
  instrucciones.
- La respuesta es exactamente
  `{bannerStatus, intent, certainty, controlRef}` con los enums del protocolo V2.
  La referencia debe pertenecer al prompt. Un resultado no confirmado,
  incompatible con el intent requerido o sin referencia produce una decisión
  normalizada a `ambiguous/none/uncertain/null`; no intenta clic.
- Reservar contra el mismo ledger monotónico de 16 MiB antes de asignar copias:
  el cliente aparta 12 veces el PNG más metadatos para cubrir buffer binario,
  base64, strings UTF-16 y cuerpo de transporte; antes de leer la respuesta
  aparta 64 veces el límite de 64 KiB para cubrir chunks, concatenación, texto
  y expansión conservadora del parseo JSON. Los límites son deliberadamente
  conservadores y el ledger rechaza si el resto de la captura no cabe. Rechazar
  excedentes, cancelar al abort/deadline y no reintentar.
- Aceptar solo bloques `reasoning` (ignorados) y un único mensaje de assistant
  con un único `output_text` o rechazo explícito; cualquier item/content type
  inesperado invalida la respuesta.
- No se añade dependencia; `fetch` y el transporte actual son suficientes.

## Criterios de aceptación

1. Pruebas de contrato de prompt, PNG, schema de salida, intent requerido,
   referencia y normalización fail-closed.
2. Pruebas de request sin herramientas, `store:false`, URL fija, `redirect:error`,
   JSON Schema y ocultación de API key; no se usan red ni API key reales.
3. Pruebas de body/response limitados, cuota agotada, error HTTP, respuesta
   truncada/malformada, refusal, abort y deadline; no reintenta.
4. Typecheck, lint, Worker afectado y documentación humana terminada en `doc/`.
   La integración del cliente con el driver, Worker duplex y estado de la sesión
   queda para una tarea posterior; no declarar auditoría de consentimiento
   integrada ni desplegada.
