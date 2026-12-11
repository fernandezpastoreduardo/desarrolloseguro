# Asesoría de Luna en la auditoría pública

La integración V2 prepara para Luna una proyección estructurada de controles deterministas y evidencia de red validada. Incluye estados de consentimiento, códigos de resultado, DNS, TLS, HTTP, cabeceras de seguridad y referencias catalogadas. No incorpora HTML ni texto libre del sitio, URL solicitada completa, cookies, valores de almacenamiento, cuerpos de petición/respuesta ni cabeceras arbitrarias.

La capacidad es solo texto: no se envían capturas ni se habilita visión. La cobertura indica que `inspect_consent_ui` queda deshabilitada en este contrato. Luna puede devolver un reporte terminal con cero a cien candidatos ligados a evidencia existente, solicitar una fuente registrada concreta o pedir un recheck limitado a un control permitido, una fase válida y un hostname ya observado. Las solicitudes no aceptan URL ni pueden ampliar el destino auditado; tampoco se ejecutan en este módulo.

Un candidato no es un hallazgo final y no establece certeza, gravedad, nota ni incumplimiento legal; esas decisiones corresponden a las reglas y etapas de evaluación posteriores. Una respuesta nunca encadena solicitudes de herramientas.

El contrato rechaza claves desconocidas, referencias fuera del manifiesto, solicitudes visuales y respuestas con chaining. Este módulo solo valida y proyecta datos; no conecta con OpenAI ni realiza llamadas de red.
