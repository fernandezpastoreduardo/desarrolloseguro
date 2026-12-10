# Envío de extractos registrados a Luna

El cliente Responses acepta opcionalmente el resultado del lector de fuentes
registradas. Antes de hacer una petición, reconstruye la proyección saneada y
comprueba que el extracto pertenece a una referencia y versión incluidas en el
mismo análisis. Un fallo de recuperación conserva la consulta sin contenido
documental.

Cuando hay un extracto válido, el cliente serializa el sobre
`public-audit-luna-source-context-v1` como JSON. El texto se transmite solo como
el campo `untrustedText`; las instrucciones del modelo son constantes y
advierten que el material documental no puede dar órdenes. No hay herramientas
habilitadas y la respuesta sigue sujeta al parser estricto Core.

Este cliente aún no está conectado a la composición del worker, los jobs, la
persistencia, la API ni los informes. No realiza por sí mismo la lectura de la
fuente ni ejecuta solicitudes de comprobación que devuelva Luna.
