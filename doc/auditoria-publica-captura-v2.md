# Sesión de captura pública V2

La sesión V2 recibe la URL HTTPS validada para el análisis y vuelve a comprobar
su forma canónica y que su hostname coincide exactamente con el dominio
solicitado antes de abrir un contexto. La URL se pasa al adaptador efímero de
captura, y no aparece en errores ni resultados.

La sesión V2 coordina las siete observaciones del piloto en el orden fijo de
rechazo y, después, aceptación y retirada. Usa un contexto aislado distinto
para cada rama y cierra el primero antes de abrir el segundo. Devuelve un único
paquete de captura solo después de comprobar identidad, orden y cierre de ambos
contextos.

La sesión comparte la cuota temporal de 16 MiB de todo el análisis con los
productores de observaciones y el agregador. La cuota no se reinicia al cambiar
de rama. Una observación incompleta conserva su causa y el informe posterior
debe mostrar la cobertura limitada; una identidad inválida, un deadline, una
cancelación, una lease perdida o un error de protocolo detienen la sesión. Si
el runtime no confirma su cierre dentro del plazo configurado, la sesión falla
con `capture_cleanup_failed` y no devuelve un paquete publicable.

Este incremento implementa el orquestador y sus puertos de prueba. No abre
Chromium ni Docker, no detecta controles de consentimiento, no captura por sí
mismo tráfico, cookies o almacenamiento, no llama a Luna y no está conectado al
Worker productivo. La integración con el capturador real requiere un gate
separado de Chromium/Docker que compruebe red aislada, TLS, redirects y cleanup;
los datos que el capturador real no observe deben seguir figurando como
incompletos.
