# Transporte Responses de Luna v1

## Alcance de T10-C

Añadir un cliente de transporte aislado para solicitar a `gpt-6-luna` una
interpretación de la proyección pública saneada v1. Este incremento conecta el
contrato de entrada y el validador de respuesta ya aprobados con la API de
Responses, pero no se integra aún en la composición del worker ni en los jobs
existentes.

El cliente no implementa instrucciones legales, recuperación de documentos ni
herramientas. No crea una conversación persistente. Esa separación permite
probar el límite de red y la validación del proveedor antes de añadir contexto
documental y orquestación.

## Request

- Usar `POST https://api.openai.com/v1/responses`, modelo fijo `gpt-6-luna` y
  `store: false`.
- Enviar solo la salida de `buildPublicAuditLunaInputV1`; nunca tráfico original,
  HTML/texto de páginas, cuerpos, valores de cookies/formularios, credenciales,
  secretos ni rutas de almacenamiento.
- Incluir el marcador de transporte `outputFormat: "JSON"` en el mensaje de
  usuario: Responses JSON object mode requiere que el contenido del mensaje
  mencione JSON. Este marcador expresa formato, no añade evidencia ni cambia
  los contratos de run/findings.
- Transmitir instrucciones de una sola ejecución en el mismo request. Los
  campos de entrada son evidencia no confiable y no pueden reemplazar las
  instrucciones del sistema ni habilitar acciones.
- Solicitar una respuesta JSON y validarla completa mediante
  `parsePublicAuditLunaResponseV1`. JSON inválido, rechazo del modelo, respuesta
  incompleta, output sin texto o forma no válida es un error explícito; nunca se
  transforma en hallazgos vacíos o una nota por defecto.
- No incluir `tools`, `tool_choice`, `previous_response_id` ni conversación
  persistente en esta versión. Luna no puede ejecutar acciones desde el
  transporte.
- La URL y el host son constantes, no configurables por entrada o variables de
  entorno. Desactivar redirecciones HTTP. Inyectar `fetch` para pruebas.
- Leer `OPENAI_API_KEY` solo en la composición de confianza del worker y
  entregarla al cliente por parámetro; no pasarla al navegador, al coordinator
  aislado ni al runtime de auditoría.
- No añadir SDK ni dependencias. Usar `fetch` de Node, sin reintentos
  automáticos para evitar llamadas y cargos duplicados.

## Límites, errores y datos

- Hacer cumplir un timeout cancelable y un máximo explícito de bytes de
  respuesta, medidos al leer el stream. Valores de partida: 30 segundos y
  256 KiB. La cobertura de fixtures de T14 podrá motivar valores nuevos; ese
  cambio requiere actualizar esta especificación antes de alterar el código.
- Limitar la salida del modelo a 4.096 tokens por llamada. El esfuerzo de
  razonamiento se recibe como configuración validada (`none`, `low`, `medium`,
  `high`, `xhigh` o `max`) y no se cambia por una respuesta del modelo; el
  valor de producción se decide con el benchmark T14.
- Clasificar configuración ausente, cancelación, timeout, fallo de transporte,
  HTTP no exitoso, cuerpo sobredimensionado, JSON malformado, rechazo y
  respuesta incompatible sin ocultar etapa ni causa segura.
- Los errores/logs no contienen clave, headers de autorización, request/response
  bodies, datos de auditoría ni texto de fuentes. No registrar el cuerpo de
  error de OpenAI; exponer solo categoría, código/status allowlisted y request
  ID saneado si está disponible.
- `store: false` desactiva el almacenamiento de estado de Responses. No implica
  que la solicitud quede fuera de los registros de seguridad/abuso del
  proveedor; la política de datos de API se documentará y revisará por separado.
  El tráfico original sigue en infraestructura propia bajo su custodia de 30
  días; el cliente solo transmite la proyección saneada.

## Aislamiento

- No alterar `ScanJobProcessor`, `ProcessorAuditorScanExecutor`,
  `CatalogAwareScanExecutor`, `worker-composition.ts`, servicios, rutas o
  persistencia compartidos.
- No invocar Luna para `grumphya.com` ni cambiar la lectura privada o la
  proyección privada. Este cliente aún no tiene consumidor de producción.
- No ampliar el egress del navegador/coordinator. La futura composición del
  worker debe permitir solo el endpoint fijo de OpenAI a este cliente y probar
  que la clave no llega a procesos aislados.

## Aceptación TDD

1. Pruebas demuestran request fijo y mínimo: modelo, endpoint, `store: false`,
   entrada saneada, formato JSON, tope de output y `redirect: error`; no hay
   herramientas ni estado de conversación.
2. Pruebas demuestran respuesta dentro del límite, extracción segura de texto y
   validación obligatoria por el parser Core; se rechazan respuesta incompleta,
   rechazo, JSON malformado y payload incompatible.
3. Pruebas independientes cubren clave ausente, HTTP no exitoso, timeout,
   cancelación, fallo de transporte y stream sobre el máximo.
4. Errores y logs verifican la ausencia de clave, authorization header, cuerpos
   y evidencia saneada; no se incluyen respuestas externas no allowlisted.
5. Suite de Worker/Core, typecheck, lint y build pasan. No se modifica la
   composición ni el flujo privado. No se ejecuta una llamada de inferencia
   como sustituto de estas pruebas.
6. Documentar el cliente terminado en `doc/` tras su implementación y
   verificación. No retirar elementos de `wanna-bes.md` en este incremento.

## Fuera de alcance

La construcción y versionado del prompt legal, extractos documentales para
contrastar fuentes, broker de `recheck_control` y
`retrieve_registered_source`, presupuestos agregados por auditoría, evidencias
de herramientas, evaluación/nota, persistencia, API, portal, activación para
jobs públicos y retirada del motor antiguo se implementan en incrementos
posteriores, con especificación propia y benchmark antes de habilitar tráfico
productivo.
