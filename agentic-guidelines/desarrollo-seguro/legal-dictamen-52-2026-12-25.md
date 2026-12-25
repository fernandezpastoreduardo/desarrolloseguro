# Dictamen #52 (consolidado), transmitido por la central el 2026-12-25. Los literales son textuales.
**VIGENTE desde que el usuario cerró la respuesta del abogado.** Sustituye C1 y A1 por el literal de abajo; el intento bloqueado sigue restando 50.

## Intento bloqueado (sustituye «Clarity (C1)» y «Analítica/publicidad») — agentes CLAR2 y CONN
«Antes de cualquier interacción, la página generó una petición dirigida a {tercero} que contenía {datos}. El análisis bloqueó la comunicación antes de su entrega. Este resultado acredita un intento de transmisión, pero no confirma la recepción efectiva por el tercero en esta observación.»

## «Solo técnicas» y medición propia anónima — agente CONN
«Solo/Únicamente técnicas» equivale a rechazar si excluye lo no necesario. Una medición propia no lo impide si funciona sin identificadores, sin almacenamiento en el terminal, sin terceros y con datos agregados no vinculables; lo del servidor se atribuye a lo que declare la política. Si no se puede comprobar: no concluyente. «Solo funcionales»: sin cambio, se prueba (#47).
Texto: «Se observaron únicamente mediciones propias agregadas, sin identificadores ni envío a terceros. No se identificaron tecnologías de seguimiento sujetas a consentimiento dentro del alcance de esta comprobación.»
Medición propia anónima NO declarada en la política: no resta en Privacidad, resta en Transparencia (puntos: PROPONER, no implementar).

Aplicar en rama de textos. NO cambiar la resta por intento bloqueado ni la regla de «solo funcionales probado» (devuelto al abogado).

## Clarity (C1) — agente CLAR2
«Antes de cualquier interacción con la web o con su aviso de consentimiento, la página intentó enviar a Microsoft Clarity {datos observados}. El análisis bloqueó el envío antes de que llegara al destinatario. Este hecho no acredita que Microsoft recibiera esos datos.»
Nunca «se observó una comunicación» si solo hubo intento.
## Analítica/publicidad — agente CONN
Igual que C1 con {servicio} y «que el servicio recibiera».
## reCAPTCHA (2 cargas) — agente CONN
«Antes de cualquier interacción, se cargó reCAPTCHA y se observó una cookie persistente. En la portada analizada no se identificó un formulario ni otra acción visible que requiriera esa protección. No se ha podido determinar si la cookie era estrictamente necesaria para otra función del sitio.»
## Preceptos (todos)
Fórmula «preceptos potencialmente aplicables»; AEPD.
## Conservación de evidencia (política) — agente CLAR2
Base: «interés legítimo (art. 6.1.f RGPD) en verificar, reproducir, acreditar y defender los resultados publicados. Puedes oponerte escribiendo a contacto@desarrolloseguro.org.»
«El hash, el resultado del análisis y la referencia del expediente pueden conservarse durante el plazo aplicable al informe, aunque la evidencia detallada se haya eliminado.» (solo si es cierto en el código)
Anotar que falta documentar la ponderación.

## Resto — agente TXT
- Sin aviso: «Al entrar, la web ya guardaba en el navegador tecnologías de seguimiento, como analítica o publicidad, y no mostró ningún aviso para elegir durante la observación.»
- Aviso no comprobado: «Al entrar, antes de que realizaras ninguna elección, se observaron tecnologías de seguimiento en el navegador. El análisis no pudo determinar si había un aviso visible en ese momento.» (no decir «guardaba» si solo hubo petición)
- Tras rechazar, solo presencia: «Después de seleccionar «Rechazar», se observaron cookies de seguimiento en el navegador. Esta observación no permite determinar por sí sola si se instalaron o transmitieron nuevas cookies después del rechazo.»
- «Lo primero que conviene mirar, según el orden de la metodología.»
- «HSTS (indica al navegador que use la conexión cifrada mientras la política sea válida)»
- «El certificado no pudo validarse con una entidad de confianza reconocida.»
- «El nombre de la web apunta, en esta observación, a direcciones no accesibles desde Internet.»
- 5xx: «en dos peticiones seguidas» solo si se repitió.
- «No se observó ningún aviso durante los primeros N segundos de esta carga.»
- «El aviso o gestor de consentimiento declaraba N socios.»
- «El aviso mostraba una alternativa de pago para rechazar en el primer paso.»
- Usar «tecnologías» si no está probado que sean cookies.
- Claves: «no se observó que identificara directamente al usuario ni que se enviara a terceros»; «se envía al dominio que la instaló; no se observó que se enviara a terceros»; «Se detectaron claves que atribuimos a reCAPTCHA, de Google, un servicio que, según la documentación del proveedor, se utiliza para prevenir abusos.»
- Privacidad: «No hemos encontrado en la portada un enlace a una política de privacidad durante la observación.» / «Los textos legales enlazados desde la portada no incluyen un apartado de privacidad que hayamos podido reconocer durante el análisis.»
- Cabeceras: «La respuesta HTTPS incluye Strict-Transport-Security, pero su valor no alcanza el criterio aplicado en este análisis.» / «La respuesta incluye Referrer-Policy, pero su valor no alcanza el criterio de limitación aplicado en este análisis.» (criterio público)
- Sección: «Protecciones de cookies de sesión o autenticación».
- Partes: «Cada parte se calcula por separado. Una parte «No evaluada» no se ha podido medir en este informe; la evaluación global se calcula solo con las partes disponibles y se muestra como provisional cuando falta una parte que corresponde al sitio.»
- «Observación completa; nota provisional»
- Condiciones: añadir «Versión de estas condiciones: 25 de diciembre de 2026.» y «informe técnico con explicaciones jurídicas orientativas».
- Errores: «La respuesta observada denegó el acceso a la portada (401 o 403).» «El certificado presentado durante la observación estaba caducado.» «La respuesta observada no era una página web HTML; por ejemplo, era un PDF descargable.» «La portada no respondió dentro del tiempo previsto para esta observación.» «No se ha ejecutado en esta versión.» «Introduce el nombre de la web, no una dirección IP.»
- Valoraciones Buena/Mejorable/Mala solo con umbrales enlazados y aclarando que no modifican la nota.
