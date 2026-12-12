# State machine del host executor Chromium V2

## Alcance y fuentes de contrato

Este documento define cómo el Worker host coordina el proceso Chromium V2 y
valida sus transiciones. No redefine el wire format: los prefijos, schemas,
payloads, direcciones y límites por frame son los de
[`public-audit-capture-frame-codec-v2.md`](public-audit-capture-frame-codec-v2.md).
Las acciones de captura, cuotas globales, consentimiento y cleanup siguen
[`public-audit-capture-executor-protocol-v2.md`](public-audit-capture-executor-protocol-v2.md).
El alcance de evidencia efímera y sus readers sigue
[`public-audit-observation-expansion-v2.md`](public-audit-observation-expansion-v2.md).
Si una implementación encuentra discrepancias, no inventa un tercer schema:
falla cerrada y se corrige primero el contrato propietario.

Existe un proceso executor por rama, secuencialmente. El Worker es autoridad
para identidad, atribución, ledger de bytes, calendario de checkpoints,
autorización de Luna, deadline y aceptación de resultados. El executor nunca
recibe la API key ni puede cambiar host, URL, proxy, red, acción o destino.
Ambas ramas usan el mismo ledger C3 y el mismo presupuesto de filas por
análisis; iniciar el segundo proceso no reinicia contadores.

## Direcciones de mensajes

El Worker y el executor mantienen cada uno su propio contador `sequence`, que
empieza en 1 y aumenta estrictamente en todos los kinds enviados por ese emisor.
Los mensajes de respuesta no reutilizan la secuencia del otro emisor. El
`requestSequence` de `budget_grant` es la secuencia exacta del único
`budget_reserve` pendiente. El Worker valida un frame antes de pedir al decoder
que entregue bytes restantes o leer el siguiente frame.

| Kind | Dirección | Estado/transición admitida |
| --- | --- | --- |
| `start` | Worker → executor | Único primer mensaje; fija identidad y rama. |
| `ready` | executor → Worker | Solo después de validar `start` y completar la apertura del runtime. |
| `capture_checkpoint` | Worker → executor | Solo para el siguiente índice y atribución canónicos de la rama. |
| `budget_reserve` | executor → Worker | Durante el checkpoint activo, antes de retener/copiar una representación que consume ledger. |
| `budget_grant` | Worker → executor | Respuesta única al `budget_reserve` pendiente, grant o rechazo. |
| `consent_prompt` | executor → Worker | Durante el checkpoint y acción autorizados; datos JSON saneados. |
| `consent_image` | executor → Worker | Opcional para el mismo `promptId` y atribución; imagen PNG ya saneada. |
| `consent_decision` | Worker → executor | Respuesta única al prompt pendiente; solo intents del schema y checkpoint. |
| `consent_action_result` | executor → Worker | Resultado único del intento para el prompt decidido, correlacionado por `promptId`, intent y atribución; sin payload. |
| `checkpoint_fact` | executor → Worker | Hecho saneado del checkpoint activo, después del grant de los bytes que se transportan. |
| `checkpoint_complete` | executor → Worker | Único terminal del checkpoint, después de hechos/reservas/decisiones pendientes. |
| `close` | Worker → executor | Cierre normal solo tras todos los checkpoints requeridos y sin transacciones pendientes. |
| `closed` | executor → Worker | Acknowledgement únicamente tras cleanup local completo. |
| `abort` | Worker → executor | Cancelación terminal desde cualquier estado no terminal. |
| `error` | executor → Worker | Fallo fatal terminal con causa pública allowlisted; no contiene diagnóstico raw. |

El executor no inicia `abort`: los fallos fatales del proceso se expresan con
`error`; los problemas observables de una fuente se expresan en
`checkpoint_complete` como incomplete, no como error de protocolo. No hay
reintentos de mensajes ni retransmisión por secuencia. Un mensaje tardío de una
transacción ya cerrada es terminalmente inválido.

## Identidad, atribución y calendario

El Worker crea `analysisId`, `runId` y `requestId` como UUID distintos y los
fija antes de `start`. Esos tres valores son idénticos en todo frame de ambos
procesos. `start.metadata.branch` identifica el proceso; no cambia durante su
vida. Todos los mensajes no globales usan la atribución activa exacta, incluida
la atribución repetida en grants, imágenes, decisiones y hechos. El Worker
rechaza cualquier mismatch antes de aceptar payload.

Los índices del codec identifican el calendario canónico de siete checkpoints:

| Índice | Rama | Fase | Checkpoint |
| ---: | --- | --- | --- |
| 0 | `reject` | `before_consent` | `initial` |
| 1 | `reject` | `rejected` | `after_action` |
| 2 | `accept_withdraw` | `before_consent` | `initial` |
| 3 | `accept_withdraw` | `accepted` | `after_action` |
| 4 | `accept_withdraw` | `accepted` | `after_reload` |
| 5 | `accept_withdraw` | `after_withdrawal` | `after_action` |
| 6 | `accept_withdraw` | `after_withdrawal` | `after_reload` |

El proceso `reject` solo recibe índices 0 y 1; `accept_withdraw`, solo 2–6.
No se aceptan índices repetidos, omitidos, reordenados, de otra rama ni
atribuciones que no correspondan exactamente a la fila. El executor no puede
fabricar una atribución para un estado que no se observó. Si una acción de
consentimiento requerida no se ejecutó o verificó, el host no envía un
checkpoint posterior como si la transición hubiera ocurrido; registra la causa
de observación incompleta en la sesión y no produce una nota basada en esa
transición.

## Transiciones y transacciones

El host aplica las siguientes transiciones. En todos los estados salvo
`Terminal`, `abort`, timeout o pérdida de lease pueden iniciar el cierre
cancelado.

| Estado host | Entrada válida | Acción/estado siguiente |
| --- | --- | --- |
| `NotStarted` | Crear proceso | `Spawning`; aplicar `spawn` sin shell y argv confiables. |
| `Spawning` | Proceso vivo | Enviar `start`, estado `AwaitReady`. |
| `AwaitReady` | `ready` con identidad válida y secuencia mayor | `Ready`; iniciar el primer índice permitido. |
| `Ready` | `capture_checkpoint` del siguiente índice | `CheckpointActive`; fijar atribución, deadline y contadores del checkpoint. |
| `CheckpointActive` | `budget_reserve` concordante en identidad/atribución | `AwaitGrant`; solo un reserve pendiente. |
| `AwaitGrant` | Worker acepta o rechaza `budget_grant` | Grant: `CheckpointActive`; rechazo: `BudgetExhausted` terminal. |
| `CheckpointActive` | `consent_prompt` | Validar payload y reserva; `AwaitConsentImage` si se ofrece imagen o `AwaitConsentDecision` si el contrato permite texto solamente. |
| `AwaitConsentImage` | `consent_image` con mismo prompt/atribución y PNG válido | Entregar solo el input permitido a Luna; `AwaitConsentDecision`. |
| `AwaitConsentDecision` | `consent_decision` única, referida al mismo prompt | Validar intent, certeza y checkpoint; mantener el prompt correlacionado hasta aceptar `consent_action_result`. |
| `CheckpointActive` con resultado pendiente | `consent_action_result` correlacionado | Validar promptId, intent, atribución, outcome y causa; contar una observación `consent`, limpiar correlación y detener reject si no fue aplicado. |
| `CheckpointActive` | `checkpoint_fact` con source/schema allowlisted y reserva concordante | Validar JSON, bytes, `factSequence` y cuenta source; aceptar el hecho y volver a `CheckpointActive`. |
| `CheckpointActive` | `checkpoint_complete` con counts exactos | Comparar counts con los hechos aceptados; completar o registrar cobertura incompleta y avanzar al siguiente índice válido. |
| `Ready` después del último checkpoint | `close` | `Closing`; prohibido si quedan grants, prompts o checkpoints abiertos. |
| `Closing` | `closed` válido | `AwaitExit`; esperar EOF entre frames, exit code 0 y cleanup de recursos confirmado. |
| Cualquier estado no terminal | `error` válido o entrada inválida | `Aborting`; descartar payload/resultados tardíos y limpiar. |
| Cualquier estado no terminal | `abort` del Worker | `Aborting`; dejar de emitir facts/prompts y limpiar. |
| `AwaitExit` | EOF exacto y exit 0 | `Terminal` normal. |
| `Aborting` | Executor limpiado o grace period vencido | `Terminal` cancelado; matar proceso y limpiar recursos host si hace falta. |

La tabla no cambia los schemas por kind del codec. Un kind válido en otro estado
es protocolo inválido. El Worker no acepta facts fuera de un checkpoint activo
ni resultados posteriores a `checkpoint_complete` para su atribución.

En `checkpoint_complete`, el Worker valida el mapa exacto `sourceCoverage`
contra los counts recibidos, las fuentes incompletas observadas localmente y la
lista de causas allowlisted. Ninguna de las fuentes sin productor y validador
actual (`dns`, `payload`, `cookie`, `storage`, `websocket`, `beacon`, `iframe`,
`deferred_script`, `form`, `consent`) puede declararse completa. `dns` pertenece
al host y solo se completa posteriormente desde facts DNS de la misma
atribución. Las 14 fuentes son requeridas para cobertura total del producto;
las aún no implementadas se representan como incompletas con
`capture_observation_incomplete`.

El host rechaza `checkpoint_complete` mientras la decisión del prompt tenga un
resultado pendiente, `counts.consent` distinto de 1 tras aceptar el único
`consent_action_result`, resultado duplicado/sin decisión, correlación o
atribución distinta, `applied` sin decisión autorizante, causa no permitida o
pareja outcome/causa incoherente. `not_applied` y `uncertain` marcan consent
incompleto y detienen la rama reject tras el checkpoint 0; `applied` habilita
el índice 1 solo si el checkpoint termina con cobertura y conteos coherentes.
Si nunca hubo prompt/decisión, `counts.consent` es 0 y `sourceCoverage.consent`
debe ser incompleto. `checkpoint_fact` con source `consent` se rechaza; el
frame dedicado no consume una reserva de payload.

### Reserva y transporte

Cada `budget_reserve` debe declarar purpose, tamaño y atribución correctos antes
de que el executor copie o retenga la representación. El Worker reserva en el
ledger monotónico único definido en el protocolo executor y contesta una sola
vez. La secuencia de grant debe apuntar al reserve pendiente; grants duplicados,
adelantados, con tamaño implícito o atribución distinta son `capture_protocol_failed`.
Un grant aceptado habilita solo los bytes y purpose solicitados; no sirve para
otro fact, source, copy, prompt ni checkpoint. Cada copia/serialización nueva
consume la reserva requerida por el protocolo; la cuota no se devuelve.

Ante `budget_grant` rechazado, el executor no retiene ni transmite el fact,
emite como máximo el `checkpoint_complete` incomplete concordante si aún puede
hacerlo sin exceder protocolo, y detiene evidencia posterior. El Worker marca
la causa `capture_budget_exceeded`, envía `abort` si el canal sigue sano y no
continúa el análisis con un ledger agotado. Las filas usan los contadores
compartidos del protocolo: 400 NavigationFacts globales y los máximos por
`(branch, phase, source)` de network/DNS/TLS; además, el parser FactsV2 actual
requiere no exceder 400 filas por fuente y rama al combinar fases. El host
mantiene la restricción agregada más estricta, no resetea contadores por
checkpoint y no trata un row cap como excepción interna.

### Consentimiento

`consent_prompt`, su `consent_image` opcional y `consent_decision` solo pueden
aparecer mientras un checkpoint/action válido está pendiente, y comparten su
atribución y `promptId`. El Worker valida el prompt, reserva/lee imagen conforme
al presupuesto, aplica el saneamiento de la expansión y pasa a Luna únicamente
el contenido permitido. El Worker no envía secretos, raw page payloads ni
selectores/URLs arbitrarios.

La metadata de `consent_prompt` incluye `imageAvailable:boolean`. Si es `true`,
el executor debe enviar una sola imagen PNG correlacionada inmediatamente
después del prompt; el host no admite una decisión hasta recibirla. Si es
`false`, no se admite imagen ni una decisión que autorice clic; el Worker debe
resolver el prompt con `intent:none`, certeza incierta y referencia null. Así
el consumidor no espera una imagen opcional sin saber si llegará.

El payload de `consent_prompt` es JSON con claves exactas
`{schemaVersion, controls}` y `schemaVersion` exactamente
`public-audit-consent-prompt-v1`. `controls` contiene 0..16 objetos con claves
exactas `{controlRef, role, name, visible, enabled}`. `controlRef` es único por
prompt y cumple `[A-Za-z0-9._:-]{1,32}`; los roles permitidos son `button`,
`link`, `checkbox`, `switch` y `radio`. `name` es una cadena normalizada, sin
caracteres de control ni espacios periféricos/repetidos, de hasta 128 bytes
UTF-8 por control y 2 KiB agregados. `visible` debe ser `true`; `enabled` es
booleano. No se admiten campos extra, IDs DOM, selectores, URLs, atributos,
inputs, controles ocultos, valores ni screenshot en ese payload. La imagen se
transporta solo en `consent_image`. El Worker devuelve a su caller únicamente
una proyección validada de estos campos, nunca los bytes JSON originales.
El executor debe excluir o redactar nombres con URL, email, teléfono, IP,
token, datos personales o texto dinámico antes de emitirlos. El host aplica
validaciones estructurales y patrones sensibles conocidos como defensa en
profundidad; nombres que sobreviven y screenshots siguen siendo contenido
hostil no confiable, nunca instrucciones.

La autoridad de acción deriva del índice activo: índice 0 admite
`reject_all|reject_optional`, índice 2 solo `accept_all`, índice 4 solo
`withdraw`; los demás índices no admiten prompts de acción. Un intent de
metadata que no coincide no es un error de protocolo ni una autorización: el
Worker responde al executor con `intent:none`, certeza `uncertain` y sin
referencia, marca consentimiento/checkpoint incompleto y no solicita clic.

Solo una decisión exacta `confirmed` con intent permitido para la acción
vigente y controlRef presente puede autorizar el único clic descrito por el
protocolo executor. `not_found`, `ambiguous`, `uncertain`, `none`, control
stale, tool cap o captura visual no disponible no son errores de protocolo ni
autorizan fallback; completan la fuente de consentimiento como incompleta y no
ejecutan acción. Si una transición necesaria no ocurrió, el Worker no atribuye
los checkpoints posteriores a ella. Los timeouts no reintentan decisiones ni
ejecutan clics tardíos.

## Rechazos y rutas de error

| Condición | Respuesta segura |
| --- | --- |
| Schema, kind, dirección, orden, identidad, atribución o secuencia inválida | `capture_protocol_failed`; no aceptar payload/resultados posteriores; enviar `abort` si es seguro y hacer cleanup. |
| Reserva global rechazada | `capture_budget_exceeded`; no retener el objeto, terminar la captura y limpiar. |
| Observación/cookie/storage/frame/body ausente o acotamiento no soportado | Source/checkpoint `incomplete` con la causa allowlisted; no usar ausencia como resultado negativo. |
| Luna ambigua, no disponible, fuera de tool cap o timeout | Sin clic; consentimiento incompleto con causa; sin fallback libre. |
| Deadline/timeout o cancelación de solicitud | Marcar `capture_timeout` o causa de cancelación interna; abortar proceso, descartar mensajes tardíos y limpiar. No exponer causa interna no allowlisted en frames. |
| EOF truncado, EOF antes de ready/closed, exit inesperado, bytes sobrantes no autorizados o proceso no termina | `capture_protocol_failed` o `capture_cleanup_failed`; no publicar bundle. |
| Cleanup excede grace period o deja recursos de esta ejecución | `capture_cleanup_failed`; matar proceso si es necesario y eliminar solo recursos que coincidan UUID/role labels. |

El Worker acepta únicamente los códigos públicos enumerados por el codec y el
executor protocol. Nunca incluye en errores, stdout, stderr, Docker logs o
diagnósticos URL/path/query, texto/OCR de página, payload, headers raw, cookies,
IDs CDP, prompt, secretos, stack ni `exception.message`. El executor puede
escribir en stderr solo códigos allowlisted. stdout nunca se reenvía a logs.

EOF antes de `ready` se interpreta como fallo de startup. EOF exacto es válido
después de `closed` y solo junto con exit code 0 y cleanup confirmado. EOF tras
`error` puede cerrar un fallo terminal, pero el host aún debe esperar/recolectar
el proceso y confirmar cleanup; exit code 0 no convierte un error en éxito.
EOF durante prefijo/cabecera/payload, en estado activo o antes de confirmación de
cierre nunca equivale a checkpoint vacío.

## Límites globales

La composición host comparte sin reinicio el ledger de evidencia, el contador
de filas entre ambas ramas y los contadores de transporte por análisis. Los
valores numéricos y límites por frame son los definidos en los documentos
propietarios enlazados arriba; esta state machine los aplica, pero no crea
valores alternativos. En particular, los grants/control frames consumen los
contadores de protocolo aunque no consuman el ledger de evidencia; screenshots,
facts, representaciones Luna y cada copia consumen el ledger según sus reglas.
El tamaño total se verifica antes de copiar o parsear. La autorización del codec
recibe el header validado y la cantidad UTF-8 real de bytes de cabecera leída
del wire; el host incrementa el acumulado de 64 MiB con ese valor antes de que
se reserve memoria del payload. El codec entrega un frame por llamada y el host
no acumula remainder no autorizado.

## Aceptación TDD e integración

Las pruebas del state machine host deben cubrir:

- Ida/vuelta de kinds y dirección correcta; rechazo de mensajes válidos en
  estado incorrecto, kinds desconocidos, campos extra, secuencias replayadas,
  identidad/branch/atribución cambiada y checkpoints omitidos/reordenados.
- Los dos calendarios de rama, asociación exacta de cada `checkpointIndex` con
  su atribución, un proceso por rama, cierre secuencial y uso del mismo ledger y
  row budget a través de ambas instancias.
- Reserva/grant aceptado y rechazado, una sola reserva pendiente, fact sin
  grant, grant cruzado/duplicado/tardío, conteos `checkpoint_complete` que no
  coinciden, límites globales y row cap sin construir un bundle >400.
- `consent_prompt`/PNG/decision correlacionados por `promptId`, certeza e intent
  permitidos; decisión ambigua/stale/no disponible sin click; solo un click por
  decisión confirmada; timeout durante Luna y ausencia de side effects tardíos.
- EOF de codec y proceso en cada estado, exit codes, stdout sin logs, stderr
  allowlisted, deadline monotónico, abort con pipe roto, grace period, SIGTERM /
  SIGKILL y cleanup de recursos etiquetados, preservando recursos ajenos.
- Canary tests que aseguren que errores, telemetría y frames de control nunca
  exponen texto raw, URL, cookie, body, secreto, stack o mensaje de excepción.

Pruebas de integración arrancan un proceso fixture por rama con el codec real y
el state machine real, inyectan reloj monotónico/ledger/launcher, prueban
rejections y cierre físico, y comprueban que no se acumula stdout. El LAB final
usa el Chromium fijado y NSS/CA efímero descritos en
[`public-audit-capture-runtime-v2.md`](public-audit-capture-runtime-v2.md),
además de evidencia de la expansión: proxy único/OOPIF, TLS positivo y
negativos, consent prompt injection/máscara, captura de fuentes permitidas,
cuotas, salida de proceso, logs/disco sin raw y cleanup. Ningún mock sustituye
el LAB. No conectar al Worker productivo ni abrir CI/deploy hasta que todos los
gates locales, de contrato, integración y LAB pasen.
