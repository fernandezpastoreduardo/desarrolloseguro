# Inspección Luna dentro de la sesión viva de consentimiento

El runtime de captura pública puede entregar su snapshot saneado inicial a una
inspección visual de Luna sin abrir otro navegador ni repetir la navegación.
El adaptador reutiliza la imagen y el árbol accesible de esa sesión, valida que
pertenezcan al mismo análisis y descarta la imagen al terminar.

Luna puede interpretar los controles visibles, pero no ejecuta acciones. Una
política determinista autoriza como máximo un control de rechazo cuando la
interpretación confirma el banner y enlaza exactamente el rol, texto e índice
del nodo capturado. Si la captura está incompleta, la respuesta es ambigua, la
sesión no coincide o Luna no puede interpretar, no se propone ningún click.

La autorización solo identifica un control para el protocolo de sesión. No
demuestra que el sitio haya respetado el rechazo, no constituye evidencia de
incumplimiento y no produce una nota. La imagen y los datos de interfaz no se
persisten ni se exponen en la respuesta del adaptador.

## Estado y límites

Es un módulo local probado, aún no conectado a la cola productiva, persistencia,
API o informe. El recorrido productivo debe integrar primero las
comprobaciones deterministas y la sesión aislada, verificar el rechazo y
capturar también las fases aceptada y retirada antes del piloto. El click
`accept_all` ya tiene un ejecutor local aislado; todavía no está conectado al
protocolo duplex ni demuestra que el sitio persista la aceptación.
