# Dictamen 26-27-28 del abogado (2026-12-24)

Dictamen recibido 2026-12-24 (tarde-noche). Decidido por el abogado, sustituye a decisiones previas (norma 32 de `AGENTS.md`). Literales íntegros abajo; lo no listado se considera aprobado tal como se propuso.

Copia fiel de los literales y reglas del dictamen, conservada como documentación para agentes. Relacionado: `legal-dictamen-24-tls-hsts-storage-logs-t7-t1.md`, `textos-a-comprobar-por-el-abogado.md`.

## 26.1 HSTS/preload

Dos piezas: estado «Se identificó una política HSTS activa en la respuesta HTTPS examinada.» + nota metodológica «Se observó una directiva preload, pero esta comprobación no acredita la inclusión del dominio en una lista preload.» (separación preferible). preload=1 se ignora como directiva desconocida si la sintaxis es válida y max-age correcto; política activa. preload repetida → cabecera completa no conforme (RFC 6797: solo la primera cabecera HSTS cuenta).

## 26.2 T7

Seis textos válidos. Cambio en acceso restringido: «Se observó una respuesta que impidió completar el acceso durante la observación. No se ha podido determinar si la causa procede del sitio, de su infraestructura o de la red utilizada.» Tiempo agotado: «La página no terminó de responder dentro del tiempo previsto para esta observación. La comprobación quedó incompleta.» Frase común «El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.» NO mecánica: solo cuando el fallo impide extraer conclusión sobre la comprobación (errores que impiden evaluar el sitio); no necesaria si el texto ya deja claro que es exclusivamente fallo interno de DesarrolloSeguro. Trabajos sin informe: «De este intento no se emite informe ni nota.» (ojo: «no se emite», no «no hay»).

## 26.3 Nota parcial numérica

Denominador = SUMA DE PESOS de los criterios evaluados del perfil aplicable (no número de criterios). Texto: «La nota parcial se calcula sobre el peso total de los criterios evaluados del perfil aplicable.» Pesos fijados antes del análisis, sin modificar por informe. No evaluados: fuera de numerador y denominador, ni superados ni fallidos, listados en «no evaluadas». Redondeo al entero más próximo, .5 arriba, regla estable. Cifra publicada = min(nota parcial, 50); el tope no sustituye ni publica un 50 automático. Si se evaluó <50 % del peso total del perfil: sin cifra, texto «Nota provisional no disponible. La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo acreditado. La observación quedó incompleta y no permite calcular una nota numérica completa.» Nota provisional numérica excluida de rankings y comparativas.

## 26.4 Política de privacidad / access_log off

Sustituir la frase de 30 días por «El servidor web utilizado por DesarrolloSeguro no genera registros de acceso persistentes.» (no decir que no existen registros en absoluto si otro componente conserva IP/rutas/eventos). Si otro componente conserva datos: «Otros componentes técnicos pueden conservar durante un plazo limitado datos de conexión necesarios para la seguridad, la operación y la reproducción de los análisis. Estos registros se eliminan, como regla general, a los 30 días, salvo que exista una incidencia, reclamación, investigación o deber legal que justifique su conservación durante más tiempo.» El plazo se aplica al componente real. Evidencias de auditoría hasta 90 días, separadas de los logs operativos y solo datos necesarios.

## 26.5 TLS

Conservar como mínimo en evidencia interna (no hace falta publicar): host, fecha y hora, código original de validación, categoría derivada, certificado hoja o huella SHA-256, CN y SAN, emisor, fechas de validez, cadena (al menos por huella), almacén/librería de confianza. Tope: no se aplica mientras falten hechos. «Otro host correctamente configurado» = host exacto, su variante con/sin www si ambas son del servicio, host final al que redirige la navegación si es el destino efectivo; NO subdominios arbitrarios ni otros servicios. Fallo de handshake del host examinado acredita el hecho técnico, pero no basta para el tope si hay redirección o variante que pueda cambiar el resultado. Si la navegación termina en otro host, conservar y evaluar ambos. El tope solo procede si el usuario queda efectivamente expuesto a la conexión no válida en el flujo analizado.

## 27 Clasificación de fallos

27.1 Fallo sin causa conocida: NO «Fallo interno» ni «Error de red»; categoría diferenciada «No se pudo determinar la causa del fallo de la observación.» (o estado genérico de observación fallida, sin atribuir al sitio ni a la infraestructura propia).

27.2 Tiempo agotado + «La comprobación quedó incompleta.» Distinguir: página, sonda, límite global del trabajo, modelo de interpretación. Límite global: «No se pudo completar el trabajo dentro del tiempo máximo previsto. La observación quedó incompleta.» (no es fallo interno automático).

27.3 Respuesta demasiado grande o formato HTTP no interpretable: Formato no procesable; error de conexión con el servidor: Error de red; fallo de parser o componente propio tras respuesta válida: Fallo interno. Clasificar por la fase que falló.

27.4 Acceso restringido / bloqueo reproducible exige: mismo recurso y misma fase; dos observaciones independientes; mismo código o comportamiento equivalente; respuesta recibida del servidor; sin evidencia de que el bloqueo lo introdujo el proxy/infraestructura de salida; conservar cabeceras y fecha. 401 puede ser autenticación; 429 limitación temporal. «Bloqueo reproducible» solo si inequívoco.

27.5 Fallo del proxy/conexión propios: «No se pudo completar la observación debido a un problema de la infraestructura de salida de DesarrolloSeguro.»

27.6 DNS: «No se pudo resolver el nombre del servidor durante la observación. La comprobación no permite determinar si el dominio estaba disponible para otros usuarios o desde otra red.» (no decir «no existe»).

27.7 Frase común según 26.2; sin resultado publicable: «De este intento no se emite informe ni nota.»

27.8 Retirar «Puede que no respondiera… o que el problema fuera nuestro»; usar solo la categoría cerrada.

27.9 Categoría cerrada del trabajo fallido (sin detalles de sonda ni IP) = evidencia de auditoría, hasta 90 días; IP, trazas y detalles técnicos siguen su plazo específico (normalmente menor).

## 28 Textos de pantalla

28.1 Aprobados: título «Qué faltó para calcular la nota», «Consentimiento», «Cabeceras de seguridad», «Ver el detalle técnico de cada causa». Consentimiento (cambios): «No se pudo completar la observación del consentimiento porque la navegación no pudo finalizar.» / «…porque se agotó el tiempo disponible.» / «…debido a un error de red.» / «…debido a otro fallo del navegador.» / «No se pudo completar la observación del consentimiento.» «La navegación fue bloqueada» solo con categoría de bloqueo acreditada. Cabeceras: «No se pudo resolver el nombre del servidor al solicitar las cabeceras.»; «No se pudo conectar con el servidor al solicitar las cabeceras.»; «La petición de cabeceras no se completó debido a un fallo de la infraestructura de salida de la auditoría.»; «La petición segura mediante HTTPS no obtuvo una respuesta utilizable.»; «La petición HTTP no obtuvo una respuesta utilizable.»; «La respuesta del servidor no tenía un formato que se pudiera leer.»; «La respuesta era más grande de lo que admite esta comprobación.»; «Se alcanzó el número máximo de redirecciones que sigue esta comprobación.»; «La comprobación no sigue una redirección a otro sitio.»; «La comprobación no sigue una redirección a otra ruta.»; «El certificado no pasó la validación al solicitar las cabeceras.»; «No se pudo establecer la conexión cifrada al solicitar las cabeceras.»; «La conexión no llegó a completar la petición de cabeceras.»; «La respuesta no incluía todas las cabeceras que mide esta comprobación.»; «Las cabeceras recibidas correspondían a una redirección y no podían atribuirse a la página final.»; «No se pudieron obtener las cabeceras de la página.» Las frases de redirección valen como limitación de la comprobación, no valoración del sitio.

28.2 «Terminada la última fase. Estamos dejando el informe listo; esta página se actualiza sola.» No sugerir informe disponible hasta que se genere.

28.3 «Dominio no válido: no se admiten caracteres codificados con «%».» La validación se aplica al nombre de host, no a una URL completa.

28.4 LV6-1 «Reconocimiento visual»; LV6-2 «Método:»; RIA-1 aprobado SIN fecha (omitir «27.07.2026»); T5-5 aprobado: etiqueta «No evaluada», texto «No se ha realizado la comprobación específica de la presencia de un mecanismo visible de consentimiento.» solo si la comprobación NO se ejecutó; si se ejecutó y no concluye → «No concluyente».
