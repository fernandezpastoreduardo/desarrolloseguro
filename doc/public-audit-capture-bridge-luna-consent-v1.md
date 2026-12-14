# Decisiones de consentimiento con Luna en el puente de captura

El adaptador del puente limita la interpretación de Luna a tres momentos de la
captura: el estado inicial de rechazo, el estado inicial de aceptación y el
estado aceptado después de recargar, donde se localiza el control de retirada.
Reutiliza las políticas deterministas de rechazo, aceptación y retirada. Una
interpretación ambigua, no autorizada, cancelada o fallida cierra la rama sin
aplicar un control alternativo.

El runner ejecuta las ramas `reject` y `accept_withdraw` de forma secuencial.
Comparte el presupuesto binario y deadline entre ambas. Las recargas y el cierre
de estados intermedios los emite el orquestador determinista; Luna no decide
cuándo recargar ni puede producir comandos libres.

## Estado y límites

Los módulos y sus pruebas están implementados, pero todavía no forman parte del
worker productivo. Las pruebas inyectan un intérprete y no llaman a OpenAI.
Este incremento no configura ni carga `OPENAI_API_KEY`, no conecta la
composición Docker/Chromium, no agrega evidencia de red y no guarda
observaciones ni genera informes.

La evidencia visual se valida contra el hash/tamaño del snapshot y se envía al
intérprete inyectado en memoria. El adaptador solo devuelve un comando
validado del protocolo del puente o `close`; no devuelve capturas ni respuestas
de modelo.
