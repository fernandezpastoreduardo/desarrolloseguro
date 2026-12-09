# Captura de redirecciones de la auditoría pública v1

## Alcance

La navegación Chromium ya sigue redirecciones HTTP de forma nativa. Este incremento hace explícitos sus saltos en la cronología de T06, con host de origen, host de destino y estado HTTP. No hace una segunda petición ni copia credenciales o cabeceras desde el agente.

## Reglas

- Registrar cada salto que Chromium efectivamente siguió: la respuesta de redirección enlaza su `Location` saneado con la petición siguiente mediante `Request.redirectedFrom()`.
- Resolver `Location` relativo contra la URL de la petición que recibió la respuesta. Guardar solo hostnames normalizados; descartar ruta, query, fragmento, usuario y contraseña.
- Mantener separado el hostname solicitado del hostname final. El orden de eventos y los enlaces de salto permiten construir la cadena hasta el documento que Chromium cargó.
- Toda petición de destino vuelve a pasar por `PrivacyBrowserRequestGate` y el proxy egress del job. El gate bloquea esquemas, puertos y métodos no autorizados; el proxy resuelve cada host, rechaza DNS sin IPv4 pública y conecta a una IP fijada para esa conexión. No se heredan cabeceras de autenticación controladas por el agente.
- Conservar los presupuestos actuales de peticiones, conexiones, bytes y tiempos; no ampliar egress ni el alcance de host por este cambio. Si el gate bloquea un salto, la observación no debe representarlo como seguido.
- Los campos de enlace son opcionales para leer observaciones previas; el grabador actual los emite para cada salto observado. Validar formato y coherencia de hostnames.

## Aceptación

1. Una secuencia de fixture con redirección absoluta entre hosts y otra con `Location` relativa producen enlaces ordenados sin filtrar ruta, query ni credenciales.
2. Solo se marca un salto como seguido cuando existe la petición posterior enlazada por Chromium; una respuesta 3xx aislada no se presenta como destino cargado. Un smoke de Chromium real recorre un redirect entre hosts a través del proxy local, con DNS de prueba y conexiones fijadas a un servidor HTTPS sintético, sin salida externa.
3. La suite del gate/proxy demuestra que destinos bloqueados, hostnames IP literales, direcciones privadas, puertos fuera de 80/443 y DNS sin respuesta pública no abren conexión.
4. El contrato de observación admite datos históricos y rechaza enlaces malformados; la suite de privacidad y el recorrido del navegador siguen compatibles.

## Fuera de alcance de este incremento

No se cambia la nota, la asociación del informe ni la política visual que oculta redirecciones habituales; eso requiere el contrato y el informe nuevos. No se resuelve aún la custodia de cuerpos de respuesta ni captura de payloads WebSocket.
