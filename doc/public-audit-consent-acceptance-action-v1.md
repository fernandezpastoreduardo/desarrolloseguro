# Click controlado para aceptar consentimiento

La acción pública de consentimiento puede ejecutar un solo click sobre un
control `accept_all` que el caller ya haya ligado a la captura visible. Antes
del click, vuelve a capturar y comprueba la misma fase, índice, rol y etiqueta;
Playwright debe encontrar un único control accesible, visible y habilitado.

`applied` significa que el click terminó. No prueba que el sitio guardara la
elección ni que empezara o cesara actividad alguna. Los errores y los
resultados incompletos conservan códigos categóricos sin datos de página.

El ejecutor comparte la revalidación y el click accesible con el rechazo. No
envía formularios y no realiza altas, pagos, mensajes o borrados. Este módulo
todavía no captura ni persiste el estado posterior a aceptar y no está
conectado a la cola productiva.
